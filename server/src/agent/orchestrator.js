import {
  createOpenAIClient,
  getOpenAIConfig,
  isReasoningGPTModel,
  sanitizeOpenAIError,
} from '../config/openai.js';
import { AppError } from '../middleware/errorHandler.js';
import { Batch, Incident, Investigation } from '../models/index.js';
import { AgentMemory } from './agentMemory.js';
import { collectDeterministicEvidence } from './deterministicCollector.js';
import { ExecutionState } from './executionState.js';
import { buildDeterministicEvidenceReport } from './evidenceSynthesizer.js';
import {
  buildFallbackReport,
  buildInitialPrompt,
  buildResumePrompt,
  parseAndGroundReport,
} from './planner.js';
import { buildSystemPrompt } from './systemPrompt.js';
import { createToolRegistry } from './toolRegistry.js';

async function generateNextInvestigationId() {
  const year = new Date().getUTCFullYear();
  const prefix = `INVG-${year}-`;
  const existing = await Investigation.find({ investigationId: new RegExp(`^${prefix}\\d+$`) })
    .select('investigationId')
    .lean();

  let maxNum = 0;
  for (const doc of existing) {
    const num = Number.parseInt(doc.investigationId.replace(prefix, ''), 10);
    if (!Number.isNaN(num) && num > maxNum) {
      maxNum = num;
    }
  }

  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
}

async function resolveContext({ incidentId, batchId }) {
  let incident = null;
  let resolvedBatchId = batchId ? batchId.trim().toUpperCase() : null;

  if (incidentId) {
    const normalizedIncidentId = incidentId.trim().toUpperCase();
    incident = await Incident.findOne({ incidentId: normalizedIncidentId }).lean();
    if (!incident) {
      throw new AppError(
        `Incident '${normalizedIncidentId}' not found`,
        404,
        'INCIDENT_NOT_FOUND'
      );
    }
    if (resolvedBatchId && resolvedBatchId !== incident.batchId) {
      throw new AppError(
        `Incident '${normalizedIncidentId}' belongs to batch '${incident.batchId}', not '${resolvedBatchId}'`,
        400,
        'BATCH_INCIDENT_MISMATCH'
      );
    }
    resolvedBatchId = incident.batchId;
  }

  if (!resolvedBatchId) {
    throw new AppError(
      'Either incidentId or batchId must be provided to start an investigation',
      400,
      'MISSING_TARGET_IDENTIFIER'
    );
  }

  const batch = await Batch.findOne({ batchId: resolvedBatchId }).select('_id batchId').lean();

  if (!incident) {
    incident = await Incident.findOne({ batchId: resolvedBatchId })
      .sort({ createdAt: -1 })
      .lean();
  }

  return {
    incident,
    batchId: resolvedBatchId,
    batchRef: batch?._id || null,
  };
}

function usesResponsesApi(client) {
  return typeof client?.responses?.create === 'function';
}

async function persistInvestigationSafe(
  investigationDoc,
  executionState,
  memory,
  finalReport,
  useResponses
) {
  const snapshot = executionState.toPersistenceSnapshot();
  investigationDoc.agentStatus = snapshot.agentStatus;
  investigationDoc.model = snapshot.model;
  investigationDoc.executionMode = snapshot.executionMode;
  investigationDoc.selectedTools = snapshot.selectedTools;
  investigationDoc.toolCalls = snapshot.toolCalls;
  investigationDoc.iterationCount = snapshot.iterationCount;
  investigationDoc.maxIterations = snapshot.maxIterations;
  investigationDoc.completedAt = snapshot.completedAt;
  investigationDoc.errors = snapshot.errors;
  investigationDoc.stoppingReason = snapshot.stoppingReason;
  investigationDoc.finalReport = finalReport;
  investigationDoc.findings = Array.isArray(finalReport?.findings) ? finalReport.findings : [];
  investigationDoc.conversationMessages = useResponses
    ? memory.getResponseInput()
    : memory.getMessages();

  try {
    await investigationDoc.save();
  } catch (err) {
    console.error('[agent] Failed to persist investigation state:', err.message);
    executionState.recordError('PERSISTENCE', 'DB_SAVE_ERROR', err.message);
  }
}

