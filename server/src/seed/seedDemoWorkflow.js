import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDB, disconnectDB } from '../config/db.js';
import { getEnv } from '../config/env.js';
import { AgentMemory } from '../agent/agentMemory.js';
import { collectDeterministicEvidence } from '../agent/deterministicCollector.js';
import { buildDeterministicEvidenceReport } from '../agent/evidenceSynthesizer.js';
import { ExecutionState } from '../agent/executionState.js';
import { buildInitialPrompt } from '../agent/planner.js';
import { buildSystemPrompt } from '../agent/systemPrompt.js';
import { createToolRegistry } from '../agent/toolRegistry.js';
import {
  ApprovalRequest,
  AuditLog,
  Batch,
  Document,
  Incident,
  Investigation,
  Product,
  SupplyChainEvent,
} from '../models/index.js';
import { syncInvestigationDecisionStatus } from '../services/approvalService.js';
import {
  DEMO_INVESTIGATION_SPECS,
  demoApprovals,
  demoAuditLogs,
  demoBatches,
  demoDocuments,
  demoEvents,
  demoIncidents,
  demoProducts,
} from './demoWorkflowData.js';
import { DEFAULT_ALLOWED_EXPAND_DBS, upsertCollectionByKey } from './seedExpand.js';
import { SYNTHETIC_TAG } from './seedData.js';

