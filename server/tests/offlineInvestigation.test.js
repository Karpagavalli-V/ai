import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';

import { resumeInvestigation, runInvestigation } from '../src/agent/orchestrator.js';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { Investigation } from '../src/models/index.js';
import { seedDatabase } from '../src/seed/seed.js';
import { expandSeedDatabase } from '../src/seed/seedExpand.js';

const TEMP_DB_DIR = path.join(os.tmpdir(), `recallpilot-offline-${process.pid}`);
const MONGOD_EXE = 'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe';
const TEST_PORT = 27122;
const TEST_DB_NAME = 'recallpilot_offline_test';
const TEST_MONGO_URI =
  process.env.TEST_OFFLINE_MONGODB_URI || `mongodb://127.0.0.1:${TEST_PORT}/${TEST_DB_NAME}`;

let mongodProc = null;
let httpServer = null;
let baseApiUrl = '';

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function startTempMongod() {
  if (process.env.TEST_OFFLINE_MONGODB_URI || !fs.existsSync(MONGOD_EXE)) {
    return;
  }
  fs.rmSync(TEMP_DB_DIR, { recursive: true, force: true });
  fs.mkdirSync(TEMP_DB_DIR, { recursive: true });
  mongodProc = spawn(
    MONGOD_EXE,
    ['--dbpath', TEMP_DB_DIR, '--port', String(TEST_PORT), '--bind_ip', '127.0.0.1', '--quiet'],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );
  mongodProc.stdout.on('data', () => {});
  mongodProc.stderr.on('data', () => {});

  let lastErr = null;
  for (let i = 0; i < 20; i += 1) {
    try {
      await connectDB(TEST_MONGO_URI);
      return;
    } catch (err) {
      lastErr = err;
      await wait(400);
    }
  }
  throw new Error(`Unable to start temp mongod on port ${TEST_PORT}: ${lastErr?.message}`);
}