async function invokeWithAbortTimeout(executor, turnTimeoutMs = 120000) {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new Error(`OpenAI/OpenRouter turn timed out after ${turnTimeoutMs}ms`)),
    turnTimeoutMs
  );

  try {
    return await executor(controller.signal, controller);
  } finally {
    clearTimeout(timer);
  }
}

async function invokeResponsesApi(client, params, streamEnabled, turnTimeoutMs = 120000) {
  return invokeWithAbortTimeout(async (signal) => {
    const result = await client.responses.create(
      {
        ...params,
        ...(streamEnabled ? { stream: true } : {}),
      },
      { signal }
    );

    if (result && typeof result[Symbol.asyncIterator] === 'function') {
      let finalResponse = null;
      let streamedText = '';
      const streamedItems = [];

      for await (const ev of result) {
        if (signal.aborted) {
          throw new Error(`OpenAI/OpenRouter turn timed out after ${turnTimeoutMs}ms`);
        }
        if (ev?.type === 'response.output_text.delta' && ev.delta) {
          streamedText += ev.delta;
        } else if (ev?.type === 'response.output_item.done' && ev.item) {
          streamedItems.push(ev.item);
        } else if (
          (ev?.type === 'response.completed' || ev?.type === 'response.incomplete') &&
          ev.response
        ) {
          finalResponse = ev.response;
        } else if (ev?.type === 'response.failed' && ev.response?.error) {
          throw new Error(ev.response.error.message || 'Responses API stream failed');
        } else if (ev?.type === 'error') {
          throw new Error(ev.message || 'Responses API stream error');
        }
      }

      if (signal.aborted) {
        throw new Error(`OpenAI/OpenRouter turn timed out after ${turnTimeoutMs}ms`);
      }

      if (finalResponse) {
        return {
          ...finalResponse,
          output: Array.isArray(finalResponse.output) ? finalResponse.output : streamedItems,
          output_text: finalResponse.output_text || streamedText,
        };
      }

      return {
        output: streamedItems,
        output_text: streamedText,
      };
    }

    return result;
  }, turnTimeoutMs);
}

function buildResponsesInput(memory, model) {
  const items = memory.getResponseInput();
  if (isReasoningGPTModel(model)) {
    return items;
  }
  // Keep non-GPT-6 OpenRouter inputs compact by omitting bulky prior reasoning trace items
  return items.filter((item) => item?.type !== 'reasoning');
}

async function callModelTurn({
  client,
  model,
  memory,
  toolRegistry,
  streamResponses = false,
  turnTimeoutMs = 120000,
}) {
  const reasoningModel = isReasoningGPTModel(model);

  if (usesResponsesApi(client)) {
    const response = await invokeResponsesApi(
      client,
      {
        model,
        input: buildResponsesInput(memory, model),
        tools: toolRegistry.getResponsesTools(),
        tool_choice: 'auto',
        ...(reasoningModel
          ? { reasoning: { effort: 'medium' } }
          : { reasoning: { effort: 'low' }, temperature: 0.1 }),
      },
      streamResponses,
      turnTimeoutMs
    );

    const outputItems = Array.isArray(response?.output) ? response.output : [];
    memory.appendResponseOutput(outputItems);

    const toolCalls = outputItems
      .filter((item) => item?.type === 'function_call')
      .map((item) => ({
        id: item.call_id || item.id,
        name: item.name || 'unknown',
        arguments: item.arguments || '{}',
      }));

    const textFromMessage = outputItems
      .filter((item) => item?.type === 'message')
      .flatMap((item) => item.content || [])
      .filter((part) => part?.type === 'output_text' && part?.text)
      .map((part) => part.text)
      .join('\n');

    return {
      useResponses: true,
      toolCalls,
      text: response?.output_text || textFromMessage || '',
    };
  }

  const response = await invokeWithAbortTimeout(
    (signal) =>
      client.chat.completions.create(
        {
          model,
          messages: memory.getMessages(),
          tools: toolRegistry.getOpenAITools(),
          tool_choice: 'auto',
          ...(reasoningModel ? {} : { temperature: 0.1 }),
        },
        { signal }
      ),
    turnTimeoutMs
  );

  const assistantMessage = response?.choices?.[0]?.message;
  if (!assistantMessage) {
    throw new Error('OpenAI returned an empty completion choice.');
  }

  memory.addAssistantMessage(assistantMessage);

  const toolCalls = Array.isArray(assistantMessage.tool_calls)
    ? assistantMessage.tool_calls.map((tc) => ({
        id: tc.id,
        name: tc.function?.name || 'unknown',
        arguments: tc.function?.arguments || '{}',
      }))
    : [];

  return {
    useResponses: false,
    toolCalls,
    text: assistantMessage.content || '',
  };
}

