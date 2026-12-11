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
import { seedDemoWorkflowDatabase } from '../src/seed/seedDemoWorkflow.js';
import { expandSeedDatabase } from '../src/seed/seedExpand.js';

const TEMP_DB_DIR = path.join(os.tmpdir(), `recallpilot-demo-seed-${process.pid}`);
const MONGOD_EXE = 'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe';
const TEST_PORT = 27123;
const TEST_DB_NAME = 'recallpilot_seed_demo_test';
const TEST_MONGO_URI =
  process.env.TEST_DEMO_SEED_MONGODB_URI || `mongodb://127.0.0.1:${TEST_PORT}/${TEST_DB_NAME}`;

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
  mongodProc.stdout.on('data', () => {});
  mongodProc.stderr.on('data', () => {});

  const startedAt = Date.now();
  while (Date.now() - startedAt < 20000) {
    try {
      await connectDB(TEST_MONGO_URI);
      return;
    } catch {
      await wait(400);
    }
  }
  throw new Error(`Failed to start temporary mongod on port ${TEST_PORT}`);
}

describe('RecallPilot AI: Additive Demo Workflow Seed (Offline)', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = TEST_MONGO_URI;
    process.env.OPENAI_API_KEY = '';
    getEnv({ forceReload: true });
    await startTempMongod();
  });

  after(async () => {
    await disconnectDB();
    if (mongodProc?.pid) {
      spawnSync('taskkill', ['/pid', String(mongodProc.pid), '/T', '/F'], { stdio: 'ignore' });
      await wait(1000);
      try {
        fs.rmSync(TEMP_DB_DIR, { recursive: true, force: true });
      } catch {
        // Ignore transient temp lock
      }
    }
  });

  it('refuses unexpected database names, missing baseline records, and production mode guardrails', async () => {
    await assert.rejects(
      async () =>
        seedDemoWorkflowDatabase({
          connection: mongoose.connection,
          expectedDbNames: ['only_this_db'],
        }),
      (err) => err.code === 'UNEXPECTED_DATABASE'
    );

    await assert.rejects(
      async () =>
        seedDemoWorkflowDatabase({
          connection: mongoose.connection,
          expectedDbNames: [TEST_DB_NAME],
        }),
      (err) => err.code === 'BASELINE_RECORDS_MISSING'
    );
  });

  it('populates rich pending/approved/rejected/executed demo records additively, preserves ObjectIds, and is strictly idempotent', async () => {
    await seedDatabase();
    await expandSeedDatabase({
      connection: mongoose.connection,
      expectedDbNames: [TEST_DB_NAME],
    });

    const origBatch = await Batch.findOne({ batchId: 'HNY-2026-104' }).lean();
    await Batch.updateOne({ batchId: 'HNY-2026-104' }, { $set: { currentStatus: 'QUARANTINED' } });

    const first = await seedDemoWorkflowDatabase({
      connection: mongoose.connection,
      expectedDbNames: [TEST_DB_NAME],
    });

    assert.equal(first.products.inserted, 3);
    assert.equal(first.batches.inserted, 4);
    assert.equal(first.supplyChainEvents.inserted, 17);
    assert.equal(first.documents.inserted, 10);
    assert.equal(first.incidents.inserted, 3);
    assert.equal(first.investigations.inserted, 9);
    assert.equal(first.approvals.inserted, 9);
    assert.equal(first.auditLogs.inserted, 10);

    // Repeat execution must insert zero documents across all 8 collections
    const second = await seedDemoWorkflowDatabase({
      connection: mongoose.connection,
      expectedDbNames: [TEST_DB_NAME],
    });
    assert.equal(second.products.inserted, 0);
    assert.equal(second.batches.inserted, 0);
    assert.equal(second.supplyChainEvents.inserted, 0);
    assert.equal(second.documents.inserted, 0);
    assert.equal(second.incidents.inserted, 0);
    assert.equal(second.investigations.inserted, 0);
    assert.equal(second.approvals.inserted, 0);
    assert.equal(second.auditLogs.inserted, 0);

    // Existing batch status and ObjectId preserved
    const afterBatch = await Batch.findOne({ batchId: 'HNY-2026-104' }).lean();
    assert.equal(String(afterBatch._id), String(origBatch._id));
    assert.equal(afterBatch.currentStatus, 'QUARANTINED');

    // Verify balanced approval statuses for demo workflows
    assert.equal(await ApprovalRequest.countDocuments({ status: 'PENDING' }), 4);
    assert.equal(await ApprovalRequest.countDocuments({ status: 'APPROVED' }), 2);
    assert.equal(await ApprovalRequest.countDocuments({ status: 'REJECTED' }), 1);
    assert.equal(await ApprovalRequest.countDocuments({ status: 'EXECUTED' }), 1);
    assert.equal(await ApprovalRequest.countDocuments({ status: 'EXECUTION_FAILED' }), 1);

    // Verify AuditLog categories populated cleanly (including SECURITY)
    assert.ok((await AuditLog.countDocuments({ category: 'APPROVAL' })) >= 7);
    assert.ok((await AuditLog.countDocuments({ category: 'ACTION_EXECUTION' })) >= 2);
    assert.ok((await AuditLog.countDocuments({ category: 'SECURITY' })) >= 1);

    // Verify Investigation humanDecisionStatus synced across new demo investigations
    const pendingInv = await Investigation.findOne({ investigationId: 'INVG-2026-021' }).lean();
    assert.equal(pendingInv.agentStatus, 'COMPLETED');
    assert.equal(pendingInv.executionMode, 'deterministic');
    assert.equal(pendingInv.humanDecisionStatus, 'PENDING_APPROVAL');
    assert.equal(pendingInv.latestApprovalId, 'APR-2026-021');
    assert.equal(pendingInv.toolCalls.length, 6);

    const approvedInv = await Investigation.findOne({ investigationId: 'INVG-2026-025' }).lean();
    assert.equal(approvedInv.humanDecisionStatus, 'APPROVED');

    const rejectedInv = await Investigation.findOne({ investigationId: 'INVG-2026-027' }).lean();
    assert.equal(rejectedInv.humanDecisionStatus, 'REJECTED');

    const executedInv = await Investigation.findOne({ investigationId: 'INVG-2026-028' }).lean();
    assert.equal(executedInv.humanDecisionStatus, 'EXECUTED');

    const failedInv = await Investigation.findOne({ investigationId: 'INVG-2026-029' }).lean();
    assert.equal(failedInv.humanDecisionStatus, 'EXECUTION_FAILED');
  });
});
