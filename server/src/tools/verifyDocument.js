import { z } from 'zod';
import {
  Batch,
  DOCUMENT_TYPES,
  Document,
  SupplyChainEvent,
} from '../models/index.js';
import { buildToolResult } from './toolHelpers.js';

export const verifyDocumentTool = {
  name: 'verifyDocument',
  description:
    'Verify documents by batchId (verifies all documents of a batch in one call) or by specific documentId, checking file availability, verificationStatus, extracted metrics, and cross-references with supply-chain events.',
  inputSchema: z
    .object({
      documentId: z.string().trim().min(2).max(64).optional(),
      batchId: z.string().trim().min(2).max(64).optional(),
      documentType: z.enum(DOCUMENT_TYPES).optional(),
    })
    .strict()
    .refine((data) => Boolean(data.documentId || data.batchId), {
      message: 'Either documentId or batchId must be provided',
    }),
  jsonSchema: {
    type: 'object',
    properties: {
      documentId: {
        type: 'string',
        description: 'Document identifier, e.g. DOC-2026-002.',
      },
      batchId: {
        type: 'string',
        description: 'Batch identifier to check documents against, e.g. HNY-2026-104.',
      },
      documentType: {
        type: 'string',
        enum: DOCUMENT_TYPES,
        description: 'Optional documentType when verifying via batchId.',
      },
    },
    additionalProperties: false,
  },
  async execute({ documentId, batchId, documentType }) {
    const filter = {};
    if (documentId) filter.documentId = documentId.trim().toUpperCase();
    if (batchId) filter.batchId = batchId.trim().toUpperCase();
    if (documentType) filter.documentType = documentType;

    const docs = await Document.find(filter).sort({ documentId: 1 }).lean();
    if (docs.length === 0) {
      return buildToolResult({
        found: false,
        message: 'No matching document record found to verify.',
        evidenceReferences: batchId ? [batchId.trim().toUpperCase()] : [],
        data: { query: { documentId, batchId, documentType } },
      });
    }

    const targetBatchId = docs[0].batchId;
    const [batch, batchEvents] = await Promise.all([
      Batch.findOne({ batchId: targetBatchId }).select('batchId productionQuantity').lean(),
      SupplyChainEvent.find({ batchId: targetBatchId })
        .select('eventId eventType quantity referenceId')
        .lean(),
    ]);

    const refIndex = new Map();
    for (const evt of batchEvents) {
      if (!refIndex.has(evt.referenceId)) {
        refIndex.set(evt.referenceId, []);
      }
      refIndex.get(evt.referenceId).push(evt);
    }

    const evidenceRefs = [targetBatchId];
    const verifications = docs.map((doc) => {
      evidenceRefs.push(doc.documentId);
      const hasFilePath = Boolean(doc.filePath && doc.filePath.trim());
      const extracted = doc.extractedData || {};
      const candidateRefs = [
        extracted.certificateNumber,
        extracted.invoiceNumber,
        extracted.manifestId,
        extracted.packingSlipId,
        extracted.auditId,
        extracted.invoiceReference,
        extracted.manifestReference,
      ].filter(Boolean);

      const matchedEvents = [];
      for (const ref of candidateRefs) {
        evidenceRefs.push(ref);
        const matches = refIndex.get(ref) || [];
        for (const m of matches) {
          evidenceRefs.push(m.eventId);
          matchedEvents.push({
            eventId: m.eventId,
            eventType: m.eventType,
            quantity: m.quantity,
            referenceId: m.referenceId,
          });
        }
      }

      const issues = [];
      if (doc.verificationStatus === 'MISSING' || !hasFilePath) {
        issues.push('Document file is missing / not uploaded.');
      }
      if (doc.verificationStatus === 'DISCREPANCY') {
        issues.push(
          extracted.discrepancyNote || 'Document status is flagged as DISCREPANCY.'
        );
      }
      if (doc.verificationStatus === 'PENDING') {
        issues.push('Document verification is still PENDING.');
      }
      if (doc.verificationStatus === 'REJECTED') {
        issues.push('Document was REJECTED during verification.');
      }

      return {
        documentId: doc.documentId,
        batchId: doc.batchId,
        documentType: doc.documentType,
        fileName: doc.fileName,
        hasFilePath,
        verificationStatus: doc.verificationStatus,
        verifiedValid: doc.verificationStatus === 'VERIFIED' && hasFilePath,
        batchProductionQuantity: batch?.productionQuantity ?? null,
        extractedData: extracted,
        matchedSupplyChainEvents: matchedEvents,
        identifiedIssues: issues,
      };
    });

    return buildToolResult({
      found: true,
      evidenceReferences: evidenceRefs,
      data: {
        batchId: targetBatchId,
        verifiedCount: verifications.filter((v) => v.verifiedValid).length,
        flaggedOrMissingCount: verifications.filter((v) => !v.verifiedValid).length,
        verifications,
      },
    });
  },
};