async function requestStructuredSynthesis({
  client,
  model,
  memory,
  batchId,
  incidentId,
  streamResponses = false,
  turnTimeoutMs = 120000,
}) {
  const reasoningModel = isReasoningGPTModel(model);
  const synthesisPrompt = `Produce the final investigation report as a single valid JSON object for batchId '${batchId}' (incidentId: ${
    incidentId ? `'${incidentId}'` : 'null'
  }) strictly following the required 16-field JSON schema. Cite only observed tool outputs and evidenceReferences.`;

  if (usesResponsesApi(client)) {
    const response = await invokeResponsesApi(
      client,
      {
        model,
        input: [...buildResponsesInput(memory, model), { role: 'user', content: synthesisPrompt }],
        text: { format: { type: 'json_object' } },
        ...(reasoningModel
          ? { reasoning: { effort: 'low' } }
          : { reasoning: { effort: 'low' }, temperature: 0.1 }),
      },
      streamResponses,
      turnTimeoutMs
    );
    return response?.output_text || '';
  }

  const response = await invokeWithAbortTimeout(
    (signal) =>
      client.chat.completions.create(
        {
          model,
          messages: [...memory.getMessages(), { role: 'user', content: synthesisPrompt }],
          response_format: { type: 'json_object' },
          ...(reasoningModel ? {} : { temperature: 0.1 }),
        },
        { signal }
      ),
    turnTimeoutMs
  );

  return response.choices?.[0]?.message?.content || '';
}

function recordToolOutputInMemory(memory, useResponses, toolCallId, payload) {
  if (useResponses) {
    memory.addResponseToolOutput(toolCallId, payload);
  } else {
    memory.addToolResult(toolCallId, payload);
  }
}

