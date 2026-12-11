import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGovernanceWorkbook,
  dispatchGovernanceSheetWebhook,
  scheduleGovernanceSheetSync,
} from '../src/services/sheetSyncService.js';

function makeMockQuery(records) {
  return {
    sort() {
      return this;
    },
    async lean() {
      return records;
    },
  };
}

function makeMockModels(seed = {}) {
  return {
    Product: { find: () => makeMockQuery(seed.products || []) },
    Batch: { find: () => makeMockQuery(seed.batches || []) },
    Incident: { find: () => makeMockQuery(seed.incidents || []) },
    Investigation: { find: () => makeMockQuery(seed.investigations || []) },
    ApprovalRequest: { find: () => makeMockQuery(seed.approvals || []) },
    AuditLog: { find: () => makeMockQuery(seed.auditLogs || []) },
    Document: { find: () => makeMockQuery(seed.documents || []) },
    SupplyChainEvent: { find: () => makeMockQuery(seed.events || []) },
  };
}

test('buildGovernanceWorkbook builds all 9 tabs, counts, joined product names, and valid formula ranges', async () => {
  const models = makeMockModels({
    products: [
      {
        productId: 'PRD-1001',
        productName: 'Organic Honey 500g',
        category: 'Sweeteners',
        manufacturerId: 'MFG-01',
        manufacturerName: 'Swarna Foods',
        gtin: '08901234500104',
        description: 'Synthetic demo honey',
        isSynthetic: true,
        updatedAt: '2026-12-10T10:00:00.000Z',
      },
    ],
    batches: [
      {
        batchId: 'HNY-2026-104',
        productId: 'PRD-1001',
        manufacturingDate: '2026-09-01T00:00:00.000Z',
        expiryDate: '2028-09-01T00:00:00.000Z',
        productionQuantity: 2400,
        currentStatus: 'HOLD',
        unit: 'jars',
        isSynthetic: true,
        updatedAt: '2026-12-11T09:00:00.000Z',
      },
    ],
    incidents: [
      {
        incidentId: 'INC-2026-001',
        batchId: 'HNY-2026-104',
        incidentType: 'Potential contamination',
        severity: 'CRITICAL',
        status: 'PENDING_APPROVAL',
        reportedBy: 'QA Lab',
        description: 'Demo incident',
        createdAt: '2026-12-09T00:00:00.000Z',
      },
    ],
    investigations: [
      {
        investigationId: 'INVG-2026-001',
        incidentId: 'INC-2026-001',
        batchId: 'HNY-2026-104',
        executionMode: 'deterministic',
        agentStatus: 'COMPLETED',
        humanDecisionStatus: 'PENDING_APPROVAL',
        latestApprovalId: 'APR-2026-021',
        finalReport: {
          riskAssessment: { overallRiskLevel: 'CRITICAL' },
          findings: [{ title: 'Finding 1' }],
          recommendations: [{ title: 'Rec 1' }],
          discrepancies: [{ title: 'Disc 1' }],
        },
        model: 'deterministic-offline-collector',
        iterationCount: 0,
        stoppingReason: 'COMPLETED_OFFLINE',
        completedAt: '2026-12-11T08:00:00.000Z',
      },
    ],
    approvals: [
      {
        approvalId: 'APR-2026-021',
        investigationId: 'INVG-2026-001',
        incidentId: 'INC-2026-001',
        batchId: 'HNY-2026-104',
        actionType: 'QUARANTINE_BATCH',
        riskLevel: 'IMMEDIATE',
        recommendationTitle: 'Place batch on synthetic hold',
        status: 'PENDING',
        requestedBy: { actorName: 'Arjun Mehta', actorRole: 'QA_ANALYST' },
        requestedAt: '2026-12-11T08:30:00.000Z',
      },
    ],
    auditLogs: [
      {
        auditId: 'AUD-2026-001',
        timestamp: '2026-12-11T08:31:00.000Z',
        category: 'APPROVAL',
        eventType: 'APPROVAL_REQUESTED',
        outcome: 'SUCCESS',
        actor: { actorName: 'Arjun Mehta', actorRole: 'QA_ANALYST' },
        targetType: 'ApprovalRequest',
        targetId: 'APR-2026-021',
        investigationId: 'INVG-2026-001',
        incidentId: 'INC-2026-001',
        batchId: 'HNY-2026-104',
        summary: 'Approval created',
      },
    ],
    documents: [
      {
        documentId: 'DOC-2026-002',
        batchId: 'HNY-2026-104',
        documentType: 'LAB_REPORT',
        fileName: 'MISSING.pdf',
        verificationStatus: 'MISSING',
        filePath: '/docs/missing.pdf',
        extractedData: { note: 'Synthetic missing doc' },
        updatedAt: '2026-12-10T00:00:00.000Z',
      },
    ],
    events: [
      {
        eventId: 'EVT-2026-001',
        batchId: 'HNY-2026-104',
        eventType: 'MANUFACTURED',
        timestamp: '2026-09-01T10:00:00.000Z',
        organizationName: 'Swarna Foods',
        location: 'Mysuru',
        quantity: 2400,
        referenceId: 'MFG-REF-1',
        notes: 'Demo lot produced',
      },
    ],
  });

  const wb = await buildGovernanceWorkbook({
    models,
    syncedAt: '2026-12-11T12:00:00.000Z',
    includeClearOps: true,
    clearRowLimit: 250,
  });

  assert.deepEqual(
    wb.tabs.map((t) => t.name),
    [
      'Overview',
      'Products',
      'Batches',
      'Incidents',
      'Investigations',
      'Approvals',
      'Audit_Logs',
      'Documents',
      'SupplyChain_Events',
    ]
  );

  assert.equal(wb.counts.products, 1);
  assert.equal(wb.counts.batches, 1);
  assert.equal(wb.counts.approvals, 1);

  const batchesTab = wb.tabs.find((t) => t.name === 'Batches');
  assert.equal(batchesTab.rows[0][6], 'Current Status');
  assert.equal(batchesTab.rows[1][2], 'Organic Honey 500g');
  assert.equal(batchesTab.rows[1][6], 'HOLD');

  const incidentsTab = wb.tabs.find((t) => t.name === 'Incidents');
  assert.equal(incidentsTab.rows[0][4], 'Status');

  const investigationsTab = wb.tabs.find((t) => t.name === 'Investigations');
  assert.equal(investigationsTab.rows[0][4], 'Agent Status');

  const approvalsTab = wb.tabs.find((t) => t.name === 'Approvals');
  assert.equal(approvalsTab.rows[0][7], 'Status');
  assert.equal(approvalsTab.rows[1][8], 'Arjun Mehta (QA_ANALYST)');

  const documentsTab = wb.tabs.find((t) => t.name === 'Documents');
  assert.equal(documentsTab.rows[0][4], 'Verification Status');

  const overviewTab = wb.tabs.find((t) => t.name === 'Overview');
  assert.ok(overviewTab.rows.some((r) => r[2] === '=COUNTA(Products!A2:A)'));
  assert.ok(overviewTab.rows.some((r) => String(r[2]).includes('Approvals!H2:H')));

  assert.equal(wb.batchOps.length, 18); // 9 clears + 9 writes
  assert.equal(wb.batchOps[0].op, 'clear');
  assert.equal(wb.batchOps[1].op, 'write');
  assert.equal(wb.batchOps[1].value_input, 'USER_ENTERED');
  assert.equal(wb.batchOps[3].value_input, 'RAW');
});

