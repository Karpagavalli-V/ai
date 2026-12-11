import { Batch, Incident } from '../models/index.js';
import { createToolRegistry } from './toolRegistry.js';

function hasSuccessfulUnfilteredToolCall(toolCalls = [], toolName, batchId) {
  const normalizedBatchId = String(batchId || '').trim().toUpperCase();

  return toolCalls.some((call) => {
    if (call?.status !== 'SUCCESS' || call?.toolName !== toolName) {
      return false;
    }

    const args = call.arguments || {};
    if (toolName === 'getProductDetails') {
      return Boolean(args.productId || args.gtin || args.productName);
    }

    const argBatchId = String(args.batchId || '').trim().toUpperCase();
    if (argBatchId !== normalizedBatchId) {
      return false;
    }

    if (toolName === 'traceBatchJourney') {
      return !Array.isArray(args.eventTypes) || args.eventTypes.length === 0;
    }
    if (toolName === 'searchDocuments') {
      return !args.documentType && !args.verificationStatus;
    }
    if (toolName === 'verifyDocument') {
      return !args.documentId && !args.documentType;
    }
    return true;
  });
}

function resolveProductIdFromCalls(toolCalls = []) {
  for (const call of toolCalls) {
    if (call?.status !== 'SUCCESS' || call?.output?.found !== true) continue;
    const data = call.output?.data;
    if (call.toolName === 'getBatchDetails' && data?.productId) {
      return String(data.productId).trim().toUpperCase();
    }
    if (call.toolName === 'getBatchDetails' && data?.productSummary?.productId) {
      return String(data.productSummary.productId).trim().toUpperCase();
    }
    if (call.toolName === 'getProductDetails' && data?.productId) {
      return String(data.productId).trim().toUpperCase();
    }
  }
  return null;
}

async function runAndRecordTool({
  executionState,
  memory,
  toolRegistry,
  iteration,
  toolName,
  args,
}) {
  if (executionState.isDuplicateCall(toolName, args)) {
    return null;
  }

  const startedMs = Date.now();
  const result = await toolRegistry.executeTool(toolName, args);
  const durationMs = Date.now() - startedMs;
  const callId = `det_call_${executionState.toolCalls.length + 1}`;

  const entry = executionState.recordToolCall({
    callId,
    iteration,
    toolName,
    arguments: result.validatedArgs || args,
    status: result.status,
    durationMs,
    output: result.output,
    error: result.error,
    evidenceReferences: result.evidenceReferences,
  });

  if (result.status === 'ERROR') {
    executionState.recordError('TOOL_EXECUTION', `${toolName}_FAILED`, result.error);
  }

  if (memory) {
    memory.appendResponseOutput([
      {
        type: 'function_call',
        call_id: callId,
        name: toolName,
        arguments: JSON.stringify(result.validatedArgs || args || {}),
      },
    ]);
    memory.addToolResult({
      callId,
      toolName,
      result: result.output,
      evidenceReferences: result.evidenceReferences,
    });
  }

  return entry;
}

/**
 * Deterministically collects all grounded MongoDB evidence for an investigation
 * using only the allowlisted, Zod-validated backend tools and Mongoose models.
 *
 * Preserves any previously collected successful tool calls (so partial runs are enriched
 * rather than overwritten or duplicated) and works cleanly when 0 prior tools ran.
 */
export async function collectDeterministicEvidence({
  incidentId = null,
  batchId,
  executionState,
  memory = null,
  toolRegistry = createToolRegistry(),
} = {}) {
  const normalizedBatchId = String(batchId || '').trim().toUpperCase();
  if (!normalizedBatchId) {
    throw new Error('collectDeterministicEvidence requires a valid batchId.');
  }

  // Safely ensure any existing incident context is verified without exposing raw internals
  let resolvedIncident = null;
  try {
    if (incidentId) {
      resolvedIncident = await Incident.findOne({
        incidentId: String(incidentId).trim().toUpperCase(),
      })
        .select('incidentId batchId incidentType severity status')
        .lean();
    } else {
      resolvedIncident = await Incident.findOne({ batchId: normalizedBatchId })
        .sort({ createdAt: -1 })
        .select('incidentId batchId incidentType severity status')
        .lean();
    }
  } catch (err) {
    executionState.recordError(
      'TOOL_EXECUTION',
      'INCIDENT_LOOKUP_FAILED',
      err?.message || 'Unable to inspect incident context cleanly.'
    );
  }

  const plannedSteps = [];
  let workingBatchProductId = resolveProductIdFromCalls(executionState.toolCalls);

  // 1. Batch & linked incidents
  let ranBatchCheckNow = false;
  let iterationForNewCalls = null;
  const ensureIteration = () => {
    if (iterationForNewCalls === null) {
      iterationForNewCalls = executionState.incrementIteration();
    }
    return iterationForNewCalls;
  };

  if (!hasSuccessfulUnfilteredToolCall(executionState.toolCalls, 'getBatchDetails', normalizedBatchId)) {
    ranBatchCheckNow = true;
    const entry = await runAndRecordTool({
      executionState,
      memory,
      toolRegistry,
      iteration: ensureIteration(),
      toolName: 'getBatchDetails',
      args: { batchId: normalizedBatchId },
    });
    if (entry) {
      plannedSteps.push('getBatchDetails');
      workingBatchProductId =
        resolveProductIdFromCalls([entry]) || workingBatchProductId;
    }
  }

  // Fallback productId lookup if prior calls didn't include batch details
  if (!workingBatchProductId) {
    try {
      const batchRow = await Batch.findOne({ batchId: normalizedBatchId })
        .select('productId')
        .lean();
      if (batchRow?.productId) {
        workingBatchProductId = String(batchRow.productId).trim().toUpperCase();
      }
    } catch {
      // Handled safely via tool failures if MongoDB is unavailable
    }
  }

  // 2. Product details (if batch resolved a productId and no product tool call ran yet)
  if (
    workingBatchProductId &&
    !hasSuccessfulUnfilteredToolCall(executionState.toolCalls, 'getProductDetails', normalizedBatchId)
  ) {
    const entry = await runAndRecordTool({
      executionState,
      memory,
      toolRegistry,
      iteration: ensureIteration(),
      toolName: 'getProductDetails',
      args: { productId: workingBatchProductId },
    });
    if (entry) {
      plannedSteps.push('getProductDetails');
    }
  }

  // 3. Remaining supply-chain timeline, shipment reconciliation, and document verification tools
  const remainingBatchTools = [
    'traceBatchJourney',
    'getShipmentRecords',
    'searchDocuments',
    'verifyDocument',
  ];

  for (const toolName of remainingBatchTools) {
    if (hasSuccessfulUnfilteredToolCall(executionState.toolCalls, toolName, normalizedBatchId)) {
      continue;
    }
    const entry = await runAndRecordTool({
      executionState,
      memory,
      toolRegistry,
      iteration: ensureIteration(),
      toolName,
      args: { batchId: normalizedBatchId },
    });
    if (entry) {
      plannedSteps.push(toolName);
    }
  }

  // Keep existing iterationCount stable if every required tool had already succeeded cleanly
  if (!ranBatchCheckNow && plannedSteps.length === 0 && iterationForNewCalls === null) {
    // No extra iterations needed
  }

  return {
    resolvedIncident,
    executedOfflineTools: plannedSteps,
    totalToolCalls: executionState.toolCalls.length,
  };
}
