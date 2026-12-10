import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import {
  ApprovalRequest,
  AuditLog,
  Batch,
  Document,
  Incident,
  Investigation,
  SupplyChainEvent,
} from '../src/models/index.js';
import { seedDatabase } from '../src/seed/seed.js';
import { createApprovalRequest, executeApprovedRequest } from '../src/services/approvalService.js';

const TEMP_DB_DIR = path.join(os.tmpdir(), `recallpilot-phase3-${process.pid}`);
const MONGOD_EXE = 'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe';
const TEST_PORT = 27119;
const TEST_MONGO_URI =
  process.env.TEST_PHASE3_MONGODB_URI ||
  `mongodb://127.0.0.1:${TEST_PORT}/recallpilot_phase3_test`;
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

  const maxWaitMs = 20000;
  const startedAt = Date.now();
  while (Date.now() - startedAt < maxWaitMs) {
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
    // Ignore disconnect errors during cleanup.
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
  assert.equal(res.status, 200, `Login failed for ${email}`);
  return {
    token: res.body.data.token,
    user: res.body.data.user,
  };
}

async function seedFixtureInvestigation(investigationId = 'INVG-P3-001', batchId = 'HNY-2026-104') {
  const batch = await Batch.findOne({ batchId });
  assert.ok(batch, `Fixture batch ${batchId} must exist in seed`);
  const incident = await Incident.findOne({ batchId });

  const originalReport = {
    incidentId: incident?.incidentId || null,
    batchId,
    investigationStatus: 'COMPLETED',
    identifiedProduct: {
      productId: 'PRD-HNY-500',
      productName: 'Organic Honey 500g',
      manufacturerId: 'MFG-SWARNA',
      gtin: '08901234560012',
    },
    batchInformation: {
      batchId,
      currentStatus: batch.currentStatus,
      manufacturingDate: batch.manufacturingDate?.toISOString() || null,
      expiryDate: batch.expiryDate?.toISOString() || null,
      productionQuantity: batch.productionQuantity,
    },
    lifecycleSummary: 'Synthetic investigation summary for Phase 3 approval testing.',
    affectedOrganizations: [{ organizationName: 'Swarna Foods', role: 'Manufacturer', location: 'Mysuru' }],
    verifiedDocuments: [],
    missingDocuments: [{ documentId: 'DOC-1003', reason: 'Certificate status is MISSING' }],
    discrepancies: [],
    riskAssessment: {
      overallRiskLevel: 'HIGH',
      confirmedDiscrepancyCount: 1,
      unverifiedRiskCount: 1,
      contaminationConfirmed: false,
      summary: 'Documentation gap requires human QA review prior to corrective action.',
    },
    findings: [
      {
        findingId: 'FND-1',
        category: 'DOCUMENTATION_GAP',
        confidence: 'CONFIRMED',
        statement: 'Missing quality certificate DOC-1003 requires manual QA verification.',
        evidenceRefs: ['HNY-2026-104', 'DOC-1003'],
      },
    ],
    recommendations: [
      {
        priority: 'IMMEDIATE',
        action: 'Place batch HNY-2026-104 on temporary synthetic hold',
        rationale: 'Prevent further distribution pending quality review.',
        requiresHumanApproval: true,
      },
      {
        priority: 'HIGH',
        action: 'Quarantine batch HNY-2026-104 pending lab clearance',
        rationale: 'Isolate inventory inside synthetic tracking ledger.',
        requiresHumanApproval: true,
      },
      {
        priority: 'HIGH',
        action: 'Create quality verification task for missing certificate DOC-1003',
        rationale: 'Require human upload of quality test record.',
        requiresHumanApproval: true,
      },
      {
        priority: 'MEDIUM',
        action: 'Reconcile shipment quantities for EVT-1005',
        rationale: 'Verify distributor dispatch totals against manufacturing output.',
        requiresHumanApproval: true,
      },
    ],
    evidenceReferences: ['HNY-2026-104', 'INC-2026-001', 'DOC-1003', 'EVT-1005'],
    executedToolCalls: [],
    limitations: ['Zero live OpenRouter calls in synthetic Phase 3 test fixture.'],
  };

  return Investigation.create({
    investigationId,
    incidentId: incident?.incidentId || null,
    incidentRef: incident?._id || null,
    batchId,
    batchRef: batch._id,
    userRequest: 'Phase 3 offline investigation fixture',
    agentStatus: 'COMPLETED',
    model: 'deterministic-offline-fixture',
    selectedTools: ['getBatchDetails', 'verifyDocument'],
    toolCalls: [],
    findings: ['Missing quality certificate DOC-1003 requires manual QA verification.'],
    finalReport: originalReport,
    iterationCount: 2,
    maxIterations: 8,
    startedAt: new Date(),
    completedAt: new Date(),
    stoppingReason: 'REPORT_SYNTHESIZED_DETERMINISTICALLY',
    isSynthetic: true,
  });
}