async function executeAgentLoop({
  investigationDoc,
  executionState,
  memory,
  client,
  toolRegistry,
  incidentId,
  batchId,
  streamResponses = false,
  turnTimeoutMs = 120000,
}) {
  const useResponses = usesResponsesApi(client);
  let finalReport = null;

  try {
    while (!executionState.hasReachedMaxIterations()) {
      if (executionState.isTimedOut()) {
        executionState.finish('TIMED_OUT', 'EXECUTION_TIMEOUT_EXCEEDED');
        executionState.recordError(
          'ORCHESTRATOR',
          'TIMEOUT',
          `Investigation exceeded ${executionState.timeoutMs}ms execution limit.`
        );
        finalReport = buildFallbackReport({
          incidentId,
          batchId,
          investigationStatus: 'TIMED_OUT',
          executionState,
          memory,
          reason: `Execution stopped after exceeding ${executionState.timeoutMs}ms timeout.`,
        });
        await persistInvestigationSafe(
          investigationDoc,
          executionState,
          memory,
          finalReport,
          useResponses
        );
        return;
      }

      const iteration = executionState.incrementIteration();
      const turnStartedMs = Date.now();
      const effectiveTurnTimeoutMs = Math.min(
        turnTimeoutMs,
        Math.max(1000, executionState.getRemainingMs())
      );
      console.log(
        `[agent] ${executionState.investigationId} iteration ${iteration}/${executionState.maxIterations} (${executionState.model})`
      );

      const turn = await callModelTurn({
        client,
        model: executionState.model,
        memory,
        toolRegistry,
        streamResponses,
        turnTimeoutMs: effectiveTurnTimeoutMs,
      });
      console.log(
        `[agent] ${executionState.investigationId} iteration ${iteration} responded in ${
          Date.now() - turnStartedMs
        }ms (toolCalls: ${turn.toolCalls.length})`
      );

      if (turn.toolCalls.length > 0) {
        for (const tc of turn.toolCalls) {
          const toolName = tc.name || 'unknown';
          const rawArgs = tc.arguments || '{}';

          let parsedForDedup = {};
          try {
            parsedForDedup = typeof rawArgs === 'string' ? JSON.parse(rawArgs || '{}') : rawArgs;
          } catch {
            parsedForDedup = {};
          }

          if (
            toolRegistry.hasTool(toolName) &&
            executionState.isDuplicateCall(toolName, parsedForDedup)
          ) {
            const dupPayload = {
              ok: false,
              errorCode: 'DUPLICATE_TOOL_CALL_PREVENTED',
              message: `Tool '${toolName}' was already executed with identical arguments. Use the earlier result or choose a different tool/argument.`,
            };
            executionState.recordToolCall({
              callId: tc.id,
              iteration,
              toolName,
              arguments: parsedForDedup,
              status: 'BLOCKED_DUPLICATE',
              durationMs: 0,
              output: dupPayload,
              error: dupPayload.message,
              evidenceReferences: [],
            });
            recordToolOutputInMemory(memory, useResponses, tc.id, dupPayload);
            continue;
          }

          const startedMs = Date.now();
          const execResult = await toolRegistry.executeTool(toolName, rawArgs);
          const durationMs = Date.now() - startedMs;

          executionState.recordToolCall({
            callId: tc.id,
            iteration,
            toolName,
            arguments: execResult.validatedArgs,
            status: execResult.status,
            durationMs,
            output: execResult.output,
            error: execResult.error,
            evidenceReferences: execResult.evidenceReferences,
          });

          if (execResult.status === 'ERROR') {
            executionState.recordError('TOOL_EXECUTION', toolName, execResult.error);
          }

          memory.addEvidenceReferences(execResult.evidenceReferences);
          recordToolOutputInMemory(memory, useResponses, tc.id, execResult.output);
        }

        await persistInvestigationSafe(
          investigationDoc,
          executionState,
          memory,
          finalReport,
          useResponses
        );
        continue;
      }

      let parsed = parseAndGroundReport({
        rawText: turn.text,
        incidentId,
        batchId,
        executionState,
        memory,
      });

      if (!parsed.valid) {
        const remainingSynthMs = executionState.getRemainingMs();
        if (remainingSynthMs < 1500) {
          executionState.finish('TIMED_OUT', 'EXECUTION_TIMEOUT_EXCEEDED');
          executionState.recordError(
            'ORCHESTRATOR',
            'TIMEOUT',
            'Insufficient time remaining for structured report synthesis turn.'
          );
          finalReport = buildFallbackReport({
            incidentId,
            batchId,
            investigationStatus: 'TIMED_OUT',
            executionState,
            memory,
            reason: 'Execution time budget exhausted prior to structured report synthesis.',
          });
          await persistInvestigationSafe(
            investigationDoc,
            executionState,
            memory,
            finalReport,
            useResponses
          );
          return;
        }

        const synthesisRaw = await requestStructuredSynthesis({
          client,
          model: executionState.model,
          memory,
          batchId,
          incidentId,
          streamResponses,
          turnTimeoutMs: Math.min(turnTimeoutMs, remainingSynthMs),
        });
        parsed = parseAndGroundReport({
          rawText: synthesisRaw,
          incidentId,
          batchId,
          executionState,
          memory,
        });
      }

      const dbErrors = executionState.getDatabaseErrorCount();
      const successes = executionState.getSuccessfulToolCount();

      if (dbErrors > 0 && successes === 0) {
        executionState.finish('FAILED', 'MONGODB_TOOL_FAILURE');
        finalReport = buildFallbackReport({
          incidentId,
          batchId,
          investigationStatus: 'FAILED',
          executionState,
          memory,
          reason: 'All executed database tools failed due to database errors.',
        });
      } else if (!parsed.valid) {
        executionState.finish('FAILED', 'REPORT_SCHEMA_VALIDATION_FAILED');
        executionState.recordError(
          'PLANNER',
          'INVALID_REPORT_JSON',
          'LLM final response could not be validated against the investigation report schema.'
        );
        finalReport = buildFallbackReport({
          incidentId,
          batchId,
          investigationStatus: 'FAILED',
          executionState,
          memory,
          reason: 'LLM did not return a valid structured investigation JSON report.',
        });
      } else {
        finalReport = parsed.report;
        const anyRecordFound = executionState.toolCalls.some(
          (c) => c.status === 'SUCCESS' && c.output?.found === true
        );
        const resolvedStatus =
          !anyRecordFound || finalReport.investigationStatus === 'INSUFFICIENT_EVIDENCE'
            ? 'INSUFFICIENT_EVIDENCE'
            : 'COMPLETED';
        finalReport.investigationStatus = resolvedStatus;
        executionState.finish(
          resolvedStatus,
          resolvedStatus === 'INSUFFICIENT_EVIDENCE'
            ? 'INSUFFICIENT_EVIDENCE'
            : 'LLM_COMPLETED_INVESTIGATION'
        );
      }

      await persistInvestigationSafe(
        investigationDoc,
        executionState,
        memory,
        finalReport,
        useResponses
      );
      return;
    }

    executionState.finish('MAX_ITERATIONS_REACHED', 'MAX_ITERATIONS_REACHED');
    executionState.recordError(
      'ORCHESTRATOR',
      'MAX_ITERATIONS_REACHED',
      `Stopped safely after reaching maximum tool-call loop limit (${executionState.maxIterations}).`
    );

    finalReport = buildFallbackReport({
      incidentId,
      batchId,
      investigationStatus: 'MAX_ITERATIONS_REACHED',
      executionState,
      memory,
      reason: `Agent stopped safely after ${executionState.maxIterations} iterations without completing synthesis.`,
    });
    await persistInvestigationSafe(
      investigationDoc,
      executionState,
      memory,
      finalReport,
      useResponses
    );
  } catch (error) {
    const safeError = sanitizeOpenAIError(error);
    const errorCode = safeError.isRateLimit
      ? 'OPENAI_RATE_LIMITED'
      : safeError.isTimeout
        ? 'OPENAI_TURN_TIMEOUT'
        : safeError.code;
    executionState.recordError('OPENAI_API', errorCode, safeError.message);

    const isTimeoutFailure = safeError.isTimeout || executionState.isTimedOut();
    const resolvedStatus = isTimeoutFailure ? 'TIMED_OUT' : 'FAILED';
    const stoppingReason = isTimeoutFailure
      ? executionState.isTimedOut()
        ? 'EXECUTION_TIMEOUT_EXCEEDED'
        : 'TURN_TIMEOUT_EXCEEDED'
      : 'OPENAI_API_ERROR';

    executionState.finish(resolvedStatus, stoppingReason);
    finalReport = buildFallbackReport({
      incidentId,
      batchId,
      investigationStatus: resolvedStatus,
      executionState,
      memory,
      reason: isTimeoutFailure
        ? `Agent halted safely due to timeout: ${safeError.message}`
        : safeError.isRateLimit
          ? `External AI rate limit/quota reached (${safeError.message}). Run Offline Deterministic mode to collect MongoDB evidence and synthesize a report with zero AI calls.`
          : `Agent halted safely due to LLM API error: ${safeError.message}`,
    });
    await persistInvestigationSafe(
      investigationDoc,
      executionState,
      memory,
      finalReport,
      useResponses
    );
  }
}

