import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getEnv } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import {
  Product,
  Batch,
  SupplyChainEvent,
  Document,
  Incident,
} from '../models/index.js';
import {
  SYNTHETIC_TAG,
  syntheticProducts,
  syntheticBatches,
  syntheticEvents,
  syntheticDocuments,
  syntheticIncidents,
} from './seedData.js';

export async function seedDatabase() {
  console.log('[seed] Clearing existing collections...');
  await Promise.all([
    Incident.deleteMany({}),
    Document.deleteMany({}),
    SupplyChainEvent.deleteMany({}),
    Batch.deleteMany({}),
    Product.deleteMany({}),
  ]);

  console.log('[seed] Inserting synthetic products...');
  const insertedProducts = await Product.insertMany(syntheticProducts);
  const productMap = new Map(insertedProducts.map((p) => [p.productId, p._id]));

  console.log('[seed] Inserting synthetic batches...');
  const batchDocs = syntheticBatches.map((batch) => {
    const productRef = productMap.get(batch.productId);
    if (!productRef) {
      throw new Error(`Missing productRef for batch ${batch.batchId} (${batch.productId})`);
    }
    return {
      ...batch,
      productRef,
      isSynthetic: true,
      syntheticNote: SYNTHETIC_TAG,
    };
  });
  const insertedBatches = await Batch.insertMany(batchDocs);
  const batchMap = new Map(insertedBatches.map((b) => [b.batchId, b._id]));

  console.log('[seed] Inserting synthetic supply-chain events...');
  const eventDocs = syntheticEvents.map((event) => {
    const batchRef = batchMap.get(event.batchId);
    if (!batchRef) {
      throw new Error(`Missing batchRef for event ${event.eventId} (${event.batchId})`);
    }
    return {
      ...event,
      batchRef,
      isSynthetic: true,
      syntheticNote: SYNTHETIC_TAG,
    };
  });
  const insertedEvents = await SupplyChainEvent.insertMany(eventDocs);

  console.log('[seed] Inserting synthetic document metadata...');
  const documentDocs = syntheticDocuments.map((doc) => {
    const batchRef = batchMap.get(doc.batchId);
    if (!batchRef) {
      throw new Error(`Missing batchRef for document ${doc.documentId} (${doc.batchId})`);
    }
    return {
      ...doc,
      batchRef,
      isSynthetic: true,
      syntheticNote: SYNTHETIC_TAG,
    };
  });
  const insertedDocuments = await Document.insertMany(documentDocs);

  console.log('[seed] Inserting synthetic incidents...');
  const incidentDocs = syntheticIncidents.map((incident) => {
    const batchRef = batchMap.get(incident.batchId);
    if (!batchRef) {
      throw new Error(`Missing batchRef for incident ${incident.incidentId} (${incident.batchId})`);
    }
    return {
      ...incident,
      batchRef,
      isSynthetic: true,
      syntheticNote: SYNTHETIC_TAG,
    };
  });
  const insertedIncidents = await Incident.insertMany(incidentDocs);

  return {
    products: insertedProducts.length,
    batches: insertedBatches.length,
    supplyChainEvents: insertedEvents.length,
    documents: insertedDocuments.length,
    incidents: insertedIncidents.length,
  };
}

async function runCliSeed() {
  let exitCode = 0;
  try {
    const env = getEnv();
    await connectDB(env.MONGODB_URI);
    const summary = await seedDatabase();
    console.log('[seed] Synthetic dataset seeded successfully:', summary);
  } catch (error) {
    console.error('[seed] Failed to seed database:', error.message);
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
  runCliSeed();
}
