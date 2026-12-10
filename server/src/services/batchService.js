import {
  Batch,
  Document,
  Incident,
  Product,
  SupplyChainEvent,
} from '../models/index.js';
import { AppError } from '../middleware/errorHandler.js';
import { buildCaseInsensitiveRegex } from './queryHelpers.js';

function mapCountsByBatch(rows, keyName) {
  return new Map(rows.map((row) => [row._id, row[keyName]]));
}

export async function listBatches({ search, status, productId } = {}) {
  const filter = {};

  if (status && status !== 'ALL') {
    filter.currentStatus = status.trim().toUpperCase();
  }

  if (productId) {
    filter.productId = productId.trim().toUpperCase();
  }

  if (search && search.trim()) {
    const regex = buildCaseInsensitiveRegex(search);
    const matchingProducts = await Product.find({
      $or: [{ productName: regex }, { manufacturerName: regex }, { productId: regex }],
    })
      .select('productId')
      .lean();
    const matchedProductIds = matchingProducts.map((p) => p.productId);

    filter.$or = [
      { batchId: regex },
      { productId: regex },
      ...(matchedProductIds.length > 0 ? [{ productId: { $in: matchedProductIds } }] : []),
    ];
  }

  const [batches, eventCounts, documentCounts, missingDocCounts, incidentCounts] =
    await Promise.all([
      Batch.find(filter)
        .populate('productRef', 'productId productName category manufacturerId manufacturerName gtin')
        .sort({ createdAt: -1, batchId: 1 })
        .lean(),
      SupplyChainEvent.aggregate([{ $group: { _id: '$batchId', count: { $sum: 1 } } }]),
      Document.aggregate([{ $group: { _id: '$batchId', count: { $sum: 1 } } }]),
      Document.aggregate([
        { $match: { verificationStatus: { $in: ['MISSING', 'DISCREPANCY'] } } },
        { $group: { _id: '$batchId', count: { $sum: 1 } } },
      ]),
      Incident.aggregate([{ $group: { _id: '$batchId', count: { $sum: 1 } } }]),
    ]);

  const eventMap = mapCountsByBatch(eventCounts, 'count');
  const docMap = mapCountsByBatch(documentCounts, 'count');
  const flaggedDocMap = mapCountsByBatch(missingDocCounts, 'count');
  const incidentMap = mapCountsByBatch(incidentCounts, 'count');

  return batches.map((batch) => ({
    ...batch,
    product: batch.productRef || null,
    eventCount: eventMap.get(batch.batchId) || 0,
    documentCount: docMap.get(batch.batchId) || 0,
    flaggedDocumentCount: flaggedDocMap.get(batch.batchId) || 0,
    incidentCount: incidentMap.get(batch.batchId) || 0,
  }));
}

export async function getBatchById(batchId) {
  const normalizedBatchId = batchId.trim().toUpperCase();

  const batch = await Batch.findOne({ batchId: normalizedBatchId })
    .populate('productRef')
    .lean();

  if (!batch) {
    throw new AppError(`Batch '${normalizedBatchId}' not found`, 404, 'BATCH_NOT_FOUND');
  }

  const [events, documents, incidents] = await Promise.all([
    SupplyChainEvent.find({ batchId: normalizedBatchId }).sort({ timestamp: 1 }).lean(),
    Document.find({ batchId: normalizedBatchId }).sort({ documentId: 1 }).lean(),
    Incident.find({ batchId: normalizedBatchId }).sort({ createdAt: -1 }).lean(),
  ]);

  return {
    ...batch,
    product: batch.productRef || null,
    events,
    documents,
    incidents,
  };
}

export async function getBatchEvents(batchId) {
  const normalizedBatchId = batchId.trim().toUpperCase();

  const batch = await Batch.findOne({ batchId: normalizedBatchId }).select('_id batchId').lean();
  if (!batch) {
    throw new AppError(`Batch '${normalizedBatchId}' not found`, 404, 'BATCH_NOT_FOUND');
  }

  return SupplyChainEvent.find({ batchId: normalizedBatchId })
    .sort({ timestamp: 1, eventId: 1 })
    .lean();
}
