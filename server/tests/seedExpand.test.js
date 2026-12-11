import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { getEnv } from '../src/config/env.js';
import {
  ApprovalRequest,
  AuditLog,
  Batch,
  Document,
  Incident,
  Investigation,
  Product,
  SupplyChainEvent,
} from '../src/models/index.js';
import { seedDatabase } from '../src/seed/seed.js';
import { expandSeedDatabase } from '../src/seed/seedExpand.js';

const TEMP_DB_DIR = path.join(os.tmpdir(), `recallpilot-expand-${process.pid}`);
const MONGOD_EXE = 'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe';
const TEST_PORT = 27121;
const TEST_DB_NAME = 'recallpilot_expand_test';
const TEST_MONGO_URI =
  process.env.TEST_EXPAND_MONGODB_URI || `mongodb://127.0.0.1:${TEST_PORT}/${TEST_DB_NAME}`;

let mongodProc = null;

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

describe('RecallPilot AI: Non-Destructive Additive Dataset Expansion (Offline)', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = TEST_MONGO_URI;
    process.env.OPENAI_API_KEY = '';
    getEnv({ forceReload: true });

    await startTempMongod();
  });

  after(async () => {
    await stopTempMongod();
  });

  it('refuses unexpected database names, missing baselines, and production mode guardrails', async () => {
    await assert.rejects(
      async () =>
        expandSeedDatabase({
          connection: mongoose.connection,
          expectedDbNames: ['recallpilot_only_allowed'],
        }),
      (err) => err.code === 'UNEXPECTED_DATABASE'
    );

    await assert.rejects(
      async () =>
        expandSeedDatabase({
          connection: mongoose.connection,
          expectedDbNames: [TEST_DB_NAME],
        }),
      (err) => err.code === 'BASELINE_RECORDS_MISSING'
    );

    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    getEnv({ forceReload: true });
    try {
      await assert.rejects(
        async () =>
          expandSeedDatabase({
            connection: mongoose.connection,
            expectedDbNames: [TEST_DB_NAME],
          }),
        (err) => err.code === 'PRODUCTION_GUARD_BLOCKED'
      );
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      getEnv({ forceReload: true });
    }
  });

  it('expands dataset additively, preserves ObjectIds/HNY-2026-104/approvals/audits, and is strictly idempotent', async () => {
    await seedDatabase();

    const origProduct = await Product.findOne({ productId: 'PRD-1001' }).lean();
    const origBatch = await Batch.findOne({ batchId: 'HNY-2026-104' }).lean();
    const origSparseBatch = await Batch.findOne({ batchId: 'HNY-2026-112' }).lean();
    const origIncident = await Incident.findOne({ incidentId: 'INC-2026-001' }).lean();

    // Simulate active Phase 3/4 operational mutations that MUST NEVER be overwritten by seed:expand
    await Batch.updateOne({ batchId: 'HNY-2026-104' }, { $set: { currentStatus: 'HOLD' } });
    await Incident.updateOne(
      { incidentId: 'INC-2026-001' },
      { $set: { status: 'PENDING_APPROVAL' } }
    );

    await Investigation.create({
      investigationId: 'INVG-EXP-001',
      incidentId: 'INC-2026-001',
      incidentRef: origIncident._id,
      batchId: 'HNY-2026-104',
      batchRef: origBatch._id,
      userRequest: 'Preserve investigation links across seed:expand',
      agentStatus: 'COMPLETED',
      model: 'offline-fixture',
      isSynthetic: true,
    });

    const inv = await Investigation.findOne({ investigationId: 'INVG-EXP-001' }).lean();
    await ApprovalRequest.create({
      approvalId: 'APR-2026-901',
      investigationId: 'INVG-EXP-001',
      investigationRef: inv._id,
      incidentId: 'INC-2026-001',
      incidentRef: origIncident._id,
      batchId: 'HNY-2026-104',
      batchRef: origBatch._id,
      recommendationKey: 'INVG-EXP-001:keep-safe',
      recommendationTitle: 'Hold synthetic batch HNY-2026-104',
      actionType: 'PLACE_BATCH_HOLD',
      riskLevel: 'HIGH',
      status: 'APPROVED',
      requestedBy: {
        actorId: 'USR-ANALYST-01',
        actorName: 'Arjun Mehta',
        actorRole: 'QA_ANALYST',
      },
      isSynthetic: true,
    });

    await AuditLog.create({
      auditId: 'AUD-2026-EXP00001',
      category: 'APPROVAL',
      eventType: 'APPROVAL_APPROVED',
      outcome: 'SUCCESS',
      actor: {
        actorId: 'USR-APPROVER-01',
        actorName: 'Priya Nair',
        actorRole: 'QA_APPROVER',
      },
      targetType: 'ApprovalRequest',
      targetId: 'APR-2026-901',
      investigationId: 'INVG-EXP-001',
      incidentId: 'INC-2026-001',
      batchId: 'HNY-2026-104',
      summary: 'Preserved audit log fixture',
      isSynthetic: true,
    });

    // First additive expansion run
    const firstSummary = await expandSeedDatabase({
      connection: mongoose.connection,
      expectedDbNames: [TEST_DB_NAME],
    });
    assert.equal(firstSummary.products.inserted, 5);
    assert.equal(firstSummary.batches.inserted, 7);
    assert.equal(firstSummary.supplyChainEvents.inserted, 39);
    assert.equal(firstSummary.documents.inserted, 21);
    assert.equal(firstSummary.incidents.inserted, 4);

    // Second run must be 100% idempotent (zero new inserts)
    const secondSummary = await expandSeedDatabase({
      connection: mongoose.connection,
      expectedDbNames: [TEST_DB_NAME],
    });
    assert.equal(secondSummary.products.inserted, 0);
    assert.equal(secondSummary.batches.inserted, 0);
    assert.equal(secondSummary.supplyChainEvents.inserted, 0);
    assert.equal(secondSummary.documents.inserted, 0);
    assert.equal(secondSummary.incidents.inserted, 0);

    // Verify expected combined totals
    assert.equal(await Product.countDocuments(), 11);
    assert.equal(await Batch.countDocuments(), 19);
    assert.equal(await SupplyChainEvent.countDocuments(), 65);
    assert.equal(await Document.countDocuments(), 35);
    assert.equal(await Incident.countDocuments(), 8);

    // Verify existing HNY-2026-104 scenario, sparse batch ObjectIds, and state preservation
    const afterProduct = await Product.findOne({ productId: 'PRD-1001' }).lean();
    const afterBatch = await Batch.findOne({ batchId: 'HNY-2026-104' }).lean();
    const afterSparseBatch = await Batch.findOne({ batchId: 'HNY-2026-112' }).lean();
    const afterIncident = await Incident.findOne({ incidentId: 'INC-2026-001' }).lean();

    assert.equal(String(afterProduct._id), String(origProduct._id));
    assert.equal(String(afterBatch._id), String(origBatch._id));
    assert.equal(String(afterSparseBatch._id), String(origSparseBatch._id));
    assert.equal(String(afterIncident._id), String(origIncident._id));
    assert.equal(afterBatch.currentStatus, 'HOLD');
    assert.equal(afterIncident.status, 'PENDING_APPROVAL');
    assert.equal(await SupplyChainEvent.countDocuments({ batchId: 'HNY-2026-104' }), 9);
    assert.equal(await Document.countDocuments({ batchId: 'HNY-2026-104' }), 6);

    // Sparse existing batches now enriched with linked ObjectIds
    const sparseEvents = await SupplyChainEvent.find({ batchId: 'HNY-2026-112' }).lean();
    assert.equal(sparseEvents.length, 3);
    assert.ok(sparseEvents.every((evt) => String(evt.batchRef) === String(origSparseBatch._id)));
    assert.equal(await SupplyChainEvent.countDocuments({ batchId: 'DRY-2026-409' }), 3);
    assert.equal(await SupplyChainEvent.countDocuments({ batchId: 'TEA-2026-508' }), 3);

    // Clean control scenario (PRD-1011 / GRN-2026-120) has verified chain and 0 incidents
    assert.equal(await SupplyChainEvent.countDocuments({ batchId: 'GRN-2026-120' }), 5);
    assert.equal(await Document.countDocuments({ batchId: 'GRN-2026-120', verificationStatus: 'VERIFIED' }), 3);
    assert.equal(await Incident.countDocuments({ batchId: 'GRN-2026-120' }), 0);

    // Investigation populated refs, approvals, and audit logs remain intact
    const populatedInv = await Investigation.findOne({ investigationId: 'INVG-EXP-001' })
      .populate('batchRef incidentRef')
      .lean();
    assert.equal(populatedInv.batchRef.batchId, 'HNY-2026-104');
    assert.equal(populatedInv.batchRef.currentStatus, 'HOLD');
    assert.equal(populatedInv.incidentRef.incidentId, 'INC-2026-001');
    assert.equal(await ApprovalRequest.countDocuments({ approvalId: 'APR-2026-901' }), 1);
    assert.equal(await AuditLog.countDocuments({ auditId: 'AUD-2026-EXP00001' }), 1);
  });
});
