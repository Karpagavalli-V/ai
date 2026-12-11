import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDB, disconnectDB } from '../config/db.js';
import { getEnv } from '../config/env.js';
import {
  Batch,
  Document,
  Incident,
  Product,
  SupplyChainEvent,
} from '../models/index.js';
import {
  expansionBatches,
  expansionDocuments,
  expansionEvents,
  expansionIncidents,
  expansionProducts,
  SYNTHETIC_TAG,
} from './seedData.js';

export const DEFAULT_ALLOWED_EXPAND_DBS = Object.freeze([
  'recallpilot',
  'recallpilot_dev',
  'recallpilot_demo',
]);

function createGuardError(message, code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

export async function upsertCollectionByKey({
  Model,
  items,
  keyField,
  transformDoc,
}) {
  let inserted = 0;
  let existing = 0;

  for (const item of items) {
    const rawDoc = transformDoc(item);
    // Validate via full Mongoose Document instance so cross-field validators
    // (such as MISSING document filePath rules and expiryDate checks) execute accurately.
    const validated = new Model(rawDoc);
    await validated.validate();
    const insertDoc = validated.toObject();
    delete insertDoc._id;

    const result = await Model.updateOne(
      { [keyField]: insertDoc[keyField] },
      { $setOnInsert: insertDoc },
      { upsert: true }
    );

    if (result.upsertedCount > 0) {
      inserted += 1;
    } else {
      existing += 1;
    }
  }

  return {
    totalProcessed: items.length,
    inserted,
    existing,
  };
}

export async function expandSeedDatabase({
  connection,
  expectedDbNames = DEFAULT_ALLOWED_EXPAND_DBS,
  allowProduction = false,
} = {}) {
  const env = getEnv();
  if (!env.MONGODB_URI) {
    throw createGuardError(
      'MONGODB_URI (or MONGODB_URL) is required before running additive seed expansion.',
      'MISSING_MONGODB_CONFIG'
    );
  }

  if (env.NODE_ENV === 'production' && !allowProduction) {
    throw createGuardError(
      'Refusing seed:expand when NODE_ENV=production unless explicitly permitted.',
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
      `Refusing seed:expand against unexpected database '${mongooseConn.name}'. Allowed databases: ${Array.from(
        allowedSet
      ).join(', ')}.`,
      'UNEXPECTED_DATABASE'
    );
  }

  // Safeguard: verify baseline RecallPilot records exist so we never expand an unrelated/blank database
  // and always preserve original ObjectIds for HNY-2026-104 and sparse existing batches.
  const [baselineProduct, baselineDemoBatch] = await Promise.all([
    Product.findOne({ productId: 'PRD-1001' }).select('_id productId').lean(),
    Batch.findOne({ batchId: 'HNY-2026-104' }).select('_id batchId').lean(),
  ]);

  if (!baselineProduct || !baselineDemoBatch) {
    throw createGuardError(
      'Baseline records (PRD-1001 and HNY-2026-104) were not found in target database. Run baseline initialization or verify target database before running seed:expand.',
      'BASELINE_RECORDS_MISSING'
    );
  }

  // 1. Upsert additive products without modifying existing ones
  const productSummary = await upsertCollectionByKey({
    Model: Product,
    items: expansionProducts,
    keyField: 'productId',
    transformDoc: (product) => ({
      ...product,
      isSynthetic: true,
      syntheticNote: SYNTHETIC_TAG,
    }),
  });

  // Resolve ALL referenced Product ObjectIds from MongoDB
  const neededProductIds = Array.from(
    new Set(expansionBatches.map((batch) => batch.productId))
  );
  const resolvedProducts = await Product.find({
    productId: { $in: neededProductIds },
  })
    .select('_id productId')
    .lean();
  const productMap = new Map(resolvedProducts.map((p) => [p.productId, p._id]));

  for (const productId of neededProductIds) {
    if (!productMap.has(productId)) {
      throw createGuardError(
        `Missing resolved Product ObjectId for '${productId}'.`,
        'MISSING_PRODUCT_REF'
      );
    }
  }

  // 2. Upsert additive batches without modifying existing batch statuses or timestamps
  const batchSummary = await upsertCollectionByKey({
    Model: Batch,
    items: expansionBatches,
    keyField: 'batchId',
    transformDoc: (batch) => ({
      ...batch,
      productRef: productMap.get(batch.productId),
      isSynthetic: true,
      syntheticNote: SYNTHETIC_TAG,
    }),
  });

  // Resolve ALL referenced Batch ObjectIds (including existing sparse batches HNY-2026-112, DRY-2026-409, TEA-2026-508)
  const neededBatchIds = Array.from(
    new Set([
      ...expansionEvents.map((e) => e.batchId),
      ...expansionDocuments.map((d) => d.batchId),
      ...expansionIncidents.map((i) => i.batchId),
    ])
  );
  const resolvedBatches = await Batch.find({
    batchId: { $in: neededBatchIds },
  })
    .select('_id batchId')
    .lean();
  const batchMap = new Map(resolvedBatches.map((b) => [b.batchId, b._id]));

  for (const batchId of neededBatchIds) {
    if (!batchMap.has(batchId)) {
      throw createGuardError(
        `Missing resolved Batch ObjectId for '${batchId}'. Verify baseline seed before expanding.`,
        'MISSING_BATCH_REF'
      );
    }
  }

  // 3. Upsert additive supply-chain events, documents, and incidents non-destructively
  const [eventSummary, documentSummary, incidentSummary] = await Promise.all([
    upsertCollectionByKey({
      Model: SupplyChainEvent,
      items: expansionEvents,
      keyField: 'eventId',
      transformDoc: (event) => ({
        ...event,
        batchRef: batchMap.get(event.batchId),
        isSynthetic: true,
        syntheticNote: SYNTHETIC_TAG,
      }),
    }),
    upsertCollectionByKey({
      Model: Document,
      items: expansionDocuments,
      keyField: 'documentId',
      transformDoc: (doc) => ({
        ...doc,
        batchRef: batchMap.get(doc.batchId),
        isSynthetic: true,
        syntheticNote: SYNTHETIC_TAG,
      }),
    }),
    upsertCollectionByKey({
      Model: Incident,
      items: expansionIncidents,
      keyField: 'incidentId',
      transformDoc: (incident) => ({
        ...incident,
        batchRef: batchMap.get(incident.batchId),
        isSynthetic: true,
        syntheticNote: SYNTHETIC_TAG,
      }),
    }),
  ]);

  return {
    database: mongooseConn.name,
    products: productSummary,
    batches: batchSummary,
    supplyChainEvents: eventSummary,
    documents: documentSummary,
    incidents: incidentSummary,
  };
}

async function runCliExpand() {
  let exitCode = 0;
  let conn = null;
  try {
    const env = getEnv({ forceReload: true });
    conn = await connectDB(env.MONGODB_URI);

    const extraAllowedDb = process.env.SEED_EXPAND_ALLOWED_DB
      ? process.env.SEED_EXPAND_ALLOWED_DB.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

    const summary = await expandSeedDatabase({
      connection: conn?.connection || conn,
      expectedDbNames: [...DEFAULT_ALLOWED_EXPAND_DBS, ...extraAllowedDb],
      allowProduction: process.env.ALLOW_PRODUCTION_SEED_EXPAND === 'true',
    });

    console.log('[seed:expand] Additive seed expansion completed safely:', summary);
  } catch (error) {
    console.error('[seed:expand] Aborted:', error.message);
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
  runCliExpand();
}
