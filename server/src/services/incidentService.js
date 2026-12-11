import { Batch, Incident } from '../models/index.js';
import { AppError } from '../middleware/errorHandler.js';
import { SYNTHETIC_TAG } from '../seed/seedData.js';
import { scheduleGovernanceSheetSync } from './sheetSyncService.js';

async function generateNextIncidentId() {
  const year = new Date().getUTCFullYear();
  const prefix = `INC-${year}-`;
  const existing = await Incident.find({ incidentId: new RegExp(`^${prefix}\\d+$`) })
    .select('incidentId')
    .lean();

  let maxNumber = 0;
  for (const row of existing) {
    const suffix = Number.parseInt(row.incidentId.replace(prefix, ''), 10);
    if (!Number.isNaN(suffix) && suffix > maxNumber) {
      maxNumber = suffix;
    }
  }

  return `${prefix}${String(maxNumber + 1).padStart(3, '0')}`;
}

export async function listIncidents({ status, severity, batchId } = {}) {
  const filter = {};

  if (status && status !== 'ALL') {
    filter.status = status.trim().toUpperCase();
  }
  if (severity && severity !== 'ALL') {
    filter.severity = severity.trim().toUpperCase();
  }
  if (batchId && batchId.trim()) {
    filter.batchId = batchId.trim().toUpperCase();
  }

  const incidents = await Incident.find(filter)
    .populate({
      path: 'batchRef',
      select: 'batchId productId currentStatus productionQuantity unit',
      populate: {
        path: 'productRef',
        select: 'productId productName manufacturerId manufacturerName category',
      },
    })
    .sort({ createdAt: -1 })
    .lean();

  return incidents.map((incident) => ({
    ...incident,
    batch: incident.batchRef || null,
    product: incident.batchRef?.productRef || null,
  }));
}

export async function createIncident({
  batchId,
  incidentType,
  description,
  severity,
  reportedBy,
}) {
  const normalizedBatchId = batchId.trim().toUpperCase();
  const batch = await Batch.findOne({ batchId: normalizedBatchId }).lean();

  if (!batch) {
    throw new AppError(
      `Cannot create incident: batch '${normalizedBatchId}' does not exist`,
      404,
      'BATCH_NOT_FOUND'
    );
  }

  const incidentId = await generateNextIncidentId();

  const created = await Incident.create({
    incidentId,
    batchId: batch.batchId,
    batchRef: batch._id,
    incidentType: incidentType.trim(),
    description: description.trim(),
    severity: severity.trim().toUpperCase(),
    status: 'OPEN',
    reportedBy: reportedBy?.trim() || 'QA Operations (Synthetic)',
    isSynthetic: true,
    syntheticNote: SYNTHETIC_TAG,
  });

  const populated = await Incident.findById(created._id)
    .populate({
      path: 'batchRef',
      select: 'batchId productId currentStatus productionQuantity unit',
      populate: {
        path: 'productRef',
        select: 'productId productName manufacturerId manufacturerName category',
      },
    })
    .lean();

  scheduleGovernanceSheetSync({
    reason: 'INCIDENT_CREATED',
    entityType: 'Incident',
    entityId: populated.incidentId,
  });

  return {
    ...populated,
    batch: populated.batchRef || null,
    product: populated.batchRef?.productRef || null,
  };
}
