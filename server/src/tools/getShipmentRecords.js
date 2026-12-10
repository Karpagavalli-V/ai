import { z } from 'zod';
import { Batch, Document, SupplyChainEvent } from '../models/index.js';
import { buildToolResult } from './toolHelpers.js';

export const getShipmentRecordsTool = {
  name: 'getShipmentRecords',
  description:
    'Retrieve shipment dispatch, distributor receipt, and retailer delivery records alongside paired shipping manifests and invoices for a batch to reconcile shipped quantities against produced quantities.',
  inputSchema: z
    .object({
      batchId: z
        .string()
        .trim()
        .min(2, 'batchId must be at least 2 characters')
        .max(64),
    })
    .strict(),
  jsonSchema: {
    type: 'object',
    properties: {
      batchId: {
        type: 'string',
        description: 'Production batch ID to reconcile shipment records for.',
      },
    },
    required: ['batchId'],
    additionalProperties: false,
  },
  async execute({ batchId }) {
    const normalizedBatchId = batchId.trim().toUpperCase();
    const batch = await Batch.findOne({ batchId: normalizedBatchId }).lean();

    if (!batch) {
      return buildToolResult({
        found: false,
        message: `No batch found for shipment reconciliation: '${normalizedBatchId}'.`,
        evidenceReferences: [],
        data: { batchId: normalizedBatchId },
      });
    }

    const [logisticsEvents, logisticsDocuments] = await Promise.all([
      SupplyChainEvent.find({
        batchId: normalizedBatchId,
        eventType: {
          $in: [
            'WAREHOUSE_INTAKE',
            'SHIPMENT_DISPATCHED',
            'DISTRIBUTOR_RECEIVED',
            'RETAILER_DELIVERED',
          ],
        },
      })
        .sort({ timestamp: 1, eventId: 1 })
        .lean(),
      Document.find({
        batchId: normalizedBatchId,
        documentType: { $in: ['SHIPMENT_MANIFEST', 'INVOICE', 'PACKING_SLIP'] },
      })
        .sort({ documentId: 1 })
        .lean(),
    ]);

    const dispatches = logisticsEvents.filter((e) => e.eventType === 'SHIPMENT_DISPATCHED');
    const distributorReceipts = logisticsEvents.filter(
      (e) => e.eventType === 'DISTRIBUTOR_RECEIVED'
    );
    const retailerDeliveries = logisticsEvents.filter(
      (e) => e.eventType === 'RETAILER_DELIVERED'
    );

    const totalDispatched = dispatches.reduce((sum, e) => sum + e.quantity, 0);
    const totalDistributorReceived = distributorReceipts.reduce((sum, e) => sum + e.quantity, 0);
    const totalRetailerDelivered = retailerDeliveries.reduce((sum, e) => sum + e.quantity, 0);

    const quantityVarianceVsProduced = totalDispatched - batch.productionQuantity;
    const transitLossOrVariance = totalDispatched - totalDistributorReceived;

    const evidenceRefs = [
      batch.batchId,
      ...logisticsEvents.map((e) => e.eventId),
      ...logisticsEvents.map((e) => e.referenceId),
      ...logisticsDocuments.map((d) => d.documentId),
    ];

    return buildToolResult({
      found: logisticsEvents.length > 0 || logisticsDocuments.length > 0,
      evidenceReferences: evidenceRefs,
      data: {
        batchId: batch.batchId,
        productionQuantity: batch.productionQuantity,
        unit: batch.unit,
        reconciliationSummary: {
          totalDispatched,
          totalDistributorReceived,
          totalRetailerDelivered,
          dispatchedMinusProduced: quantityVarianceVsProduced,
          dispatchedExceedsProduced: totalDispatched > batch.productionQuantity,
          dispatchedMinusDistributorReceived: transitLossOrVariance,
        },
        shipmentDispatches: dispatches.map((e) => ({
          eventId: e.eventId,
          organizationName: e.organizationName,
          location: e.location,
          timestamp: e.timestamp,
          quantity: e.quantity,
          referenceId: e.referenceId,
          notes: e.notes,
        })),
        distributorReceipts: distributorReceipts.map((e) => ({
          eventId: e.eventId,
          organizationName: e.organizationName,
          location: e.location,
          timestamp: e.timestamp,
          quantity: e.quantity,
          referenceId: e.referenceId,
          notes: e.notes,
        })),
        retailerDeliveries: retailerDeliveries.map((e) => ({
          eventId: e.eventId,
          organizationName: e.organizationName,
          location: e.location,
          timestamp: e.timestamp,
          quantity: e.quantity,
          referenceId: e.referenceId,
          notes: e.notes,
        })),
        supportingLogisticsDocuments: logisticsDocuments.map((d) => ({
          documentId: d.documentId,
          documentType: d.documentType,
          fileName: d.fileName,
          verificationStatus: d.verificationStatus,
          extractedData: d.extractedData,
        })),
      },
    });
  },
};
