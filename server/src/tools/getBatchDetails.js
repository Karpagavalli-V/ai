import { z } from 'zod';
import { Batch, Incident } from '../models/index.js';
import { buildToolResult } from './toolHelpers.js';

export const getBatchDetailsTool = {
  name: 'getBatchDetails',
  description:
    'Retrieve core metadata for a production batch by batchId, including linked product identifiers, manufacturing/expiry dates, production quantity, current status, and linked incident IDs.',
  inputSchema: z
    .object({
      batchId: z
        .string()
        .trim()
        .min(2, 'batchId must be at least 2 characters')
        .max(64, 'batchId cannot exceed 64 characters'),
    })
    .strict(),
  jsonSchema: {
    type: 'object',
    properties: {
      batchId: {
        type: 'string',
        description: 'Production batch identifier, e.g. HNY-2026-104.',
      },
    },
    required: ['batchId'],
    additionalProperties: false,
  },
  async execute({ batchId }) {
    const normalizedBatchId = batchId.trim().toUpperCase();
    const batch = await Batch.findOne({ batchId: normalizedBatchId })
      .populate('productRef', 'productId productName category manufacturerId manufacturerName gtin')
      .lean();

    if (!batch) {
      return buildToolResult({
        found: false,
        message: `No batch record found for batchId '${normalizedBatchId}'.`,
        evidenceReferences: [],
        data: { batchId: normalizedBatchId },
      });
    }

    const linkedIncidents = await Incident.find({ batchId: normalizedBatchId })
      .select('incidentId incidentType severity status description reportedBy createdAt')
      .sort({ createdAt: -1 })
      .lean();

    const evidenceRefs = [
      batch.batchId,
      batch.productId,
      ...linkedIncidents.map((inc) => inc.incidentId),
    ];

    return buildToolResult({
      found: true,
      evidenceReferences: evidenceRefs,
      data: {
        batchId: batch.batchId,
        productId: batch.productId,
        manufacturingDate: batch.manufacturingDate,
        expiryDate: batch.expiryDate,
        productionQuantity: batch.productionQuantity,
        unit: batch.unit,
        currentStatus: batch.currentStatus,
        isSynthetic: batch.isSynthetic,
        productSummary: batch.productRef
          ? {
              productId: batch.productRef.productId,
              productName: batch.productRef.productName,
              category: batch.productRef.category,
              manufacturerId: batch.productRef.manufacturerId,
              manufacturerName: batch.productRef.manufacturerName,
              gtin: batch.productRef.gtin,
            }
          : null,
        linkedIncidents: linkedIncidents.map((inc) => ({
          incidentId: inc.incidentId,
          incidentType: inc.incidentType,
          severity: inc.severity,
          status: inc.status,
          description: inc.description,
          reportedBy: inc.reportedBy,
          createdAt: inc.createdAt,
        })),
      },
    });
  },
};