describe('RecallPilot AI — Offline Deterministic Investigation Mode (Zero AI Calls)', () => {
  before(async () => {
    await startTempMongod();
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_MONGO_URI);
    }
    await seedDatabase();
    await expandSeedDatabase({
      connection: mongoose.connection,
      expectedDbNames: [TEST_DB_NAME],
      allowProduction: true,
    });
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
        // Ignore transient Windows temp directory lock on shutdown
      }
    }
  });

  it('1. Recovers HTTP 429 zero-tool-call failure via deterministic offline resume with 0 AI calls', async () => {
    const rateLimitedCalls = [];
    const client429 = {
      responses: {
        async create(req) {
          rateLimitedCalls.push(req);
          const err = new Error(
            '429 Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day.'
          );
          err.status = 429;
          throw err;
        },
      },
    };

    const failedInv = await runInvestigation({
      incidentId: 'INC-2026-001',
      mode: 'agent',
      openaiClient: client429,
    });

    assert.equal(rateLimitedCalls.length, 1);
    assert.equal(failedInv.agentStatus, 'FAILED');
    assert.equal(failedInv.executionMode, 'agent');
    assert.equal(failedInv.toolCalls.length, 0);
    assert.equal(failedInv.errors[0].code, 'OPENAI_RATE_LIMITED');
    assert.ok(failedInv.finalReport.limitations.some((l) => /Offline Deterministic/i.test(l)));

    // Resume via HTTP API in deterministic mode without OpenRouter access
    const prevKey = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = '';
    let resumed;
    try {
      const res = await fetch(
        `${baseApiUrl}/investigations/${encodeURIComponent(failedInv.investigationId)}/resume`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'deterministic' }),
        }
      );
      assert.equal(res.status, 200);
      const body = await res.json();
      resumed = body.data;
    } finally {
      process.env.OPENAI_API_KEY = prevKey;
    }

    assert.equal(resumed.agentStatus, 'COMPLETED');
    assert.equal(resumed.executionMode, 'deterministic');
    assert.equal(resumed.stoppingReason, 'DETERMINISTIC_SYNTHESIS_COMPLETED');
    assert.equal(resumed.toolCalls.length, 6);
    assert.equal(resumed.finalReport.investigationStatus, 'COMPLETED');
    assert.equal(resumed.finalReport.batchId, 'HNY-2026-104');
    assert.equal(resumed.finalReport.identifiedProduct.productId, 'PRD-1001');
    assert.equal(resumed.finalReport.missingDocuments.length, 1);
    assert.equal(resumed.finalReport.missingDocuments[0].documentId, 'DOC-2026-002');
    assert.ok(
      resumed.finalReport.missingDocuments[0].impact.includes('must not be treated alone as proof of contamination')
    );
    assert.equal(resumed.finalReport.riskAssessment.overallRiskLevel, 'CRITICAL');
    assert.ok(
      resumed.finalReport.discrepancies.some(
        (d) => d.classification === 'CONFIRMED_DISCREPANCY' && d.details.includes('2650')
      )
    );
    assert.ok(
      resumed.finalReport.recommendations.every((r) => r.requiresHumanApproval === true)
    );
  });

  it('2. Supports launching direct offline investigations over HTTP API without OpenAI credentials', async () => {
    const prevKey = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = '';
    try {
      const badRes = await fetch(`${baseApiUrl}/investigations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batchId: 'HNY-2026-104', mode: 'invalid_mode' }),
      });
      assert.equal(badRes.status, 400);

      const res = await fetch(`${baseApiUrl}/investigations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batchId: 'HNY-2026-104', mode: 'deterministic' }),
      });
      assert.equal(res.status, 201);
      const body = await res.json();
      const inv = body.data;

      assert.equal(inv.agentStatus, 'COMPLETED');
      assert.equal(inv.executionMode, 'deterministic');
      assert.equal(inv.model, 'deterministic-offline');
      assert.equal(inv.toolCalls.length, 6);
      assert.equal(inv.errors.length, 0);
      assert.equal(inv.finalReport.identifiedProduct.productId, 'PRD-1001');
      assert.equal(inv.finalReport.verifiedDocuments.length, 3);
      assert.equal(inv.finalReport.missingDocuments.length, 1);
    } finally {
      process.env.OPENAI_API_KEY = prevKey;
    }
  });

  it('3. Investigates all five expanded product scenarios (missing docs, discrepancies, and clean controls) offline', async () => {
    // PRD-1007 / INF-2026-701: missing lab report DOC-2026-021 + 180 tin discrepancy DOC-2026-020
    const inf = await runInvestigation({
      incidentId: 'INC-2026-010',
      mode: 'deterministic',
    });
    assert.equal(inf.agentStatus, 'COMPLETED');
    assert.equal(inf.finalReport.identifiedProduct.productId, 'PRD-1007');
    assert.equal(inf.finalReport.riskAssessment.overallRiskLevel, 'CRITICAL');
    assert.equal(inf.finalReport.missingDocuments.length, 1);
    assert.equal(inf.finalReport.missingDocuments[0].documentId, 'DOC-2026-021');
    assert.ok(
      inf.finalReport.missingDocuments[0].impact.includes('must not be treated alone as proof of contamination')
    );
    assert.ok(
      inf.finalReport.discrepancies.some(
        (d) =>
          d.classification === 'CONFIRMED_DISCREPANCY' &&
          d.evidenceRefs.includes('DOC-2026-020')
      )
    );
    assert.ok(
      inf.finalReport.discrepancies.some(
        (d) => d.classification === 'UNVERIFIED_RISK' && d.evidenceRefs.includes('INC-2026-010')
      )
    );

    // PRD-1008 / NUT-2026-804: ELISA allergen cross-contact discrepancy on QUARANTINED batch
    const nut = await runInvestigation({
      incidentId: 'INC-2026-011',
      mode: 'deterministic',
    });
    assert.equal(nut.agentStatus, 'COMPLETED');
    assert.equal(nut.finalReport.identifiedProduct.productId, 'PRD-1008');
    assert.equal(nut.finalReport.batchInformation.currentStatus, 'QUARANTINED');
    assert.equal(nut.finalReport.riskAssessment.overallRiskLevel, 'CRITICAL');
    assert.ok(
      nut.finalReport.discrepancies.some(
        (d) => d.evidenceRefs.includes('DOC-2026-024') && d.details.includes('18.5 ppm')
      )
    );

    // PRD-1009 / JCE-2026-902: Cold-chain thermal excursion discrepancy
    const jce = await runInvestigation({
      incidentId: 'INC-2026-012',
      mode: 'deterministic',
    });
    assert.equal(jce.agentStatus, 'COMPLETED');
    assert.equal(jce.finalReport.identifiedProduct.productId, 'PRD-1009');
    assert.equal(jce.finalReport.riskAssessment.overallRiskLevel, 'HIGH');
    assert.ok(
      jce.finalReport.discrepancies.some(
        (d) =>
          d.evidenceRefs.includes('DOC-2026-026') &&
          d.details.includes('11.6°C') &&
          d.details.includes('195 minutes')
      )
    );

    // PRD-1010 / OTC-2026-951: Blister foil lot discrepancy + PENDING lab stability assay
    const otc = await runInvestigation({
      incidentId: 'INC-2026-013',
      mode: 'deterministic',
    });
    assert.equal(otc.agentStatus, 'COMPLETED');
    assert.equal(otc.finalReport.identifiedProduct.productId, 'PRD-1010');
    assert.equal(otc.finalReport.batchInformation.currentStatus, 'HOLD');
    assert.equal(otc.finalReport.riskAssessment.overallRiskLevel, 'HIGH');
    assert.ok(
      otc.finalReport.discrepancies.some(
        (d) => d.classification === 'CONFIRMED_DISCREPANCY' && d.evidenceRefs.includes('DOC-2026-030')
      )
    );
    assert.ok(
      otc.finalReport.discrepancies.some(
        (d) => d.classification === 'UNVERIFIED_RISK' && d.evidenceRefs.includes('DOC-2026-029')
      )
    );

    // Clean control batches across expanded products (PRD-1007, PRD-1010, PRD-1011)
    for (const [batchId, expectedProductId] of [
      ['INF-2026-702', 'PRD-1007'],
      ['OTC-2026-955', 'PRD-1010'],
      ['GRN-2026-120', 'PRD-1011'],
    ]) {
      const cleanInv = await runInvestigation({
        batchId,
        mode: 'deterministic',
      });
      assert.equal(cleanInv.agentStatus, 'COMPLETED');
      assert.equal(cleanInv.executionMode, 'deterministic');
      assert.equal(cleanInv.finalReport.identifiedProduct.productId, expectedProductId);
      assert.equal(
        cleanInv.finalReport.riskAssessment.overallRiskLevel,
        'LOW',
        `Expected clean control ${batchId} (${expectedProductId}) to be LOW risk`
      );
      assert.equal(cleanInv.finalReport.discrepancies.length, 0);
      assert.equal(cleanInv.finalReport.missingDocuments.length, 0);
      assert.ok(cleanInv.finalReport.verifiedDocuments.length >= 2);
      assert.ok(
        cleanInv.finalReport.recommendations.every((r) => r.requiresHumanApproval === true)
      );
    }
  });

  it('4. Handles unknown batches safely and enriches partial runs without repeating existing tools', async () => {
    const unknownInv = await runInvestigation({
      batchId: 'NO-SUCH-BATCH-999',
      mode: 'deterministic',
    });
    assert.equal(unknownInv.agentStatus, 'INSUFFICIENT_EVIDENCE');
    assert.equal(unknownInv.executionMode, 'deterministic');
    assert.equal(unknownInv.finalReport.riskAssessment.overallRiskLevel, 'UNKNOWN');
    assert.equal(unknownInv.finalReport.findings.length, 0);
    assert.equal(unknownInv.finalReport.affectedOrganizations.length, 0);

    // Partial run where only getBatchDetails succeeded before OpenRouter failed on turn 2
    const partialClient = {
      responses: {
        async create(req) {
          const hasToolOutput = (req.input || []).some((m) => m?.type === 'function_call_output');
          if (!hasToolOutput) {
            return {
              id: 'resp_partial_1',
              output: [
                {
                  type: 'function_call',
                  call_id: 'call_p1',
                  name: 'getBatchDetails',
                  arguments: JSON.stringify({ batchId: 'HNY-2026-104' }),
                },
              ],
            };
          }
          const err = new Error('429 Rate limit exceeded');
          err.status = 429;
          throw err;
        },
      },
    };

    const partialFailed = await runInvestigation({
      batchId: 'HNY-2026-104',
      mode: 'agent',
      openaiClient: partialClient,
    });
    assert.equal(partialFailed.agentStatus, 'FAILED');
    assert.equal(partialFailed.toolCalls.length, 1);

    const resumed = await resumeInvestigation({
      investigationId: partialFailed.investigationId,
      mode: 'deterministic',
    });
    assert.equal(resumed.agentStatus, 'COMPLETED');
    assert.equal(resumed.executionMode, 'deterministic');
    assert.equal(resumed.toolCalls.length, 6);
    assert.equal(
      resumed.toolCalls.filter((t) => t.toolName === 'getBatchDetails').length,
      1
    );
    assert.equal(resumed.toolCalls[0].callId, 'call_p1');
  });
});
