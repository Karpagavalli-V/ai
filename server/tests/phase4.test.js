import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { requireRole } from '../src/middleware/auth.js';
import { ApprovalRequest, AuditLog, Batch, Incident, Investigation } from '../src/models/index.js';
import { seedDatabase } from '../src/seed/seed.js';
import { executeApprovedRequest } from '../src/services/approvalService.js';

const TEMP_DB_DIR = path.join(os.tmpdir(), `recallpilot-phase4-${process.pid}`);
const MONGOD_EXE = 'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe';
const TEST_PORT = 27120;
const TEST_MONGO_URI =
  process.env.TEST_PHASE4_MONGODB_URI ||
  `mongodb://127.0.0.1:${TEST_PORT}/recallpilot_phase4_test`;
const DEMO_PASSCODE = process.env.DEMO_OPERATOR_PASSCODE || 'RecallPilot-Demo-2026!';

let mongodProc = null;
let httpServer = null;
let baseApiUrl = '';

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function startTempMongod() {
  fs.rmSync(TEMP_DB_DIR, { recursive: true, force: true });
  fs.mkdirSync(TEMP_DB_DIR, { recursive: true });

  mongodProc = spawn(
    MONGOD_EXE,
    ['--dbpath', TEMP_DB_DIR, '--port', String(TEST_PORT), '--bind_ip', '127.0.0.1', '--quiet'],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  let lastError = '';
  mongodProc.stdout.on('data', () => {});
  mongodProc.stderr.on('data', (chunk) => {
    lastError += chunk.toString();
  });

  const startedAt = Date.now();
  while (Date.now() - startedAt < 20000) {
    try {
      await connectDB(TEST_MONGO_URI);
      return;
    } catch {
      await wait(400);
    }
  }

  throw new Error(`Failed to start temporary mongod on port ${TEST_PORT}: ${lastError}`);
}

async function stopTempMongod() {
  try {
    await disconnectDB();
  } catch {
    // Ignore disconnect errors on shutdown.
  }

  if (mongodProc && !mongodProc.killed) {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(mongodProc.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      mongodProc.kill('SIGTERM');
    }
  }

  await wait(300);
  fs.rmSync(TEMP_DB_DIR, { recursive: true, force: true });
}

async function apiRequest(routePath, { method = 'GET', token = '', body = undefined } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(`${baseApiUrl}${routePath}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json();
  return { status: response.status, body: json };
}

async function loginAs(email) {
  const res = await apiRequest('/auth/login', {
    method: 'POST',
    body: { email, password: DEMO_PASSCODE },
  });
  assert.equal(res.status, 200);
  return {
    token: res.body.data.token,
    user: res.body.data.user,
  };
}

async function seedInvestigationFixture(investigationId = 'INVG-P4-001', batchId = 'HNY-2026-104') {
  const batch = await Batch.findOne({ batchId });
  assert.ok(batch);
  const incident = await Incident.findOne({ batchId });

  return Investigation.create({
    investigationId,
    incidentId: incident?.incidentId || null,
    incidentRef: incident?._id || null,
    batchId,
    batchRef: batch._id,
    userRequest: 'Phase 4 audit traceability test investigation',
    agentStatus: 'COMPLETED',
    model: 'deterministic-offline-fixture',
    selectedTools: ['getBatchDetails'],
    toolCalls: [],
    findings: ['Missing quality certificate DOC-1003 requires review.'],
    finalReport: {
      incidentId: incident?.incidentId || null,
      batchId,
      investigationStatus: 'COMPLETED',
      identifiedProduct: { productId: 'PRD-HNY-500', productName: 'Organic Honey 500g' },
      batchInformation: { batchId, currentStatus: batch.currentStatus },
      lifecycleSummary: 'Offline fixture report.',
      affectedOrganizations: [],
      verifiedDocuments: [],
      missingDocuments: [],
      discrepancies: [],
      riskAssessment: { overallRiskLevel: 'HIGH', contaminationConfirmed: false, summary: 'High' },
      findings: [],
      recommendations: [],
      evidenceReferences: [batchId, 'DOC-1003'],
      executedToolCalls: [],
      limitations: [],
    },
    iterationCount: 1,
    maxIterations: 8,
    startedAt: new Date(),
    completedAt: new Date(),
    stoppingReason: 'REPORT_SYNTHESIZED_DETERMINISTICALLY',
    isSynthetic: true,
  });
}

describe('RecallPilot AI Phase 4: Audit Logs API & Immutability (Offline)', () => {
  let analystSession;
  let approverSession;
  let viewerSession;
  let capturedAuditIds = [];

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = TEST_MONGO_URI;
    process.env.OPENAI_API_KEY = '';

    await startTempMongod();
    await seedDatabase({ silent: true });
    await seedInvestigationFixture('INVG-P4-001', 'HNY-2026-104');

    const app = createApp({ clientUrl: 'http://localhost:5173' });
    httpServer = http.createServer(app);
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const addr = httpServer.address();
    baseApiUrl = `http://127.0.0.1:${addr.port}/api`;

    analystSession = await loginAs('arjun.mehta@recallpilot.demo');
    approverSession = await loginAs('priya.nair@recallpilot.demo');
    viewerSession = await loginAs('meera.rao@recallpilot.demo');

    // 1. Trigger UNAUTHORIZED_APPROVAL_ATTEMPT (SECURITY / DENIED)
    const deniedRes = await apiRequest('/approvals', {
      method: 'POST',
      token: viewerSession.token,
      body: {
        investigationId: 'INVG-P4-001',
        recommendationTitle: 'Unauthorized submission attempt for audit check',
        actionType: 'PLACE_BATCH_HOLD',
      },
    });
    assert.equal(deniedRes.status, 403);

    // 2. Submit #1 -> Approve -> Execute (APPROVAL_REQUESTED, APPROVAL_APPROVED, APPROVAL_EXECUTED)
    const req1 = await apiRequest('/approvals', {
      method: 'POST',
      token: analystSession.token,
      body: {
        investigationId: 'INVG-P4-001',
        recommendationTitle: 'Hold synthetic batch HNY-2026-104 for quality verification',
        actionType: 'PLACE_BATCH_HOLD',
        riskLevel: 'HIGH',
      },
    });
    assert.equal(req1.status, 201);
    const id1 = req1.body.data.approvalId;

    const app1 = await apiRequest(`/approvals/${id1}/approve`, {
      method: 'POST',
      token: approverSession.token,
      body: { notes: 'Approved for Phase 4 audit trace.' },
    });
    assert.equal(app1.status, 200);

    const exec1 = await apiRequest(`/approvals/${id1}/execute`, {
      method: 'POST',
      token: approverSession.token,
      body: { confirmed: true },
    });
    assert.equal(exec1.status, 200);

    // 3. Submit #2 -> Reject (APPROVAL_REQUESTED, APPROVAL_REJECTED)
    const req2 = await apiRequest('/approvals', {
      method: 'POST',
      token: analystSession.token,
      body: {
        investigationId: 'INVG-P4-001',
        recommendationTitle: 'Quarantine batch HNY-2026-104 before lab results',
        actionType: 'QUARANTINE_BATCH',
        riskLevel: 'MEDIUM',
      },
    });
    assert.equal(req2.status, 201);
    const id2 = req2.body.data.approvalId;

    const rej2 = await apiRequest(`/approvals/${id2}/reject`, {
      method: 'POST',
      token: approverSession.token,
      body: { reason: 'Insufficient evidence for full quarantine.' },
    });
    assert.equal(rej2.status, 200);

    // 4. Submit #3 -> Approve -> Simulated Execution Failure (APPROVAL_EXECUTION_FAILED)
    const req3 = await apiRequest('/approvals', {
      method: 'POST',
      token: analystSession.token,
      body: {
        investigationId: 'INVG-P4-001',
        recommendationTitle: 'Create shipment reconciliation task',
        actionType: 'CREATE_SHIPMENT_RECONCILIATION_TASK',
        riskLevel: 'LOW',
      },
    });
    assert.equal(req3.status, 201);
    const id3 = req3.body.data.approvalId;

    const app3 = await apiRequest(`/approvals/${id3}/approve`, {
      method: 'POST',
      token: approverSession.token,
      body: {},
    });
    assert.equal(app3.status, 200);

    await assert.rejects(async () =>
      executeApprovedRequest({
        approvalId: id3,
        actor: approverSession.user,
        executor: async () => {
          throw new Error('Simulated Phase 4 execution error');
        },
      })
    );
  });

  after(async () => {
    await ApprovalRequest.deleteMany({});
    if (httpServer) {
      httpServer.closeAllConnections?.();
      await new Promise((resolve) => httpServer.close(resolve));
    }
    await stopTempMongod();
  });

  it('denies unauthenticated, forged-token, and unauthorized-role access cleanly', async () => {
    const noTokenList = await apiRequest('/audit-logs');
    assert.equal(noTokenList.status, 401);
    assert.equal(noTokenList.body.error.code, 'UNAUTHENTICATED');

    const badTokenDetail = await apiRequest('/audit-logs/AUD-2026-00000000', {
      token: 'forged.invalid.token',
    });
    assert.equal(badTokenDetail.status, 401);
    assert.equal(badTokenDetail.body.error.code, 'INVALID_SESSION');

    // Verify RBAC role enforcement denies roles outside allowlist with 403
    let forwardedError = null;
    const guard = requireRole(['QA_APPROVER']);
    await guard({ user: viewerSession.user }, {}, (err) => {
      forwardedError = err;
    });
    assert.equal(forwardedError.statusCode, 403);
    assert.equal(forwardedError.code, 'FORBIDDEN_ROLE');
  });

  it('lists all lifecycle audit events for authenticated operators without exposing secrets', async () => {
    const res = await apiRequest('/audit-logs?limit=50', {
      token: viewerSession.token,
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);

    // Expect: 1 denied + (3 requested + 2 approved + 1 rejected + 1 executed + 1 failed) = 9 events
    assert.equal(res.body.total, 9);
    assert.deepEqual(res.body.summary, {
      totalEvents: 9,
      approvalEvents: 6,
      executionEvents: 2,
      securityEvents: 1,
    });

    const eventTypes = new Set(res.body.data.map((item) => item.eventType));
    assert.ok(eventTypes.has('UNAUTHORIZED_APPROVAL_ATTEMPT'));
    assert.ok(eventTypes.has('APPROVAL_REQUESTED'));
    assert.ok(eventTypes.has('APPROVAL_APPROVED'));
    assert.ok(eventTypes.has('APPROVAL_REJECTED'));
    assert.ok(eventTypes.has('APPROVAL_EXECUTED'));
    assert.ok(eventTypes.has('APPROVAL_EXECUTION_FAILED'));

    capturedAuditIds = res.body.data.map((item) => item.auditId);
    assert.equal(capturedAuditIds.length, 9);

    for (const entry of res.body.data) {
      assert.ok(entry.auditId.startsWith('AUD-'));
      assert.ok(entry.actor.actorId);
      assert.ok(entry.actor.actorName);
      assert.ok(entry.actor.actorRole);
      assert.equal('passwordHash' in entry.actor, false);
      assert.ok(!Number.isNaN(Date.parse(entry.timestamp)));
    }
  });

  it('supports server-side filtering by category, eventType, outcome, actor, investigationId, batchId, and date range', async () => {
    const execFailed = await apiRequest(
      '/audit-logs?category=ACTION_EXECUTION&eventType=APPROVAL_EXECUTION_FAILED&outcome=FAILED',
      { token: approverSession.token }
    );
    assert.equal(execFailed.status, 200);
    assert.equal(execFailed.body.total, 1);
    assert.equal(execFailed.body.data[0].eventType, 'APPROVAL_EXECUTION_FAILED');
    assert.equal(execFailed.body.data[0].actor.actorId, approverSession.user.actorId);

    const byActorAnalyst = await apiRequest(
      '/audit-logs?actor=Arjun&batchId=HNY-2026-104&investigationId=INVG-P4-001',
      { token: analystSession.token }
    );
    assert.equal(byActorAnalyst.status, 200);
    assert.equal(byActorAnalyst.body.total, 3);
    assert.ok(byActorAnalyst.body.data.every((item) => item.actor.actorRole === 'QA_ANALYST'));

    const today = new Date().toISOString().slice(0, 10);
    const byDateRange = await apiRequest(`/audit-logs?startDate=${today}&endDate=${today}`, {
      token: approverSession.token,
    });
    assert.equal(byDateRange.status, 200);
    assert.equal(byDateRange.body.total, 9);

    const badDateRange = await apiRequest(
      '/audit-logs?startDate=2026-12-31&endDate=2026-01-01',
      { token: approverSession.token }
    );
    assert.equal(badDateRange.status, 400);
    assert.equal(badDateRange.body.error.code, 'INVALID_DATE_RANGE');

    const badEnumQuery = await apiRequest('/audit-logs?outcome=NOT_A_VALID_OUTCOME', {
      token: approverSession.token,
    });
    assert.equal(badEnumQuery.status, 400);
    assert.equal(badEnumQuery.body.error.code, 'VALIDATION_ERROR');
  });

  it('supports pagination and sorting across audit timeline pages', async () => {
    const page1 = await apiRequest('/audit-logs?page=1&limit=4&sortOrder=asc', {
      token: approverSession.token,
    });
    assert.equal(page1.status, 200);
    assert.equal(page1.body.count, 4);
    assert.equal(page1.body.total, 9);
    assert.equal(page1.body.totalPages, 3);
    assert.equal(page1.body.data[0].eventType, 'UNAUTHORIZED_APPROVAL_ATTEMPT');

    const page3 = await apiRequest('/audit-logs?page=3&limit=4&sortOrder=asc', {
      token: approverSession.token,
    });
    assert.equal(page3.status, 200);
    assert.equal(page3.body.count, 1);
    assert.equal(page3.body.data[0].eventType, 'APPROVAL_EXECUTION_FAILED');
  });

  it('retrieves single audit event detail and returns 404 for missing audit IDs', async () => {
    const targetAuditId = capturedAuditIds[0];
    const detail = await apiRequest(`/audit-logs/${targetAuditId}`, {
      token: analystSession.token,
    });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.auditId, targetAuditId);
    assert.ok(detail.body.data.summary);

    const missing = await apiRequest('/audit-logs/AUD-2026-DOESNOTEXIST', {
      token: analystSession.token,
    });
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, 'AUDIT_LOG_NOT_FOUND');
  });

  it('prevents audit log creation, updates, and deletion via both API and application layer', async () => {
    const targetAuditId = capturedAuditIds[0];

    const postAttempt = await apiRequest('/audit-logs', {
      method: 'POST',
      token: approverSession.token,
      body: { summary: 'Forged audit log' },
    });
    assert.equal(postAttempt.status, 405);
    assert.equal(postAttempt.body.error.code, 'AUDIT_LOGS_READ_ONLY');

    const patchAttempt = await apiRequest(`/audit-logs/${targetAuditId}`, {
      method: 'PATCH',
      token: approverSession.token,
      body: { outcome: 'SUCCESS' },
    });
    assert.equal(patchAttempt.status, 405);
    assert.equal(patchAttempt.body.error.code, 'AUDIT_LOGS_READ_ONLY');

    const deleteAttempt = await apiRequest(`/audit-logs/${targetAuditId}`, {
      method: 'DELETE',
      token: approverSession.token,
    });
    assert.equal(deleteAttempt.status, 405);
    assert.equal(deleteAttempt.body.error.code, 'AUDIT_LOGS_READ_ONLY');

    // Verify application-level Mongoose immutability hooks block mutations/deletions
    await assert.rejects(
      async () => AuditLog.updateOne({ auditId: targetAuditId }, { $set: { summary: 'Tampered' } }),
      (err) => err.code === 'AUDIT_LOG_IMMUTABLE'
    );

    await assert.rejects(
      async () => AuditLog.findOneAndUpdate({ auditId: targetAuditId }, { $set: { outcome: 'FAILED' } }),
      (err) => err.code === 'AUDIT_LOG_IMMUTABLE'
    );

    await assert.rejects(
      async () => AuditLog.deleteOne({ auditId: targetAuditId }),
      (err) => err.code === 'AUDIT_LOG_IMMUTABLE'
    );

    await assert.rejects(
      async () => AuditLog.deleteMany({}),
      (err) => err.code === 'AUDIT_LOG_IMMUTABLE'
    );

    const existingDoc = await AuditLog.findOne({ auditId: targetAuditId });
    existingDoc.summary = 'Mutated in memory';
    await assert.rejects(
      async () => existingDoc.save(),
      (err) => err.code === 'AUDIT_LOG_IMMUTABLE'
    );
  });
});
