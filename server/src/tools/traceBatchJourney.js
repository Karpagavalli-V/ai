import { z } from 'zod';
import { Batch, EVENT_TYPES, SupplyChainEvent } from '../models/index.js';
import { buildToolResult } from './toolHelpers.js';

export const traceBatchJourneyTool = {
  name: 'traceBatchJourney',
  description:
    'Trace chronological supply-chain events for a batch (manufacturing, quality inspection, warehouse intake, shipments, distributor receipts, retailer deliveries, quarantines, and flagged discrepancies).',
  inputSchema: z
    .object({
      batchId: z
        .string()
        .trim()
        .min(2, 'batchId must be at least 2 characters')
        .max(64),
      eventTypes: z.array(z.enum(EVENT_TYPES)).optional(),
    })
    .strict(),
  jsonSchema: {
    type: 'object',
    properties: {
      batchId: {
        type: 'string',
        description: 'Production batch ID to trace chronologically.',
      },
      eventTypes: {
        type: 'array',
        items: { type: 'string', enum: EVENT_TYPES },
        description: 'Optional filter for specific supply-chain event types.',
      },
    },
    required: ['batchId'],
    additionalProperties: false,
  },
  async execute({ batchId, eventTypes }) {
    const normalizedBatchId = batchId.trim().toUpperCase();
    const batch = await Batch.findOne({ batchId: normalizedBatchId })
      .select('batchId productionQuantity unit currentStatus')
      .lean();

    if (!batch) {
      return buildToolResult({
        found: false,
        message: `Cannot trace journey: batch '${normalizedBatchId}' does not exist.`,
        evidenceReferences: [],
        data: { batchId: normalizedBatchId },
      });
    }

    const filter = { batchId: normalizedBatchId };
    if (Array.isArray(eventTypes) && eventTypes.length > 0) {
      filter.eventType = { $in: eventTypes };
    }

    const events = await SupplyChainEvent.find(filter)
      .sort({ timestamp: 1, eventId: 1 })
      .lean();

    const organizations = Array.from(new Set(events.map((e) => e.organizationName)));
    const locations = Array.from(new Set(events.map((e) => e.location)));
    const evidenceRefs = [
      batch.batchId,
      ...events.map((e) => e.eventId),
      ...events.map((e) => e.referenceId),
    ];

    const stageCounts = {};
    for (const evt of events) {
      stageCounts[evt.eventType] = (stageCounts[evt.eventType] || 0) + 1;
    }

    return buildToolResult({
      found: events.length > 0,
      evidenceReferences: evidenceRefs,
      data: {
        batchId: batch.batchId,
        productionQuantity: batch.productionQuantity,
        unit: batch.unit,
        currentStatus: batch.currentStatus,
        totalEvents: events.length,
        stageCounts,
        organizationsInvolved: organizations,
        locationsObserved: locations,
        events: events.map((e) => ({
          eventId: e.eventId,
          eventType: e.eventType,
          organizationName: e.organizationName,
          location: e.location,
          timestamp: e.timestamp,
          quantity: e.quantity,
          referenceId: e.referenceId,
          notes: e.notes,
        })),
      },
    });
  },
};