function buildResumeToolSummary(toolCalls = []) {
  const successful = (toolCalls || []).filter((c) => c.status === 'SUCCESS');
  if (successful.length === 0) return '';
  return successful
    .map(
      (c) =>
        `- ${c.toolName}(${JSON.stringify(c.arguments || {})}) [found=${Boolean(c.output?.found)}, refs=${(c.evidenceReferences || []).length}]`
    )
    .join('\n');
}

async function executeDeterministicFlow({
  investigationDoc,
  executionState,
  memory,
  toolRegistry,
  resolvedTimeoutMs,
  reason = '',
}) {
  executionState.executionMode = 'deterministic';
  executionState.resetRunTimer(0, resolvedTimeoutMs);

  await collectDeterministicEvidence({
    incidentId: investigationDoc.incidentId,
    batchId: investigationDoc.batchId,
    executionState,
    memory,
    toolRegistry,
  });

  const dbErrors = executionState.getDatabaseErrorCount();
  const successes = executionState.getSuccessfulToolCount();
  const anyRecordFound = executionState.toolCalls.some(
    (c) => c.status === 'SUCCESS' && c.output?.found === true
  );

  let resolvedStatus;
  let stoppingReason;
  if (dbErrors > 0 && successes === 0) {
    resolvedStatus = 'FAILED';
    stoppingReason = 'MONGODB_TOOL_FAILURE';
  } else if (anyRecordFound) {
    resolvedStatus = 'COMPLETED';
    stoppingReason = 'DETERMINISTIC_SYNTHESIS_COMPLETED';
  } else {
    resolvedStatus = 'INSUFFICIENT_EVIDENCE';
    stoppingReason = 'DETERMINISTIC_INSUFFICIENT_EVIDENCE';
  }

  executionState.finish(resolvedStatus, stoppingReason);

  const deterministicReport = buildDeterministicEvidenceReport({
    incidentId: investigationDoc.incidentId,
    batchId: investigationDoc.batchId,
    investigationStatus: resolvedStatus,
    executionState,
    memory,
    reason,
    isDeterministicMode: true,
  });

  await persistInvestigationSafe(
    investigationDoc,
    executionState,
    memory,
    deterministicReport,
    true
  );

  try {
    const saved = await Investigation.findOne({
      investigationId: investigationDoc.investigationId,
    })
      .populate('batchRef incidentRef')
      .lean();
    if (saved) return saved;
  } catch (err) {
    console.error('[agent] Unable to reload deterministic investigation:', err.message);
  }

  const fallbackObj = investigationDoc.toObject();
  delete fallbackObj.conversationMessages;
  return fallbackObj;
}

