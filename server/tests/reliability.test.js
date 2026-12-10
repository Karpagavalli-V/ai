import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import { AgentMemory } from '../src/agent/agentMemory.js';
import { buildDeterministicEvidenceReport } from '../src/agent/evidenceSynthesizer.js';
import { ExecutionState } from '../src/agent/executionState.js';
import { resumeInvestigation, runInvestigation } from '../src/agent/orchestrator.js';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { createOpenAIClient, getOpenAIConfig, sanitizeOpenAIError } from '../src/config/openai.js';
import { Investigation } from '../src/models/index.js';
import { seedDatabase } from '../src/seed/seed.js';
import { getBatchDetailsTool } from '../src/tools/getBatchDetails.js';
import { getProductDetailsTool } from '../src/tools/getProductDetails.js';
import { getShipmentRecordsTool } from '../src/tools/getShipmentRecords.js';
import { searchDocumentsTool } from '../src/tools/searchDocuments.js';
import { traceBatchJourneyTool } from '../src/tools/traceBatchJourney.js';
import { verifyDocumentTool } from '../src/tools/verifyDocument.js';

const TEMP_DB_DIR = path.join(os.tmpdir(), `recallpilot-reliability-${process.pid}`);
const MONGOD_EXE = 'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe';
const TEST_PORT = 27118;
const TEST_MONGO_URI =
  process.env.TEST_RELIABILITY_MONGODB_URI ||
  `mongodb://127.0.0.1:${TEST_PORT}/recallpilot_reliability_test`;

let mongodProc = null;
let httpServer = null;
let baseApiUrl = '';

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createScriptedResponsesClient(handlers) {
  let idx = 0;
  const capturedRequests = [];
  return {
    capturedRequests,
    responses: {
      async create(req, options = {}) {
        capturedRequests.push({ req, options });
        const handler = handlers[Math.min(idx, handlers.length - 1)];
        idx += 1;
        if (typeof handler === 'function') {
          return handler(req, options, idx);
        }
        return handler;
      },
    },
  };
}

