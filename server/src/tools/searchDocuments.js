import { z } from 'zod';
import {
  Batch,
  DOCUMENT_TYPES,
  Document,
  VERIFICATION_STATUSES,
} from '../models/index.js';
import { buildToolResult } from './toolHelpers.js';

export const searchDocumentsTool = {
  name: 'searchDocuments',
  description:
    'Search compliance, quality, lab, invoice, and shipping document metadata associated with a batch. Identifies available, pending, missing, or discrepant records.',
  inputSchema: z
    .object({
      batchId: z
        .string()
        .trim()
        .min(2, 'batchId must be at least 2 characters')
        .max(64),
      documentType: z.enum(DOCUMENT_TYPES).optional(),
      verificationStatus: z.enum(VERIFICATION_STATUSES).optional(),
    })
    .strict(),
  jsonSchema: {
    type: 'object',
    properties: {
      batchId: {
        type: 'string',
        description: 'Production batch ID to search documents for.',
      },
      documentType: {
        type: 'string',
        enum: DOCUMENT_TYPES,
        description: 'Optional filter by document type.',
      },
      verificationStatus: {
        type: 'string',
        enum: VERIFICATION_STATUSES,
        description: 'Optional filter by verification status.',
      },
    },
    required: ['batchId'],
    additionalProperties: false,
  },
  async execute({ batchId, documentType, verificationStatus }) {
    const normalizedBatchId = batchId.trim().toUpperCase();
    const batch = await Batch.findOne({ batchId: normalizedBatchId }).select('batchId').lean();

    if (!batch) {
      return buildToolResult({
        found: false,
        message: `Cannot search documents: batch '${normalizedBatchId}' does not exist.`,
        evidenceReferences: [],
        data: { batchId: normalizedBatchId },
      });
    }

    const filter = { batchId: normalizedBatchId };
    if (documentType) filter.documentType = documentType;
    if (verificationStatus) filter.verificationStatus = verificationStatus;

    const documents = await Document.find(filter).sort({ documentId: 1 }).lean();

    const evidenceRefs = [batch.batchId, ...documents.map((d) => d.documentId)];

    return buildToolResult({
      found: documents.length > 0,
      evidenceReferences: evidenceRefs,
      data: {
        batchId: batch.batchId,
        totalDocumentsFound: documents.length,
        statusBreakdown: documents.reduce((acc, d) => {
          acc[d.verificationStatus] = (acc[d.verificationStatus] || 0) + 1;
          return acc;
        }, {}),
        documents: documents.map((d) => ({
          documentId: d.documentId,
          documentType: d.documentType,
          fileName: d.fileName,
          filePathPresent: Boolean(d.filePath && d.filePath.trim()),
          verificationStatus: d.verificationStatus,
          extractedData: d.extractedData,
        })),
      },
    });
  },
};