export async function runInvestigation({
  incidentId = null,
  batchId = null,
  userRequest = '',
  model = null,
  maxIterations = null,
  timeoutMs = null,
  mode = 'agent',
  openaiClient = null,
  toolRegistry = createToolRegistry(),
} = {}) {
  const openAIConfig = getOpenAIConfig();
  const resolvedMode = mode === 'deterministic' ? 'deterministic' : 'agent';
  const resolvedModel =
    resolvedMode === 'deterministic'
      ? 'deterministic-offline'
      : model?.trim() || openAIConfig.model;
  const resolvedMaxIterations =
    resolvedMode === 'deterministic' ? 1 : maxIterations || openAIConfig.maxIterations;
  const resolvedTimeoutMs = timeoutMs || openAIConfig.timeoutMs;
  const resolvedTurnTimeoutMs = Math.min(
    openAIConfig.turnTimeoutMs || 120000,
    resolvedTimeoutMs
  );

  const context = await resolveContext({ incidentId, batchId });
  const investigationId = await generateNextInvestigationId();

  const resolvedUserRequest =
    userRequest?.trim() ||
    (context.incident
      ? `Investigate incident ${context.incident.incidentId} (${context.incident.incidentType}) for batch ${context.batchId}.`
      : `Investigate safety and supply-chain compliance for batch ${context.batchId}.`);

  const executionState = new ExecutionState({
    investigationId,
    model: resolvedModel,
    executionMode: resolvedMode,
    maxIterations: resolvedMaxIterations,
    timeoutMs: resolvedTimeoutMs,
  });

  const memory = new AgentMemory();
  memory.setSystemPrompt(buildSystemPrompt());
  memory.addUserMessage(
    buildInitialPrompt({
      incident: context.incident,
      batchId: context.batchId,
      userRequest: resolvedUserRequest,
    })
  );

  const investigationDoc = await Investigation.create({
    investigationId,
    incidentId:
      context.incident?.incidentId || (incidentId ? incidentId.trim().toUpperCase() : null),
    incidentRef: context.incident?._id || null,
    batchId: context.batchId,
    batchRef: context.batchRef,
    userRequest: resolvedUserRequest,
    agentStatus: 'RUNNING',
    model: resolvedModel,
    executionMode: resolvedMode,
    maxIterations: resolvedMaxIterations,
    startedAt: executionState.startedAt,
    conversationMessages: memory.getResponseInput(),
    isSynthetic: true,
  });

  if (resolvedMode === 'deterministic') {
    return executeDeterministicFlow({
      investigationDoc,
      executionState,
      memory,
      toolRegistry,
      resolvedTimeoutMs,
      reason: '',
    });
  }

  const isLiveSdkClient = !openaiClient;
  let client = openaiClient;
  if (!client) {
    try {
      client = createOpenAIClient({ timeoutMs: resolvedTurnTimeoutMs });
    } catch (configError) {
      const safeError = sanitizeOpenAIError(configError);
      executionState.recordError('OPENAI_CONFIG', safeError.code, safeError.message);
      executionState.finish('FAILED', 'OPENAI_NOT_CONFIGURED');
      const fallback = buildFallbackReport({
        incidentId: investigationDoc.incidentId,
        batchId: context.batchId,
        investigationStatus: 'FAILED',
        executionState,
        memory,
        reason: safeError.message,
      });
      await persistInvestigationSafe(investigationDoc, executionState, memory, fallback, true);
      return Investigation.findOne({ investigationId }).populate('batchRef incidentRef').lean();
    }
  }

  await executeAgentLoop({
    investigationDoc,
    executionState,
    memory,
    client,
    toolRegistry,
    incidentId: investigationDoc.incidentId,
    batchId: context.batchId,
    streamResponses: isLiveSdkClient,
    turnTimeoutMs: resolvedTurnTimeoutMs,
  });

  try {
    const saved = await Investigation.findOne({ investigationId })
      .populate('batchRef incidentRef')
      .lean();
    if (saved) return saved;
  } catch (err) {
    console.error('[agent] Unable to reload persisted investigation:', err.message);
  }

  const fallbackObj = investigationDoc.toObject();
  delete fallbackObj.conversationMessages;
  return fallbackObj;
}