test('buildGovernanceWorkbook handles empty collections cleanly', async () => {
  const wb = await buildGovernanceWorkbook({ models: makeMockModels() });
  assert.equal(wb.tabs.length, 9);
  for (const tab of wb.tabs.slice(1)) {
    assert.equal(tab.rows.length, 1); // Header row only
  }
});

test('dispatchGovernanceSheetWebhook skips without DB or network calls when URL is unset', async () => {
  let dbTouched = false;
  let fetchCalled = false;
  const models = {
    Product: {
      find: () => {
        dbTouched = true;
        return makeMockQuery([]);
      },
    },
  };

  const result = await dispatchGovernanceSheetWebhook({
    models,
    envOverride: { GOOGLE_SHEETS_WEBHOOK_URL: '' },
    fetchImpl: async () => {
      fetchCalled = true;
      return { ok: true, status: 200 };
    },
  });

  assert.equal(result.skipped, true);
  assert.equal(result.synced, false);
  assert.equal(dbTouched, false);
  assert.equal(fetchCalled, false);
});

test('dispatchGovernanceSheetWebhook posts snapshot cleanly and handles HTTP failure safely', async () => {
  let capturedUrl = null;
  let capturedHeaders = null;
  let capturedBody = null;

  const okRes = await dispatchGovernanceSheetWebhook({
    reason: 'APPROVAL_APPROVED',
    entityType: 'ApprovalRequest',
    entityId: 'APR-2026-021',
    models: makeMockModels(),
    envOverride: {
      GOOGLE_SHEETS_ID: 'SHEET_123',
      GOOGLE_SHEETS_WEBHOOK_URL: 'https://script.google.com/macros/s/demo/exec',
      GOOGLE_SHEETS_WEBHOOK_SECRET: 'demo-secret-token',
    },
    fetchImpl: async (url, init) => {
      capturedUrl = url;
      capturedHeaders = init.headers;
      capturedBody = JSON.parse(init.body);
      return { ok: true, status: 200 };
    },
  });

  assert.equal(okRes.synced, true);
  assert.equal(okRes.skipped, false);
  assert.equal(capturedUrl, 'https://script.google.com/macros/s/demo/exec');
  assert.equal(capturedHeaders['x-recallpilot-webhook-secret'], 'demo-secret-token');
  assert.equal(capturedBody.spreadsheetId, 'SHEET_123');
  assert.equal(capturedBody.reason, 'APPROVAL_APPROVED');
  assert.equal(capturedBody.tabs.length, 9);

  const errRes = await dispatchGovernanceSheetWebhook({
    models: makeMockModels(),
    envOverride: {
      GOOGLE_SHEETS_WEBHOOK_URL: 'https://script.google.com/macros/s/demo/exec',
    },
    fetchImpl: async () => ({ ok: false, status: 503 }),
  });

  assert.equal(errRes.synced, false);
  assert.equal(errRes.skipped, false);
  assert.equal(errRes.status, 503);
});

test('scheduleGovernanceSheetSync skips synchronously when webhook URL is unset', () => {
  const scheduled = scheduleGovernanceSheetSync({
    reason: 'TEST_NOOP',
    entityType: 'Batch',
    entityId: 'HNY-2026-104',
  });
  assert.equal(scheduled.skipped, true);
  assert.equal(scheduled.scheduled, false);
});
