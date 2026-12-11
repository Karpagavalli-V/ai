import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test, { after, before, describe, it } from 'node:test';

import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { seedDatabase } from '../src/seed/seed.js';
import {
  DEFAULT_DEMO_SPREADSHEET_ID,
  buildGovernanceWorkbook,
  dispatchGovernanceSheetWebhook,
  getSheetIntegrationStatus,
  scheduleGovernanceSheetSync,
  workbookTabToCsv,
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

test('buildGovernanceWorkbook builds all 9 tabs, evaluated displayRows, and valid formula ranges', async () => {
  const models = makeMockModels({
    products: [
      {
        productId: 'PRD-1001',
        productName: 'Organic Honey 500g',
        category: 'Sweeteners',
        manufacturerId: 'MFG-01',
        manufacturerName: 'Swarna Foods',
        gtin: '08901234500104',
        description: '=CMD|calc|!A0 synthetic, "quoted" description',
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
  assert.equal(wb.counts.quarantinedOrHoldBatches, 1);
  assert.equal(wb.counts.pendingApprovals, 1);
  assert.equal(wb.counts.missingDocs, 1);

  const overviewTab = wb.tabs.find((t) => t.name === 'Overview');
  assert.ok(overviewTab.rows.some((r) => r[2] === '=COUNTA(Products!A2:A)'));
  assert.ok(overviewTab.displayRows.some((r) => r[1] === 'Total Products' && r[2] === 1));
  assert.ok(overviewTab.displayRows.some((r) => r[1] === 'Pending Human Approvals' && r[2] === 1));

  const productsTab = wb.tabs.find((t) => t.name === 'Products');
  const csv = workbookTabToCsv(productsTab, { preferDisplay: true });
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"\'=CMD|calc|!A0 synthetic, ""quoted"" description"'));

  const overviewCsv = workbookTabToCsv(overviewTab, { preferDisplay: true });
  assert.ok(!overviewCsv.includes('=COUNTA(Products!A2:A)'));
  assert.ok(overviewCsv.includes('Registry,Total Products,1,Products!A2:A'));
});

test('getSheetIntegrationStatus exposes safe non-secret metadata', () => {
  const fallbackMeta = getSheetIntegrationStatus({
    envOverride: {
      GOOGLE_SHEETS_ID: '',
      GOOGLE_SHEETS_WEBHOOK_URL: '',
      GOOGLE_SHEETS_WEBHOOK_SECRET: 'super-secret-value',
    },
  });
  assert.equal(fallbackMeta.spreadsheetId, DEFAULT_DEMO_SPREADSHEET_ID);
  assert.equal(fallbackMeta.usingDefaultDemoSheet, true);
  assert.equal(fallbackMeta.webhookConfigured, false);
  assert.equal(fallbackMeta.syncMode, 'ONE_WAY_MANUAL_OR_CLI');
  assert.equal('GOOGLE_SHEETS_WEBHOOK_SECRET' in fallbackMeta, false);

  const customMeta = getSheetIntegrationStatus({
    envOverride: {
      GOOGLE_SHEETS_ID: 'CUSTOM_SHEET_99',
      GOOGLE_SHEETS_WEBHOOK_URL: 'https://script.google.com/macros/s/demo/exec',
    },
  });
  assert.equal(customMeta.spreadsheetId, 'CUSTOM_SHEET_99');
  assert.equal(customMeta.usingDefaultDemoSheet, false);
  assert.equal(customMeta.webhookConfigured, true);
  assert.equal(customMeta.syncMode, 'REALTIME_WEBHOOK_ACTIVE');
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

describe('Governance Sheets HTTP API RBAC & Export Integration (Offline)', () => {
  const TEMP_DB_DIR = path.join(os.tmpdir(), `recallpilot-sheets-${process.pid}`);
  const MONGOD_EXE = 'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe';
  const TEST_PORT = 27124;
  const TEST_MONGO_URI =
    process.env.TEST_SHEETS_MONGODB_URI ||
    `mongodb://127.0.0.1:${TEST_PORT}/recallpilot_sheets_test`;
  const DEMO_PASSCODE = process.env.DEMO_OPERATOR_PASSCODE || 'RecallPilot-Demo-2026!';

  let mongodProc = null;
  let httpServer = null;
  let baseApiUrl = '';

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = TEST_MONGO_URI;
    process.env.OPENAI_API_KEY = '';

    if (!process.env.TEST_SHEETS_MONGODB_URI && fs.existsSync(MONGOD_EXE)) {
      fs.rmSync(TEMP_DB_DIR, { recursive: true, force: true });
      fs.mkdirSync(TEMP_DB_DIR, { recursive: true });
      mongodProc = spawn(
        MONGOD_EXE,
        ['--dbpath', TEMP_DB_DIR, '--port', String(TEST_PORT), '--bind_ip', '127.0.0.1', '--quiet'],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );
      mongodProc.stdout.on('data', () => {});
      mongodProc.stderr.on('data', () => {});

      for (let i = 0; i < 20; i += 1) {
        try {
          await connectDB(TEST_MONGO_URI);
          break;
        } catch {
          await wait(400);
        }
      }
    } else {
      await connectDB(TEST_MONGO_URI);
    }

    await seedDatabase({ silent: true });

    const app = createApp({ clientUrl: 'http://localhost:5173' });
    httpServer = http.createServer(app);
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    baseApiUrl = `http://127.0.0.1:${httpServer.address().port}/api`;
  });

  after(async () => {
    if (httpServer) {
      httpServer.closeAllConnections?.();
      await new Promise((resolve) => httpServer.close(resolve));
    }
    await disconnectDB();
    if (mongodProc?.pid) {
      const res = spawnSync('taskkill', ['/PID', String(mongodProc.pid), '/T', '/F'], {
        stdio: 'ignore',
      });
      if (res.status !== 0) {
        try {
          mongodProc.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
      await wait(400);
      try {
        fs.rmSync(TEMP_DB_DIR, { recursive: true, force: true });
      } catch {
        // ignore cleanup lock
      }
    }
  });

  async function loginAs(email) {
    const res = await fetch(`${baseApiUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: DEMO_PASSCODE }),
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    return json.data.token;
  }

  it('rejects unauthenticated requests to /api/sheets/* with 401', async () => {
    const wbRes = await fetch(`${baseApiUrl}/sheets/workbook`);
    assert.equal(wbRes.status, 401);

    const csvRes = await fetch(`${baseApiUrl}/sheets/export.csv?tab=Products`);
    assert.equal(csvRes.status, 401);

    const syncRes = await fetch(`${baseApiUrl}/sheets/sync`, { method: 'POST' });
    assert.equal(syncRes.status, 401);
  });

  it('allows VIEWER, QA_ANALYST, and QA_APPROVER to read workbook and download CSV exports', async () => {
    const viewerToken = await loginAs('meera.rao@recallpilot.demo');
    const analystToken = await loginAs('arjun.mehta@recallpilot.demo');
    const approverToken = await loginAs('priya.nair@recallpilot.demo');

    for (const token of [viewerToken, analystToken, approverToken]) {
      const wbRes = await fetch(`${baseApiUrl}/sheets/workbook`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(wbRes.status, 200);
      const body = await wbRes.json();
      assert.equal(body.success, true);
      assert.equal(body.data.tabs.length, 9);
      assert.ok(body.data.integration.spreadsheetUrl.includes('docs.google.com/spreadsheets/d/'));
    }

    const csvRes = await fetch(`${baseApiUrl}/sheets/export.csv?tab=Products`, {
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.headers.get('content-type').includes('text/csv'));
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('Organic Honey 500g'));
    assert.ok(csvText.includes('PRD-1001'));

    const invalidTabRes = await fetch(`${baseApiUrl}/sheets/export.csv?tab=NotARealTab`, {
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert.equal(invalidTabRes.status, 400);
  });

  it('enforces RBAC and honest unconfigured error on POST /api/sheets/sync', async () => {
    const viewerToken = await loginAs('meera.rao@recallpilot.demo');
    const approverToken = await loginAs('priya.nair@recallpilot.demo');

    const viewerSync = await fetch(`${baseApiUrl}/sheets/sync`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert.equal(viewerSync.status, 403);

    const approverSync = await fetch(`${baseApiUrl}/sheets/sync`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${approverToken}` },
    });
    assert.equal(approverSync.status, 400);
    const errJson = await approverSync.json();
    assert.equal(errJson.error.code, 'WEBHOOK_NOT_CONFIGURED');
  });
});