function createGuardError(message, code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

async function seedDemoInvestigations(specs = DEMO_INVESTIGATION_SPECS) {
  let inserted = 0;
  let existing = 0;
  const toolRegistry = createToolRegistry();

  for (const spec of specs) {
    const existingDoc = await Investigation.findOne({ investigationId: spec.investigationId })
      .select('_id investigationId')
      .lean();

    if (existingDoc) {
      existing += 1;
      continue;
    }

    const batch = await Batch.findOne({ batchId: spec.batchId }).lean();
    if (!batch) {
      throw createGuardError(
        `Missing batch '${spec.batchId}' required for demo investigation '${spec.investigationId}'.`,
        'MISSING_BATCH_REF'
      );
    }

    const incident = spec.incidentId
      ? await Incident.findOne({ incidentId: spec.incidentId }).lean()
      : null;

    const executionState = new ExecutionState({
      investigationId: spec.investigationId,
      model: 'deterministic-offline',
      executionMode: 'deterministic',
      maxIterations: 1,
      timeoutMs: 60000,
    });

    const memory = new AgentMemory();
    memory.setSystemPrompt(buildSystemPrompt());
    memory.addUserMessage(
      buildInitialPrompt({
        incident,
        batchId: batch.batchId,
        userRequest: spec.userRequest,
      })
    );

    await collectDeterministicEvidence({
      incidentId: incident?.incidentId || null,
      batchId: batch.batchId,
      executionState,
      memory,
      toolRegistry,
    });

    const anyRecordFound = executionState.toolCalls.some(
      (c) => c.status === 'SUCCESS' && c.output?.found === true
    );
    const resolvedStatus = anyRecordFound ? 'COMPLETED' : 'INSUFFICIENT_EVIDENCE';
    const stoppingReason = anyRecordFound
      ? 'DETERMINISTIC_SYNTHESIS_COMPLETED'
      : 'DETERMINISTIC_INSUFFICIENT_EVIDENCE';

    executionState.finish(resolvedStatus, stoppingReason);

    const finalReport = buildDeterministicEvidenceReport({
      incidentId: incident?.incidentId || null,
      batchId: batch.batchId,
      investigationStatus: resolvedStatus,
      executionState,
      memory,
      reason: '',
      isDeterministicMode: true,
    });

    const snapshot = executionState.toPersistenceSnapshot();
    await Investigation.create({
      investigationId: spec.investigationId,
      incidentId: incident?.incidentId || null,
      incidentRef: incident?._id || null,
      batchId: batch.batchId,
      batchRef: batch._id,
      userRequest: spec.userRequest,
      agentStatus: snapshot.agentStatus,
      humanDecisionStatus: 'NOT_SUBMITTED',
      model: snapshot.model,
      executionMode: snapshot.executionMode,
      selectedTools: snapshot.selectedTools,
      toolCalls: snapshot.toolCalls,
      findings: Array.isArray(finalReport?.findings) ? finalReport.findings : [],
      finalReport,
      iterationCount: snapshot.iterationCount,
      maxIterations: snapshot.maxIterations,
      startedAt: snapshot.startedAt,
      completedAt: snapshot.completedAt,
      errors: snapshot.errors,
      stoppingReason: snapshot.stoppingReason,
      conversationMessages: memory.getResponseInput(),
      isSynthetic: true,
    });

    inserted += 1;
  }

  return {
    totalProcessed: specs.length,
    inserted,
    existing,
  };
}

async function insertMissingAuditLogs(logs = demoAuditLogs) {
  let inserted = 0;
  let existing = 0;

  for (const log of logs) {
    const exists = await AuditLog.exists({ auditId: log.auditId });
    if (exists) {
      existing += 1;
      continue;
    }
    await AuditLog.create(log);
    inserted += 1;
  }

  return {
    totalProcessed: logs.length,
    inserted,
    existing,
  };
}

export async function seedDemoWorkflowDatabase({
  connection,
  expectedDbNames = DEFAULT_ALLOWED_EXPAND_DBS,
  allowProduction = false,
} = {}) {
  const env = getEnv();
  if (!env.MONGODB_URI) {
    throw createGuardError(
      'MONGODB_URI (or MONGODB_URL) is required before running seed:demo.',
      'MISSING_MONGODB_CONFIG'
    );
  }

  if (env.NODE_ENV === 'production' && !allowProduction) {
    throw createGuardError(
      'Refusing seed:demo when NODE_ENV=production unless explicitly permitted.',
      'PRODUCTION_GUARD_BLOCKED'
    );
  }

  const mongooseConn = connection?.connection || connection;
  if (!mongooseConn || mongooseConn.readyState !== 1 || !mongooseConn.name) {
    throw createGuardError(
      'Active MongoDB connection with resolved database name is required.',
      'DATABASE_NOT_CONNECTED'
    );
  }

  const allowedSet = new Set(expectedDbNames.map((n) => String(n).trim()).filter(Boolean));
  if (!allowedSet.has(mongooseConn.name)) {
    throw createGuardError(
      `Refusing seed:demo against unexpected database '${mongooseConn.name}'.`,
      'UNEXPECTED_DATABASE'
    );
  }

  const [baselineProduct, baselineDemoBatch] = await Promise.all([
    Product.findOne({ productId: 'PRD-1001' }).select('_id').lean(),
    Batch.findOne({ batchId: 'HNY-2026-104' }).select('_id').lean(),
  ]);

  if (!baselineProduct || !baselineDemoBatch) {
    throw createGuardError(
      'Baseline records (PRD-1001 and HNY-2026-104) missing. Run baseline seed before seed:demo.',
      'BASELINE_RECORDS_MISSING'
    );
  }

  // 1. Add new demo products & resolve Product ObjectIds
  const productSummary = await upsertCollectionByKey({
    Model: Product,
    items: demoProducts,
    keyField: 'productId',
    transformDoc: (p) => ({ ...p, isSynthetic: true, syntheticNote: SYNTHETIC_TAG }),
  });

  const resolvedProducts = await Product.find({
    productId: { $in: demoBatches.map((b) => b.productId) },
  })
    .select('_id productId')
    .lean();
  const productMap = new Map(resolvedProducts.map((p) => [p.productId, p._id]));

  // 2. Add new demo batches & resolve Batch ObjectIds
  const batchSummary = await upsertCollectionByKey({
    Model: Batch,
    items: demoBatches,
    keyField: 'batchId',
    transformDoc: (b) => ({
      ...b,
      productRef: productMap.get(b.productId),
      isSynthetic: true,
      syntheticNote: SYNTHETIC_TAG,
    }),
  });

  const neededBatchIds = Array.from(
    new Set([
      ...demoEvents.map((e) => e.batchId),
      ...demoDocuments.map((d) => d.batchId),
      ...demoIncidents.map((i) => i.batchId),
      ...demoApprovals.map((a) => a.batchId),
    ])
  );
  const resolvedBatches = await Batch.find({ batchId: { $in: neededBatchIds } })
    .select('_id batchId')
    .lean();
  const batchMap = new Map(resolvedBatches.map((b) => [b.batchId, b._id]));

  // 3. Add supply-chain events, documents, and incidents non-destructively
  const [eventSummary, documentSummary, incidentSummary] = await Promise.all([
    upsertCollectionByKey({
      Model: SupplyChainEvent,
      items: demoEvents,
      keyField: 'eventId',
      transformDoc: (e) => ({
        ...e,
        batchRef: batchMap.get(e.batchId),
        isSynthetic: true,
        syntheticNote: SYNTHETIC_TAG,
      }),
    }),
    upsertCollectionByKey({
      Model: Document,
      items: demoDocuments,
      keyField: 'documentId',
      transformDoc: (d) => ({
        ...d,
        batchRef: batchMap.get(d.batchId),
        isSynthetic: true,
        syntheticNote: SYNTHETIC_TAG,
      }),
    }),
    upsertCollectionByKey({
      Model: Incident,
      items: demoIncidents,
      keyField: 'incidentId',
      transformDoc: (inc) => ({
        ...inc,
        batchRef: batchMap.get(inc.batchId),
        isSynthetic: true,
        syntheticNote: SYNTHETIC_TAG,
      }),
    }),
  ]);

  // 4. Generate grounded offline investigations cleanly if not yet inserted
  const investigationSummary = await seedDemoInvestigations(DEMO_INVESTIGATION_SPECS);

  // 5. Resolve Investigation and Incident ObjectIds for approvals
  const [resolvedInvs, resolvedIncs] = await Promise.all([
    Investigation.find({
      investigationId: { $in: demoApprovals.map((a) => a.investigationId) },
    })
      .select('_id investigationId')
      .lean(),
    Incident.find({
      incidentId: { $in: demoApprovals.map((a) => a.incidentId).filter(Boolean) },
    })
      .select('_id incidentId')
      .lean(),
  ]);
  const invMap = new Map(resolvedInvs.map((i) => [i.investigationId, i._id]));
  const incMap = new Map(resolvedIncs.map((i) => [i.incidentId, i._id]));

  // 6. Add ApprovalRequests non-destructively (PENDING, APPROVED, REJECTED, EXECUTED, EXECUTION_FAILED)
  const approvalSummary = await upsertCollectionByKey({
    Model: ApprovalRequest,
    items: demoApprovals,
    keyField: 'approvalId',
    transformDoc: (a) => ({
      ...a,
      investigationRef: invMap.get(a.investigationId),
      incidentRef: a.incidentId ? incMap.get(a.incidentId) || null : null,
      batchRef: batchMap.get(a.batchId),
      isSynthetic: true,
    }),
  });

  // Synchronize humanDecisionStatus ONLY when new demo investigations/approvals were inserted
  if (investigationSummary.inserted > 0 || approvalSummary.inserted > 0) {
    for (const spec of DEMO_INVESTIGATION_SPECS) {
      await syncInvestigationDecisionStatus({ investigationId: spec.investigationId });
    }
  }

  // 7. Insert immutable AuditLog entries cleanly (insert-only, respecting append-only hooks)
  const auditSummary = await insertMissingAuditLogs(demoAuditLogs);

  return {
    database: mongooseConn.name,
    products: productSummary,
    batches: batchSummary,
    supplyChainEvents: eventSummary,
    documents: documentSummary,
    incidents: incidentSummary,
    investigations: investigationSummary,
    approvals: approvalSummary,
    auditLogs: auditSummary,
  };
}

async function runCliDemoSeed() {
  let exitCode = 0;
  let conn = null;
  try {
    const env = getEnv({ forceReload: true });
    conn = await connectDB(env.MONGODB_URI);

    const extraAllowedDb = process.env.SEED_EXPAND_ALLOWED_DB
      ? process.env.SEED_EXPAND_ALLOWED_DB.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

    const summary = await seedDemoWorkflowDatabase({
      connection: conn?.connection || conn,
      expectedDbNames: [...DEFAULT_ALLOWED_EXPAND_DBS, ...extraAllowedDb],
      allowProduction: process.env.ALLOW_PRODUCTION_SEED_EXPAND === 'true',
    });

    console.log('[seed:demo] Additive demo workflow dataset completed safely:', summary);
  } catch (error) {
    console.error('[seed:demo] Aborted:', error.message);
    exitCode = 1;
  } finally {
    await disconnectDB();
    process.exit(exitCode);
  }
}

const isMainModule =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  runCliDemoSeed();
}