describe('RecallPilot AI Phase 3: Human Approval Center & Controlled Execution (Offline)', () => {
  let analystSession;
  let approverSession;
  let viewerSession;
  let createdApprovalIds = [];

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = TEST_MONGO_URI;
    process.env.OPENAI_API_KEY = '';

    await startTempMongod();
    await seedDatabase({ silent: true });
    await seedFixtureInvestigation('INVG-P3-001', 'HNY-2026-104');

    const app = createApp({ clientUrl: 'http://localhost:5173' });
    httpServer = http.createServer(app);
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const address = httpServer.address();
    baseApiUrl = `http://127.0.0.1:${address.port}/api`;

    analystSession = await loginAs('arjun.mehta@recallpilot.demo');
    approverSession = await loginAs('priya.nair@recallpilot.demo');
    viewerSession = await loginAs('meera.rao@recallpilot.demo');
  });

  after(async () => {
    await ApprovalRequest.deleteMany({});
    if (httpServer) {
      httpServer.closeAllConnections?.();
      await new Promise((resolve) => httpServer.close(resolve));
    }
    await stopTempMongod();
  });

  it('rejects unauthenticated access to approval endpoints with 401', async () => {
    const listRes = await apiRequest('/approvals');
    assert.equal(listRes.status, 401);
    assert.equal(listRes.body.error.code, 'UNAUTHENTICATED');

    const pendingRes = await apiRequest('/approvals/pending');
    assert.equal(pendingRes.status, 401);

    const createRes = await apiRequest('/approvals', {
      method: 'POST',
      body: {
        investigationId: 'INVG-P3-001',
        recommendationTitle: 'Unauthenticated attempt',
        actionType: 'PLACE_BATCH_HOLD',
      },
    });
    assert.equal(createRes.status, 401);
  });

  it('rejects invalid action types not in synthetic allowlist', async () => {
    const invalidHttp = await apiRequest('/approvals', {
      method: 'POST',
      token: analystSession.token,
      body: {
        investigationId: 'INVG-P3-001',
        recommendationTitle: 'Send mass recall email to external retailers',
        actionType: 'EMAIL_EXTERNAL_RETAILERS',
      },
    });
    assert.equal(invalidHttp.status, 400);

    await assert.rejects(
      async () =>
        createApprovalRequest({
          payload: {
            investigationId: 'INVG-P3-001',
            recommendationTitle: 'Direct service call unsafe action',
            actionType: 'EXECUTE_FULL_REAL_RECALL',
          },
          actor: analystSession.user,
        }),
      (err) => err.code === 'INVALID_ACTION_TYPE' && err.statusCode === 400
    );
  });

  it('prevents VIEWER role from submitting approval requests and logs security denial', async () => {
    const viewerRes = await apiRequest('/approvals', {
      method: 'POST',
      token: viewerSession.token,
      body: {
        investigationId: 'INVG-P3-001',
        recommendationTitle: 'Viewer attempted submission',
        actionType: 'PLACE_BATCH_HOLD',
      },
    });
    assert.equal(viewerRes.status, 403);
    assert.equal(viewerRes.body.error.code, 'FORBIDDEN_ROLE');

    const denialLog = await AuditLog.findOne({
      eventType: 'UNAUTHORIZED_APPROVAL_ATTEMPT',
      'actor.actorId': viewerSession.user.actorId,
    }).lean();
    assert.ok(denialLog);
    assert.equal(denialLog.outcome, 'DENIED');
  });

  it('creates PENDING approval request preserving evidence references without mutating original report', async () => {
    const beforeInv = await Investigation.findOne({ investigationId: 'INVG-P3-001' }).lean();

    const createRes = await apiRequest('/approvals', {
      method: 'POST',
      token: analystSession.token,
      body: {
        investigationId: 'INVG-P3-001',
        recommendationIndex: 0,
        recommendationTitle: 'Place batch HNY-2026-104 on temporary synthetic hold',
        recommendationDescription: 'Prevent further distribution pending quality review.',
        actionType: 'PLACE_BATCH_HOLD',
        riskLevel: 'IMMEDIATE',
        evidenceReferences: ['HNY-2026-104', 'DOC-1003'],
        // Attempted actor spoofing must be ignored:
        requestedBy: { actorId: 'SPOOFED-ADMIN' },
        actorId: 'SPOOFED-ADMIN',
      },
    });

    assert.equal(createRes.status, 201);
    const created = createRes.body.data;
    createdApprovalIds.push(created.approvalId);

    assert.match(created.approvalId, /^APR-\d{4}-\d{3,}$/);
    assert.equal(created.status, 'PENDING');
    assert.equal(created.requestedBy.actorId, analystSession.user.actorId);
    assert.equal(created.requestedBy.actorRole, 'QA_ANALYST');
    assert.ok(created.evidenceReferences.includes('HNY-2026-104'));
    assert.ok(created.evidenceReferences.includes('DOC-1003'));
    assert.ok(created.evidenceReferences.includes('EVT-1005'));

    // Original investigation report remains unchanged
    const afterInv = await Investigation.findOne({ investigationId: 'INVG-P3-001' }).lean();
    assert.deepEqual(afterInv.finalReport, beforeInv.finalReport);

    // Prevent duplicate approval requests for the same recommendation
    const dupRes = await apiRequest('/approvals', {
      method: 'POST',
      token: analystSession.token,
      body: {
        investigationId: 'INVG-P3-001',
        recommendationTitle: 'Place batch HNY-2026-104 on temporary synthetic hold',
        recommendationDescription: 'Prevent further distribution pending quality review.',
        actionType: 'PLACE_BATCH_HOLD',
      },
    });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.error.code, 'DUPLICATE_APPROVAL_REQUEST');
  });

  it('lists pending and filtered approvals and blocks execution before approval', async () => {
    const firstId = createdApprovalIds[0];

    const pendingRes = await apiRequest('/approvals/pending?batchId=HNY-2026-104', {
      token: viewerSession.token,
    });
    assert.equal(pendingRes.status, 200);
    assert.ok(pendingRes.body.data.some((item) => item.approvalId === firstId));

    const allFilteredRes = await apiRequest('/approvals?status=PENDING&actionType=PLACE_BATCH_HOLD', {
      token: viewerSession.token,
    });
    assert.equal(allFilteredRes.status, 200);
    assert.ok(allFilteredRes.body.data.some((item) => item.approvalId === firstId));

    // Attempt to execute PENDING approval must fail
    const execPendingRes = await apiRequest(`/approvals/${firstId}/execute`, {
      method: 'POST',
      token: approverSession.token,
      body: { confirmed: true },
    });
    assert.equal(execPendingRes.status, 409);
    assert.equal(execPendingRes.body.error.code, 'EXECUTION_NOT_PERMITTED');
  });

  it('forbids QA_ANALYST from approving, rejecting, or executing approvals', async () => {
    const firstId = createdApprovalIds[0];

    const approveAsAnalyst = await apiRequest(`/approvals/${firstId}/approve`, {
      method: 'POST',
      token: analystSession.token,
      body: { notes: 'Should not succeed' },
    });
    assert.equal(approveAsAnalyst.status, 403);
    assert.equal(approveAsAnalyst.body.error.code, 'FORBIDDEN_ROLE');

    const rejectAsAnalyst = await apiRequest(`/approvals/${firstId}/reject`, {
      method: 'POST',
      token: analystSession.token,
      body: { reason: 'Should not succeed' },
    });
    assert.equal(rejectAsAnalyst.status, 403);
  });

  it('requires a mandatory rejection reason and enforces REJECTED terminal transitions', async () => {
    const createForReject = await apiRequest('/approvals', {
      method: 'POST',
      token: analystSession.token,
      body: {
        investigationId: 'INVG-P3-001',
        recommendationIndex: 2,
        recommendationTitle: 'Create quality verification task for missing certificate DOC-1003',
        recommendationDescription: 'Require human upload of quality test record.',
        actionType: 'CREATE_QUALITY_VERIFICATION_TASK',
        riskLevel: 'HIGH',
      },
    });
    assert.equal(createForReject.status, 201);
    const rejectTargetId = createForReject.body.data.approvalId;

    const missingReasonRes = await apiRequest(`/approvals/${rejectTargetId}/reject`, {
      method: 'POST',
      token: approverSession.token,
      body: { reason: '' },
    });
    assert.equal(missingReasonRes.status, 400);
    assert.equal(missingReasonRes.body.error.code, 'VALIDATION_ERROR');

    const rejectOk = await apiRequest(`/approvals/${rejectTargetId}/reject`, {
      method: 'POST',
      token: approverSession.token,
      body: { reason: 'Duplicate check already scheduled by QA supervisor.' },
    });
    assert.equal(rejectOk.status, 200);
    assert.equal(rejectOk.body.data.status, 'REJECTED');
    assert.equal(rejectOk.body.data.decisionBy.actorId, approverSession.user.actorId);

    // Cannot approve or execute a REJECTED request
    const approveRejected = await apiRequest(`/approvals/${rejectTargetId}/approve`, {
      method: 'POST',
      token: approverSession.token,
      body: {},
    });
    assert.equal(approveRejected.status, 409);
    assert.equal(approveRejected.body.error.code, 'INVALID_STATUS_TRANSITION');

    const executeRejected = await apiRequest(`/approvals/${rejectTargetId}/execute`, {
      method: 'POST',
      token: approverSession.token,
      body: { confirmed: true },
    });
    assert.equal(executeRejected.status, 409);
    assert.equal(executeRejected.body.error.code, 'EXECUTION_NOT_PERMITTED');
  });

  it('approves PENDING request using session actor and executes synthetic hold once (idempotency)', async () => {
    const holdId = createdApprovalIds[0];

    const approveRes = await apiRequest(`/approvals/${holdId}/approve`, {
      method: 'POST',
      token: approverSession.token,
      body: {
        notes: 'Verified missing COA DOC-1003; hold approved.',
        decisionBy: { actorId: 'SPOOFED-APPROVER' },
      },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.data.status, 'APPROVED');
    assert.equal(approveRes.body.data.decisionBy.actorId, approverSession.user.actorId);
    assert.equal(approveRes.body.data.executedAt, null);

    // Cannot reject an already APPROVED request
    const rejectAfterApprove = await apiRequest(`/approvals/${holdId}/reject`, {
      method: 'POST',
      token: approverSession.token,
      body: { reason: 'Too late to reject once approved' },
    });
    assert.equal(rejectAfterApprove.status, 409);

    // Execute approved synthetic hold action
    const execRes = await apiRequest(`/approvals/${holdId}/execute`, {
      method: 'POST',
      token: approverSession.token,
      body: { confirmed: true },
    });
    assert.equal(execRes.status, 200);
    const executed = execRes.body.data;
    assert.equal(executed.status, 'EXECUTED');
    assert.equal(executed.executedBy.actorId, approverSession.user.actorId);
    assert.equal(executed.executionResult.success, true);
    assert.equal(executed.executionResult.details.newBatchStatus, 'HOLD');

    const updatedBatch = await Batch.findOne({ batchId: 'HNY-2026-104' }).lean();
    assert.equal(updatedBatch.currentStatus, 'HOLD');

    const createdEvent = await SupplyChainEvent.findOne({ referenceId: holdId }).lean();
    assert.ok(createdEvent);
    assert.equal(createdEvent.eventType, 'DISCREPANCY_FLAGGED');

    const updatedIncident = await Incident.findOne({ incidentId: 'INC-2026-001' }).lean();
    assert.equal(updatedIncident.status, 'PENDING_APPROVAL');

    // Duplicate execution must be prevented cleanly
    const dupExecRes = await apiRequest(`/approvals/${holdId}/execute`, {
      method: 'POST',
      token: approverSession.token,
      body: { confirmed: true },
    });
    assert.equal(dupExecRes.status, 409);
    assert.equal(dupExecRes.body.error.code, 'DUPLICATE_EXECUTION');

    // Cannot re-approve EXECUTED request
    const reApproveRes = await apiRequest(`/approvals/${holdId}/approve`, {
      method: 'POST',
      token: approverSession.token,
      body: {},
    });
    assert.equal(reApproveRes.status, 409);
    assert.equal(reApproveRes.body.error.code, 'INVALID_STATUS_TRANSITION');
  });

  it('executes QUARANTINE_BATCH, CREATE_QUALITY_VERIFICATION_TASK, and CREATE_SHIPMENT_RECONCILIATION_TASK cleanly', async () => {
    const actionsToTest = [
      {
        actionType: 'QUARANTINE_BATCH',
        title: 'Quarantine batch HNY-2026-104 pending lab clearance',
        verify: async (executed) => {
          const b = await Batch.findOne({ batchId: 'HNY-2026-104' }).lean();
          assert.equal(b.currentStatus, 'QUARANTINED');
          const evt = await SupplyChainEvent.findOne({
            eventId: executed.executionResult.details.createdEventId,
          }).lean();
          assert.equal(evt.eventType, 'QUARANTINE_PLACED');
        },
      },
      {
        actionType: 'CREATE_QUALITY_VERIFICATION_TASK',
        title: 'Create synthetic QC verification task for HNY-2026-104',
        verify: async (executed) => {
          const doc = await Document.findOne({
            documentId: executed.executionResult.details.createdDocumentId,
          }).lean();
          assert.equal(doc.documentType, 'INSPECTION_REPORT');
          assert.equal(doc.verificationStatus, 'PENDING');
          assert.equal(doc.isSynthetic, true);
        },
      },
      {
        actionType: 'CREATE_SHIPMENT_RECONCILIATION_TASK',
        title: 'Reconcile shipment quantities for EVT-1005',
        verify: async (executed) => {
          const doc = await Document.findOne({
            documentId: executed.executionResult.details.createdDocumentId,
          }).lean();
          assert.equal(doc.documentType, 'SHIPMENT_MANIFEST');
          assert.equal(doc.verificationStatus, 'PENDING');
        },
      },
    ];

    for (const item of actionsToTest) {
      const created = await apiRequest('/approvals', {
        method: 'POST',
        token: analystSession.token,
        body: {
          investigationId: 'INVG-P3-001',
          recommendationTitle: item.title,
          actionType: item.actionType,
          riskLevel: 'HIGH',
        },
      });
      assert.equal(created.status, 201);
      const id = created.body.data.approvalId;

      const approved = await apiRequest(`/approvals/${id}/approve`, {
        method: 'POST',
        token: approverSession.token,
        body: { notes: `Approved ${item.actionType}` },
      });
      assert.equal(approved.status, 200);

      const executed = await apiRequest(`/approvals/${id}/execute`, {
        method: 'POST',
        token: approverSession.token,
        body: { confirmed: true },
      });
      assert.equal(executed.status, 200);
      assert.equal(executed.body.data.status, 'EXECUTED');
      await item.verify(executed.body.data);
    }
  });

  it('transitions approval to EXECUTION_FAILED and records audit log if executor fails', async () => {
    const created = await apiRequest('/approvals', {
      method: 'POST',
      token: analystSession.token,
      body: {
        investigationId: 'INVG-P3-001',
        recommendationTitle: 'Simulate synthetic executor failure recovery',
        actionType: 'PLACE_BATCH_HOLD',
        riskLevel: 'MEDIUM',
      },
    });
    assert.equal(created.status, 201);
    const id = created.body.data.approvalId;

    const approved = await apiRequest(`/approvals/${id}/approve`, {
      method: 'POST',
      token: approverSession.token,
      body: { notes: 'Approved for simulated execution failure test' },
    });
    assert.equal(approved.status, 200);

    await assert.rejects(
      async () =>
        executeApprovedRequest({
          approvalId: id,
          actor: approverSession.user,
          executor: async () => {
            throw new Error('Simulated synthetic executor failure');
          },
        }),
      /Simulated synthetic executor failure/
    );

    const failedRecord = await ApprovalRequest.findOne({ approvalId: id }).lean();
    assert.equal(failedRecord.status, 'EXECUTION_FAILED');
    assert.equal(failedRecord.executionResult.success, false);
    assert.equal(failedRecord.executionLockAt, null);

    const failAudit = await AuditLog.findOne({
      targetId: id,
      eventType: 'APPROVAL_EXECUTION_FAILED',
    }).lean();
    assert.ok(failAudit);
    assert.equal(failAudit.outcome, 'FAILED');
  });
});
