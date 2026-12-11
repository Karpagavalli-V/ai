import { resumeInvestigation, runInvestigation } from '../agent/orchestrator.js';
import { AppError } from '../middleware/errorHandler.js';
import { Investigation } from '../models/index.js';
import { scheduleGovernanceSheetSync } from './sheetSyncService.js';

export async function startInvestigation(payload = {}) {
  const result = await runInvestigation({
    ...payload,
    mode: payload.mode || 'agent',
  });
  scheduleGovernanceSheetSync({
    reason: 'INVESTIGATION_STARTED',
    entityType: 'Investigation',
    entityId: result?.investigationId || null,
  });
  return result;
}

export async function listInvestigations({ status, humanDecisionStatus, batchId, incidentId } = {}) {
  const filter = {};

  if (status && status !== 'ALL') {
    filter.agentStatus = status.trim().toUpperCase();
  }
  if (humanDecisionStatus && humanDecisionStatus !== 'ALL') {
    const normalizedDecision = humanDecisionStatus.trim().toUpperCase();
    if (normalizedDecision === 'NOT_SUBMITTED') {
      filter.$or = [
        { humanDecisionStatus: 'NOT_SUBMITTED' },
        { humanDecisionStatus: { $exists: false } },
        { humanDecisionStatus: null },
      ];
    } else {
      filter.humanDecisionStatus = normalizedDecision;
    }
  }
  if (batchId && batchId.trim()) {
    filter.batchId = batchId.trim().toUpperCase();
  }
  if (incidentId && incidentId.trim()) {
    filter.incidentId = incidentId.trim().toUpperCase();
  }

  return Investigation.find(filter)
    .populate('batchRef', 'batchId productId currentStatus productionQuantity unit')
    .populate('incidentRef', 'incidentId incidentType severity status')
    .sort({ createdAt: -1 })
    .lean();
}

export async function getInvestigationById(investigationId) {
  const normalizedId = investigationId.trim().toUpperCase();
  const investigation = await Investigation.findOne({ investigationId: normalizedId })
    .populate({
      path: 'batchRef',
      select: 'batchId productId currentStatus productionQuantity unit',
      populate: {
        path: 'productRef',
        select: 'productId productName manufacturerId manufacturerName gtin',
      },
    })
    .populate('incidentRef', 'incidentId incidentType severity status description')
    .lean();

  if (!investigation) {
    throw new AppError(
      `Investigation '${normalizedId}' not found`,
      404,
      'INVESTIGATION_NOT_FOUND'
    );
  }

  return investigation;
}

export async function resumeInvestigationById(investigationId, payload = {}) {
  const result = await resumeInvestigation({
    investigationId,
    instruction: payload.instruction || '',
    additionalIterations: payload.additionalIterations ?? 4,
    timeoutMs: payload.timeoutMs || null,
    mode: payload.mode || 'agent',
  });
  scheduleGovernanceSheetSync({
    reason: 'INVESTIGATION_RESUMED',
    entityType: 'Investigation',
    entityId: result?.investigationId || investigationId,
  });
  return result;
}