export async function resumeInvestigation({
  investigationId,
  instruction = '',
  additionalIterations = 4,
  timeoutMs = null,
  mode = 'agent',
  openaiClient = null,
  toolRegistry = createToolRegistry(),
} = {}) {
  const normalizedId = investigationId.trim().toUpperCase();
  const investigationDoc = await Investigation.findOne({ investigationId: normalizedId }).select(
    '+conversationMessages'
  );

  if (!investigationDoc) {
    throw new AppError(
      `Investigation '${normalizedId}' not found`,
      404,
      'INVESTIGATION_NOT_FOUND'
    );
  }

  const openAIConfig = getOpenAIConfig();
  const resolvedTimeoutMs = timeoutMs || openAIConfig.timeoutMs;
  const resolvedTurnTimeoutMs = Math.min(
    openAIConfig.turnTimeoutMs || 120000,
    resolvedTimeoutMs
  );

  const previousStatus = investigationDoc.agentStatus;
  investigationDoc.resumeHistory.push({
    resumedAt: new Date(),
    instruction: instruction?.trim() || (mode === 'deterministic' ? 'Deterministic evidence synthesis' : ''),
    previousStatus,
  });

  const executionState = new ExecutionState({
    investigationId: investigationDoc.investigationId,
    model: investigationDoc.model || openAIConfig.model,
    maxIterations: investigationDoc.maxIterations || openAIConfig.maxIterations,
    timeoutMs: resolvedTimeoutMs,
    startedAt: investigationDoc.startedAt,
  });
  executionState.restoreFromSaved(investigationDoc);

  const memory = new AgentMemory();
  if (
    Array.isArray(investigationDoc.conversationMessages) &&
    investigationDoc.conversationMessages.length > 0
  ) {
    memory.restoreFromSaved(
      investigationDoc.conversationMessages,
      investigationDoc.toolCalls
    );
    memory.setSystemPrompt(buildSystemPrompt());
  } else {
    memory.setSystemPrompt(buildSystemPrompt());
    memory.addUserMessage(
      buildInitialPrompt({
        incident: null,
        batchId: investigationDoc.batchId,
        userRequest: investigationDoc.userRequest,
      })
    );
  }

  // Deterministic offline resume mode: collect any missing MongoDB tool evidence and
  // synthesize a validated 16-field report with zero external LLM calls.
  if (mode === 'deterministic') {
    return executeDeterministicFlow({
      investigationDoc,
      executionState,
      memory,
      toolRegistry,
      resolvedTimeoutMs,
      reason: instruction?.trim()
        ? `Deterministic synthesis requested (${instruction.trim()}).`
        : '',
    });
  }

  executionState.executionMode = 'agent';
  executionState.resetRunTimer(additionalIterations, resolvedTimeoutMs);
  memory.addUserMessage(
    buildResumePrompt({
      instruction: instruction?.trim(),
      priorStatus: previousStatus,
      completedToolsSummary: buildResumeToolSummary(executionState.toolCalls),
    })
  );

  const isLiveSdkClient = !openaiClient;
  let client = openaiClient;
  if (!client) {
    try {
      client = createOpenAIClient({ timeoutMs: resolvedTurnTimeoutMs });
    } catch (configError) {
      const safeError = sanitizeOpenAIError(configError);
      executionState.recordError('OPENAI_CONFIG', safeError.code, safeError.message);
      executionState.finish('FAILED', 'OPENAI_NOT_CONFIGURED');
      const fallback = buildFallbackReport({
        incidentId: investigationDoc.incidentId,
        batchId: investigationDoc.batchId,
        investigationStatus: 'FAILED',
        executionState,
        memory,
        reason: safeError.message,
      });
      await persistInvestigationSafe(investigationDoc, executionState, memory, fallback, true);
      return Investigation.findOne({ investigationId: normalizedId })
        .populate('batchRef incidentRef')
        .lean();
    }
  }

  await executeAgentLoop({
    investigationDoc,
    executionState,
    memory,
    client,
    toolRegistry,
    incidentId: investigationDoc.incidentId,
    batchId: investigationDoc.batchId,
    streamResponses: isLiveSdkClient,
    turnTimeoutMs: resolvedTurnTimeoutMs,
  });

  try {
    const saved = await Investigation.findOne({ investigationId: normalizedId })
      .populate('batchRef incidentRef')
      .lean();
    if (saved) return saved;
  } catch (err) {
    console.error('[agent] Unable to reload resumed investigation:', err.message);
  }

  const fallbackObj = investigationDoc.toObject();
  delete fallbackObj.conversationMessages;
  return fallbackObj;
}