describe('RecallPilot AI — Investigation Reliability & Deterministic Synthesis (Offline)', () => {
  before(async () => {
    if (!process.env.TEST_RELIABILITY_MONGODB_URI && fs.existsSync(MONGOD_EXE)) {
      fs.rmSync(TEMP_DB_DIR, { recursive: true, force: true });
      fs.mkdirSync(TEMP_DB_DIR, { recursive: true });
      mongodProc = spawn(
        MONGOD_EXE,
        ['--dbpath', TEMP_DB_DIR, '--port', String(TEST_PORT), '--bind_ip', '127.0.0.1'],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );
      mongodProc.stdout.on('data', () => {});
      mongodProc.stderr.on('data', () => {});
      await wait(2500);
    }

    await connectDB(TEST_MONGO_URI);
    await seedDatabase();
    await Investigation.deleteMany({});

    const app = createApp({ clientUrl: 'http://localhost:5173' });
    httpServer = http.createServer(app);
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const addr = httpServer.address();
    baseApiUrl = `http://127.0.0.1:${addr.port}/api`;
  });

  after(async () => {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    await disconnectDB();
    if (mongodProc?.pid) {
      spawnSync('taskkill', ['/pid', String(mongodProc.pid), '/T', '/F'], { stdio: 'ignore' });
      await wait(1000);
      try {
        fs.rmSync(TEMP_DB_DIR, { recursive: true, force: true });
      } catch {
        // ignore temp lock cleanup
      }
    }
  });

  it('1. Enforces maxRetries=0, turnTimeout config, error classification, and secret redaction', () => {
    const cfg = getOpenAIConfig();
    assert.ok(cfg.turnTimeoutMs >= 1000);

    const sdkClient = createOpenAIClient({ apiKey: 'sk-dummy-offline-test-key' });
    assert.equal(sdkClient.maxRetries, 0);

    const rateErr = new Error(
      '429 Rate limit exceeded: free-models-per-day using sk-secretkey999 and mongodb+srv://user:pass@cluster.net'
    );
    rateErr.status = 429;
    const safeRate = sanitizeOpenAIError(rateErr);
    assert.equal(safeRate.isRateLimit, true);
    assert.equal(safeRate.errorType, 'RATE_LIMITED');
    assert.equal(safeRate.retryableWithLLM, false);
    assert.ok(safeRate.message.includes('[REDACTED_KEY]'));
    assert.ok(safeRate.message.includes('[REDACTED_DB_URI]'));
    assert.ok(!safeRate.message.includes('sk-secretkey999'));

    const timeoutErr = new Error('OpenAI/OpenRouter turn timed out after 120000ms');
    timeoutErr.name = 'AbortError';
    const safeTimeout = sanitizeOpenAIError(timeoutErr);
    assert.equal(safeTimeout.isTimeout, true);
    assert.equal(safeTimeout.errorType, 'TIMEOUT');
  });

  it('2. Recovers safely from OpenRouter 429 rate limit after tool calls without retrying or losing evidence', async () => {
    let callCount = 0;
    const rateLimitAfterToolsClient = createScriptedResponsesClient([
      () => {
        callCount += 1;
        return {
          id: 'resp_rl_1',
          output: [
            {
              type: 'function_call',
              call_id: 'call_batch_1',
              name: 'getBatchDetails',
              arguments: JSON.stringify({ batchId: 'HNY-2026-104' }),
            },
            {
              type: 'function_call',
              call_id: 'call_ship_1',
              name: 'getShipmentRecords',
              arguments: JSON.stringify({ batchId: 'HNY-2026-104' }),
            },
            {
              type: 'function_call',
              call_id: 'call_verify_1',
              name: 'verifyDocument',
              arguments: JSON.stringify({ batchId: 'HNY-2026-104' }),
            },
          ],
        };
      },
      () => {
        callCount += 1;
        const err = new Error('429 Rate limit exceeded: free-models-per-day.');
        err.status = 429;
        throw err;
      },
    ]);

    const inv = await runInvestigation({
      incidentId: 'INC-2026-001',
      openaiClient: rateLimitAfterToolsClient,
    });

    // Must not execute blind retry requests once 429 is hit
    assert.equal(callCount, 2);
    assert.equal(inv.agentStatus, 'FAILED');
    assert.equal(inv.stoppingReason, 'OPENAI_API_ERROR');
    assert.equal(inv.errors[0].code, 'OPENAI_RATE_LIMITED');
    assert.equal(inv.toolCalls.length, 3);

    // Deterministic fallback preserves ALL 16 structured report fields from retrieved data
    assert.equal(inv.finalReport.identifiedProduct.productId, 'PRD-1001');
    assert.equal(inv.finalReport.identifiedProduct.productName, 'Organic Honey 500g');
    assert.equal(inv.finalReport.batchInformation.productionQuantity, 2400);
    assert.ok(inv.finalReport.missingDocuments.some((d) => d.documentId === 'DOC-2026-002'));
    assert.ok(
      inv.finalReport.discrepancies.some(
        (d) => d.classification === 'CONFIRMED_DISCREPANCY' && d.details.includes('2650')
      )
    );
    assert.ok(inv.finalReport.findings.length >= 3);
    assert.ok(inv.finalReport.evidenceReferences.includes('DOC-2026-002'));
  });

  it('3. Enforces bounded per-turn AbortController timeout and preserves evidence on TIMED_OUT', async () => {
    const slowTurnClient = createScriptedResponsesClient([
      () => ({
        id: 'resp_t_1',
        output: [
          {
            type: 'function_call',
            call_id: 'call_t_batch',
            name: 'getBatchDetails',
            arguments: JSON.stringify({ batchId: 'HNY-2026-104' }),
          },
          {
            type: 'function_call',
            call_id: 'call_t_trace',
            name: 'traceBatchJourney',
            arguments: JSON.stringify({ batchId: 'HNY-2026-104' }),
          },
        ],
      }),
      (_req, options) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener('abort', () => {
            reject(options.signal.reason || new Error('OpenAI/OpenRouter turn timed out'));
          });
        }),
    ]);

    const inv = await runInvestigation({
      incidentId: 'INC-2026-001',
      timeoutMs: 1200,
      openaiClient: slowTurnClient,
    });

    assert.equal(inv.agentStatus, 'TIMED_OUT');
    assert.ok(['TURN_TIMEOUT_EXCEEDED', 'EXECUTION_TIMEOUT_EXCEEDED'].includes(inv.stoppingReason));
    assert.equal(inv.finalReport.investigationStatus, 'TIMED_OUT');
    assert.equal(inv.finalReport.identifiedProduct.manufacturerName, 'Swarna Foods');
    assert.ok(inv.finalReport.affectedOrganizations.length >= 6);
    assert.ok(inv.finalReport.evidenceReferences.includes('EVT-1007'));
  });

  it('4. Replays INVG-2026-001 8-tool-call fixture and completes deterministically offline (0 OpenRouter calls)', async () => {
    // Build real tool outputs from local seeded MongoDB matching INVG-2026-001's exact 8 calls
    const [r1, r2, r3, r4, r5, r6, r7, r8] = await Promise.all([
      getBatchDetailsTool.execute({ batchId: 'HNY-2026-104' }),
      getProductDetailsTool.execute({ productName: 'Organic Honey 500g' }),
      traceBatchJourneyTool.execute({ batchId: 'HNY-2026-104' }),
      getShipmentRecordsTool.execute({ batchId: 'HNY-2026-104' }),
      searchDocumentsTool.execute({ batchId: 'HNY-2026-104' }),
      verifyDocumentTool.execute({ batchId: 'HNY-2026-104' }),
      searchDocumentsTool.execute({ batchId: 'HNY-2026-104', documentType: 'INSPECTION_REPORT' }),
      traceBatchJourneyTool.execute({
        batchId: 'HNY-2026-104',
        eventTypes: ['DISCREPANCY_FLAGGED', 'QUARANTINE_PLACED'],
      }),
    ]);

    const batch = await (await import('../src/models/index.js')).Batch.findOne({
      batchId: 'HNY-2026-104',
    });
    const incident = await (await import('../src/models/index.js')).Incident.findOne({
      incidentId: 'INC-2026-001',
    });

    await Investigation.deleteOne({ investigationId: 'INVG-2026-001' });
    await Investigation.create({
      investigationId: 'INVG-2026-001',
      incidentId: 'INC-2026-001',
      incidentRef: incident._id,
      batchId: 'HNY-2026-104',
      batchRef: batch._id,
      userRequest: 'Investigate incident INC-2026-001 (Potential contamination) for batch HNY-2026-104.',
      agentStatus: 'FAILED',
      model: 'recursive/flint-v1.1:free',
      selectedTools: [
        'getBatchDetails',
        'getProductDetails',
        'traceBatchJourney',
        'getShipmentRecords',
        'searchDocuments',
        'verifyDocument',
      ],
      iterationCount: 5,
      maxIterations: 8,
      stoppingReason: 'OPENAI_API_ERROR',
      errors: [
        {
          stage: 'OPENAI_API',
          code: 'OPENAI_API_ERROR',
          message: 'OpenAI/OpenRouter turn timed out after 240000ms',
        },
      ],
      conversationMessages: [
        { role: 'developer', content: 'System prompt' },
        { role: 'user', content: 'Investigate HNY-2026-104' },
        { type: 'reasoning', id: 'rs_1', summary: [{ text: 'Large reasoning blob...' }] },
        {
          type: 'function_call',
          call_id: 'call_invg_1',
          name: 'getBatchDetails',
          arguments: JSON.stringify({ batchId: 'HNY-2026-104' }),
        },
        {
          type: 'function_call_output',
          call_id: 'call_invg_1',
          output: JSON.stringify(r1),
        },
      ],
      toolCalls: [
        { callId: 'c1', iteration: 1, toolName: 'getBatchDetails', arguments: { batchId: 'HNY-2026-104' }, status: 'SUCCESS', output: r1, evidenceReferences: r1.evidenceReferences },
        { callId: 'c2', iteration: 1, toolName: 'getProductDetails', arguments: { productName: 'Organic Honey 500g' }, status: 'SUCCESS', output: r2, evidenceReferences: r2.evidenceReferences },
        { callId: 'c3', iteration: 2, toolName: 'traceBatchJourney', arguments: { batchId: 'HNY-2026-104' }, status: 'SUCCESS', output: r3, evidenceReferences: r3.evidenceReferences },
        { callId: 'c4', iteration: 2, toolName: 'getShipmentRecords', arguments: { batchId: 'HNY-2026-104' }, status: 'SUCCESS', output: r4, evidenceReferences: r4.evidenceReferences },
        { callId: 'c5', iteration: 2, toolName: 'searchDocuments', arguments: { batchId: 'HNY-2026-104' }, status: 'SUCCESS', output: r5, evidenceReferences: r5.evidenceReferences },
        { callId: 'c6', iteration: 3, toolName: 'verifyDocument', arguments: { batchId: 'HNY-2026-104' }, status: 'SUCCESS', output: r6, evidenceReferences: r6.evidenceReferences },
        { callId: 'c7', iteration: 3, toolName: 'searchDocuments', arguments: { batchId: 'HNY-2026-104', documentType: 'INSPECTION_REPORT' }, status: 'SUCCESS', output: r7, evidenceReferences: r7.evidenceReferences },
        { callId: 'c8', iteration: 4, toolName: 'traceBatchJourney', arguments: { batchId: 'HNY-2026-104', eventTypes: ['DISCREPANCY_FLAGGED', 'QUARANTINE_PLACED'] }, status: 'SUCCESS', output: r8, evidenceReferences: r8.evidenceReferences },
      ],
      isSynthetic: true,
    });

    // Resume deterministically over HTTP API without requiring OpenAI/OpenRouter calls
    const res = await fetch(`${baseApiUrl}/investigations/INVG-2026-001/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'deterministic',
      }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    const completed = body.data;

    assert.equal(completed.agentStatus, 'COMPLETED');
    assert.equal(completed.stoppingReason, 'DETERMINISTIC_SYNTHESIS_COMPLETED');
    assert.equal(completed.iterationCount, 5);
    assert.equal(completed.toolCalls.length, 8);
    assert.equal(completed.resumeHistory.length, 1);

    const report = completed.finalReport;
    assert.equal(report.incidentId, 'INC-2026-001');
    assert.equal(report.batchId, 'HNY-2026-104');
    assert.equal(report.investigationStatus, 'COMPLETED');
    assert.equal(report.identifiedProduct.productId, 'PRD-1001');
    assert.equal(report.identifiedProduct.manufacturerName, 'Swarna Foods');
    assert.equal(report.identifiedProduct.gtin, '8901234500104');
    assert.equal(report.batchInformation.productionQuantity, 2400);
    assert.equal(report.batchInformation.unit, 'jars');
    assert.equal(report.batchInformation.currentStatus, 'UNDER_INVESTIGATION');

    // Empty filtered follow-up calls (c7, c8) must not wipe c3's 9 events or c5/c6's 6 docs
    assert.ok(report.affectedOrganizations.length >= 6);
    assert.equal(report.verifiedDocuments.length, 3);
    assert.equal(report.missingDocuments.length, 1);
    assert.equal(report.missingDocuments[0].documentId, 'DOC-2026-002');
    assert.ok(report.missingDocuments[0].impact.toLowerCase().includes('not'));
    assert.ok(
      report.discrepancies.some(
        (d) =>
          d.classification === 'CONFIRMED_DISCREPANCY' &&
          d.details.includes('2650') &&
          d.details.includes('2400')
      )
    );
    assert.ok(
      report.discrepancies.some(
        (d) => d.classification === 'UNVERIFIED_RISK' && d.evidenceRefs.includes('INC-2026-001')
      )
    );
    assert.equal(report.riskAssessment.overallRiskLevel, 'CRITICAL');
    assert.ok(
      report.riskAssessment.unverifiedRisks.some((r) => r.toLowerCase().includes('unverified'))
    );
    assert.ok(report.findings.length >= 5);
    assert.ok(report.recommendations.every((r) => r.requiresHumanApproval === true));
    assert.equal(report.executedToolCalls.length, 8);
    assert.ok(report.evidenceReferences.includes('EVT-1009'));
    assert.ok(report.limitations.some((l) => l.includes('deterministic evidence synthesis')));
  });

  it('5. Enforces safe UNKNOWN outcome when records are missing and avoids declaring contamination on missing certificate alone', () => {
    const emptyState = new ExecutionState({
      investigationId: 'INVG-TEST-EMPTY',
      model: 'recursive/flint-v1.1:free',
    });
    emptyState.recordToolCall({
      callId: 'c_empty',
      iteration: 1,
      toolName: 'getBatchDetails',
      arguments: { batchId: 'NO-SUCH-BATCH' },
      status: 'SUCCESS',
      output: { ok: true, found: false, evidenceReferences: [], data: { batchId: 'NO-SUCH-BATCH' } },
      evidenceReferences: [],
    });
    const memEmpty = new AgentMemory();
    const emptyReport = buildDeterministicEvidenceReport({
      batchId: 'NO-SUCH-BATCH',
      investigationStatus: 'INSUFFICIENT_EVIDENCE',
      executionState: emptyState,
      memory: memEmpty,
      isDeterministicMode: true,
    });
    assert.equal(emptyReport.riskAssessment.overallRiskLevel, 'UNKNOWN');
    assert.equal(emptyReport.findings.length, 0);
    assert.equal(emptyReport.affectedOrganizations.length, 0);

    // Missing certificate only (RELEASED batch, zero incidents, zero shipment variance)
    const missingCertState = new ExecutionState({
      investigationId: 'INVG-TEST-CERT',
      model: 'recursive/flint-v1.1:free',
    });
    missingCertState.recordToolCall({
      callId: 'c_b',
      iteration: 1,
      toolName: 'getBatchDetails',
      arguments: { batchId: 'BATCH-CERT-GAP' },
      status: 'SUCCESS',
      output: {
        ok: true,
        found: true,
        evidenceReferences: ['BATCH-CERT-GAP', 'PRD-X'],
        data: {
          batchId: 'BATCH-CERT-GAP',
          productId: 'PRD-X',
          productionQuantity: 500,
          unit: 'units',
          currentStatus: 'RELEASED',
          productSummary: { productId: 'PRD-X', productName: 'Test Item' },
          linkedIncidents: [],
        },
      },
      evidenceReferences: ['BATCH-CERT-GAP', 'PRD-X'],
    });
    missingCertState.recordToolCall({
      callId: 'c_d',
      iteration: 1,
      toolName: 'searchDocuments',
      arguments: { batchId: 'BATCH-CERT-GAP' },
      status: 'SUCCESS',
      output: {
        ok: true,
        found: true,
        evidenceReferences: ['BATCH-CERT-GAP', 'DOC-GAP-1'],
        data: {
          batchId: 'BATCH-CERT-GAP',
          documents: [
            {
              documentId: 'DOC-GAP-1',
              documentType: 'LAB_REPORT',
              fileName: 'LAB_PENDING.pdf',
              filePathPresent: false,
              verificationStatus: 'MISSING',
            },
          ],
        },
      },
      evidenceReferences: ['BATCH-CERT-GAP', 'DOC-GAP-1'],
    });

    const certGapReport = buildDeterministicEvidenceReport({
      batchId: 'BATCH-CERT-GAP',
      investigationStatus: 'COMPLETED',
      executionState: missingCertState,
      memory: new AgentMemory(),
      isDeterministicMode: true,
    });
    assert.notEqual(certGapReport.riskAssessment.overallRiskLevel, 'CRITICAL');
    assert.equal(certGapReport.missingDocuments.length, 1);
    assert.ok(certGapReport.missingDocuments[0].impact.includes('must not be treated alone as proof of contamination'));
  });

  it('6. Agent-mode resume strips prior reasoning blobs, blocks repeated successful tools, and rejects invalid HTTP mode', async () => {
    const resumeClient = createScriptedResponsesClient([
      (req) => {
        // Restored responseInput must strip bulky type='reasoning' entries
        assert.equal(
          req.input.some((item) => item?.type === 'reasoning'),
          false
        );
        // Resume prompt must include digest of already completed calls
        const resumeUserMsg = req.input
          .filter((i) => i.role === 'user')
          .map((i) => i.content)
          .join('\n');
        assert.ok(resumeUserMsg.includes('Already completed successful tool calls'));

        // Intentionally attempt a duplicate getBatchDetails call to verify BLOCKED_DUPLICATE still guards
        return {
          id: 'resp_res_dup',
          output: [
            {
              type: 'function_call',
              call_id: 'call_dup_attempt',
              name: 'getBatchDetails',
              arguments: JSON.stringify({ batchId: 'HNY-2026-104' }),
            },
          ],
        };
      },
      () => ({
        id: 'resp_res_final',
        output_text: JSON.stringify({
          incidentId: 'INC-2026-001',
          batchId: 'HNY-2026-104',
          investigationStatus: 'COMPLETED',
          identifiedProduct: { productId: 'PRD-1001', productName: 'Organic Honey 500g' },
          batchInformation: { batchId: 'HNY-2026-104', productionQuantity: 2400 },
          lifecycleSummary: 'Resumed and finalized cleanly.',
          affectedOrganizations: [],
          verifiedDocuments: [],
          missingDocuments: [],
          discrepancies: [],
          riskAssessment: { overallRiskLevel: 'CRITICAL' },
          findings: [],
          recommendations: [],
          evidenceReferences: ['HNY-2026-104'],
          executedToolCalls: [],
          limitations: [],
        }),
        output: [],
      }),
    ]);

    const resumed = await resumeInvestigation({
      investigationId: 'INVG-2026-001',
      instruction: 'Verify completion in agent mode.',
      additionalIterations: 3,
      openaiClient: resumeClient,
    });

    assert.equal(resumed.agentStatus, 'COMPLETED');
    assert.ok(
      resumed.toolCalls.some(
        (c) => c.toolName === 'getBatchDetails' && c.status === 'BLOCKED_DUPLICATE'
      )
    );

    const badModeRes = await fetch(`${baseApiUrl}/investigations/INVG-2026-001/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'invalid_mode' }),
    });
    assert.equal(badModeRes.status, 400);
  });
});
