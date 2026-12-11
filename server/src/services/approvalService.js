import crypto from 'node:crypto';
import { AppError } from '../middleware/errorHandler.js';
import {
  APPROVAL_ACTION_TYPES,
  APPROVAL_RISK_LEVELS,
  ApprovalRequest,
  Batch,
  Incident,
  Investigation,
} from '../models/index.js';
import {
  ALLOWED_ACTION_CATALOG,
  DISALLOWED_REAL_WORLD_LIMITATIONS,
  executeApprovedSyntheticAction,
} from './actionExecutorService.js';
import { recordAuditEvent } from './auditService.js';
import { scheduleGovernanceSheetSync } from './sheetSyncService.js';

function actorSnapshot(actor) {
  return {
    actorId: actor.actorId,
    actorName: actor.name,
    actorRole: actor.role,
    actorEmail: actor.email || '',
  };
}

function toDecisionActor(actorLike) {
  if (!actorLike) return null;
  const actorId = actorLike.actorId;
  const actorName = actorLike.actorName || actorLike.name;
  const actorRole = actorLike.actorRole || actorLike.role;
  if (!actorId || !actorName || !actorRole) return null;
  return { actorId, actorName, actorRole };
}

export function resolveAggregateInvestigationDecisionStatus(approvals = []) {
  if (!Array.isArray(approvals) || approvals.length === 0) {
    return 'NOT_SUBMITTED';
  }
  const statuses = new Set(approvals.map((item) => item?.status).filter(Boolean));
  if (statuses.has('EXECUTED')) return 'EXECUTED';
  if (statuses.has('APPROVED')) return 'APPROVED';
  if (statuses.has('PENDING')) return 'PENDING_APPROVAL';
  if (statuses.has('EXECUTION_FAILED')) return 'EXECUTION_FAILED';
  if (statuses.has('REJECTED')) return 'REJECTED';
  return 'NOT_SUBMITTED';
}

function approvalMatchesDecisionState(approvalStatus, aggregateStatus) {
  if (aggregateStatus === 'PENDING_APPROVAL') return approvalStatus === 'PENDING';
  return approvalStatus === aggregateStatus;
}

export async function syncInvestigationDecisionStatus({
  investigationId,
  triggeredApproval = null,
  actor = null,
  summary = '',
} = {}) {
  if (!investigationId) return null;

  const linkedApprovals = await ApprovalRequest.find({ investigationId })
    .sort({ updatedAt: -1, requestedAt: -1 })
    .lean();

  const aggregateStatus = resolveAggregateInvestigationDecisionStatus(linkedApprovals);
  const matchingTriggered =
    triggeredApproval &&
    approvalMatchesDecisionState(triggeredApproval.status, aggregateStatus)
      ? triggeredApproval
      : null;
  const representative =
    matchingTriggered ||
    linkedApprovals.find((item) => approvalMatchesDecisionState(item.status, aggregateStatus)) ||
    triggeredApproval ||
    linkedApprovals[0] ||
    null;

  let humanDecisionAt = null;
  let humanDecisionBy = null;
  let humanDecisionSummary = '';

  if (aggregateStatus === 'PENDING_APPROVAL') {
    humanDecisionSummary = 'Pending QA Approver decision';
  } else if (aggregateStatus !== 'NOT_SUBMITTED' && representative) {
    const useExecuted =
      aggregateStatus === 'EXECUTED' || aggregateStatus === 'EXECUTION_FAILED';
    humanDecisionAt =
      (useExecuted ? representative.executedAt : representative.decisionAt) || new Date();
    humanDecisionBy =
      toDecisionActor(useExecuted ? representative.executedBy : representative.decisionBy) ||
      (triggeredApproval?.approvalId === representative.approvalId ? toDecisionActor(actor) : null);
    const rawSummary =
      (triggeredApproval?.approvalId === representative.approvalId && summary) ||
      (useExecuted ? representative.executionResult?.summary : '') ||
      representative.rejectionReason ||
      representative.decisionNotes ||
      `Status synchronized to ${aggregateStatus}`;
    humanDecisionSummary = String(rawSummary).trim().slice(0, 500);
  }

  return Investigation.findOneAndUpdate(
    { investigationId },
    {
      $set: {
        humanDecisionStatus: aggregateStatus,
        latestApprovalId: representative?.approvalId || null,
        humanDecisionAt,
        humanDecisionBy,
        humanDecisionSummary,
      },
    },
    { new: true }
  ).lean();
}

function normalizeText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function buildRecommendationKey({ investigationId, recommendationTitle, recommendationDescription }) {
  const hash = crypto
    .createHash('sha256')
    .update(
      `${investigationId}::${normalizeText(recommendationTitle)}::${normalizeText(
        recommendationDescription
      )}`
    )
    .digest('hex')
    .slice(0, 24);
  return `${investigationId}:${hash}`;
}

async function generateApprovalId() {
  const year = new Date().getUTCFullYear();
  const prefix = `APR-${year}-`;
  const lastApproval = await ApprovalRequest.findOne({
    approvalId: { $regex: `^${prefix}` },
  })
    .sort({ approvalId: -1 })
    .select('approvalId')
    .lean();

  let seq = 1;
  if (lastApproval?.approvalId) {
    const parsed = Number.parseInt(lastApproval.approvalId.replace(prefix, ''), 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      seq = parsed + 1;
    }
  }
  return `${prefix}${String(seq).padStart(3, '0')}`;
}

function collectEvidenceFromInvestigation(investigation, suppliedRefs = []) {
  const refSet = new Set();

  if (Array.isArray(suppliedRefs)) {
    for (const ref of suppliedRefs) {
      if (typeof ref === 'string' && ref.trim()) {
        refSet.add(ref.trim());
      }
    }
  }

  const reportRefs = investigation?.finalReport?.evidenceReferences;
  if (Array.isArray(reportRefs)) {
    for (const ref of reportRefs) {
      if (typeof ref === 'string' && ref.trim()) {
        refSet.add(ref.trim());
      }
    }
  }

  const findings = investigation?.finalReport?.findings;
  if (Array.isArray(findings)) {
    for (const finding of findings) {
      if (Array.isArray(finding?.evidenceRefs)) {
        for (const ref of finding.evidenceRefs) {
          if (typeof ref === 'string' && ref.trim()) {
            refSet.add(ref.trim());
          }
        }
      }
    }
  }

  if (refSet.size === 0 && Array.isArray(investigation?.toolCalls)) {
    for (const call of investigation.toolCalls) {
      if (call.status === 'SUCCESS' && Array.isArray(call.evidenceRefs)) {
        for (const ref of call.evidenceRefs) {
          if (typeof ref === 'string' && ref.trim()) {
            refSet.add(ref.trim());
          }
        }
      }
    }
  }

  if (investigation?.batchId) {
    refSet.add(investigation.batchId);
  }
  if (investigation?.incidentId) {
    refSet.add(investigation.incidentId);
  }

  return Array.from(refSet);
}

export function getApprovalActionMetadata() {
  return {
    allowedActions: Object.values(ALLOWED_ACTION_CATALOG),
    disallowedRealWorldLimitations: DISALLOWED_REAL_WORLD_LIMITATIONS,
  };
}

export async function createApprovalRequest({ payload, actor }) {
  if (!APPROVAL_ACTION_TYPES.includes(payload.actionType)) {
    throw new AppError(
      `Invalid actionType '${payload.actionType}'. Permitted Phase 3 actions: ${APPROVAL_ACTION_TYPES.join(', ')}.`,
      400,
      'INVALID_ACTION_TYPE',
      { allowedActionTypes: APPROVAL_ACTION_TYPES }
    );
  }

  const investigation = await Investigation.findOne({ investigationId: payload.investigationId });
  if (!investigation) {
    throw new AppError(
      `Investigation '${payload.investigationId}' was not found.`,
      404,
      'INVESTIGATION_NOT_FOUND'
    );
  }

  if (payload.batchId && payload.batchId !== investigation.batchId) {
    throw new AppError(
      `Batch '${payload.batchId}' does not match investigation '${investigation.investigationId}' batch '${investigation.batchId}'.`,
      400,
      'BATCH_MISMATCH'
    );
  }

  const batch = await Batch.findOne({ batchId: investigation.batchId });
  if (!batch) {
    throw new AppError(
      `Batch '${investigation.batchId}' linked to investigation '${investigation.investigationId}' was not found.`,
      404,
      'BATCH_NOT_FOUND'
    );
  }

  let incident = null;
  const targetIncidentId = payload.incidentId || investigation.incidentId || null;
  if (targetIncidentId) {
    incident = await Incident.findOne({ incidentId: targetIncidentId });
  }

  const recommendationKey = buildRecommendationKey({
    investigationId: investigation.investigationId,
    recommendationTitle: payload.recommendationTitle,
    recommendationDescription: payload.recommendationDescription || '',
  });

  const existingDuplicate = await ApprovalRequest.findOne({ recommendationKey }).lean();
  if (existingDuplicate) {
    throw new AppError(
      `An approval request (${existingDuplicate.approvalId}) already exists for this recommendation on investigation '${investigation.investigationId}'.`,
      409,
      'DUPLICATE_APPROVAL_REQUEST',
      { existingApprovalId: existingDuplicate.approvalId, existingStatus: existingDuplicate.status }
    );
  }

  const evidenceReferences = collectEvidenceFromInvestigation(
    investigation,
    payload.evidenceReferences
  );

  const normalizedRisk = APPROVAL_RISK_LEVELS.includes(payload.riskLevel)
    ? payload.riskLevel
    : 'HIGH';

  const now = new Date();
  const actorSnap = actorSnapshot(actor);

  let created = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const approvalId = await generateApprovalId();
    try {
      created = await ApprovalRequest.create({
        approvalId,
        investigationId: investigation.investigationId,
        investigationRef: investigation._id,
        incidentId: incident?.incidentId || targetIncidentId,
        incidentRef: incident?._id || investigation.incidentRef || null,
        batchId: batch.batchId,
        batchRef: batch._id,
        recommendationIndex:
          typeof payload.recommendationIndex === 'number' ? payload.recommendationIndex : null,
        recommendationKey,
        recommendationTitle: payload.recommendationTitle.trim(),
        recommendationDescription: (payload.recommendationDescription || '').trim(),
        actionType: payload.actionType,
        actionPayload: payload.actionPayload || {},
        riskLevel: normalizedRisk,
        evidenceReferences,
        status: 'PENDING',
        requestedAt: now,
        requestedBy: actorSnap,
        decisionHistory: [
          {
            event: 'APPROVAL_REQUESTED',
            statusFrom: null,
            statusTo: 'PENDING',
            actorId: actorSnap.actorId,
            actorName: actorSnap.actorName,
            actorRole: actorSnap.actorRole,
            reason: 'Submitted for human review from investigation recommendation',
            timestamp: now,
          },
        ],
        isSynthetic: true,
      });
      break;
    } catch (error) {
      const isDuplicateKey = error?.code === 11000;
      const isDuplicateRecommendation =
        isDuplicateKey && error?.keyPattern?.recommendationKey !== undefined;
      if (isDuplicateRecommendation) {
        throw new AppError(
          'An approval request already exists for this recommendation.',
          409,
          'DUPLICATE_APPROVAL_REQUEST'
        );
      }
      if (!isDuplicateKey || attempt === 2) {
        throw error;
      }
    }
  }

  const createdObj = created.toObject();
  const syncedInvestigation = await syncInvestigationDecisionStatus({
    investigationId: createdObj.investigationId,
    triggeredApproval: createdObj,
    actor,
    summary: 'Recommendation submitted for human review',
  });

  await recordAuditEvent({
    category: 'APPROVAL',
    eventType: 'APPROVAL_REQUESTED',
    outcome: 'SUCCESS',
    actor,
    targetType: 'ApprovalRequest',
    targetId: created.approvalId,
    investigationId: created.investigationId,
    incidentId: created.incidentId,
    batchId: created.batchId,
    summary: `Approval request ${created.approvalId} (${created.actionType}) created for batch ${created.batchId} by ${actorSnap.actorName}.`,
    metadata: {
      actionType: created.actionType,
      riskLevel: created.riskLevel,
      evidenceReferences: created.evidenceReferences,
      investigationDecisionStatus: syncedInvestigation?.humanDecisionStatus || 'PENDING_APPROVAL',
    },
  });

  scheduleGovernanceSheetSync({
    reason: 'APPROVAL_REQUESTED',
    entityType: 'ApprovalRequest',
    entityId: created.approvalId,
  });

  return createdObj;
}

export async function listApprovals({
  status,
  batchId,
  investigationId,
  incidentId,
  actionType,
  riskLevel,
  limit = 100,
} = {}) {
  const filter = {};
  if (status) filter.status = status;
  if (batchId) filter.batchId = batchId;
  if (investigationId) filter.investigationId = investigationId;
  if (incidentId) filter.incidentId = incidentId;
  if (actionType) filter.actionType = actionType;
  if (riskLevel) filter.riskLevel = riskLevel;

  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 200);

  return ApprovalRequest.find(filter)
    .sort({ requestedAt: -1, createdAt: -1 })
    .limit(safeLimit)
    .lean();
}

export async function getApprovalById(approvalId) {
  const approval = await ApprovalRequest.findOne({ approvalId }).lean();
  if (!approval) {
    throw new AppError(
      `Approval request '${approvalId}' was not found.`,
      404,
      'APPROVAL_NOT_FOUND'
    );
  }
  return approval;
}

export async function approveRequest({ approvalId, actor, notes = '' }) {
  const now = new Date();
  const actorSnap = actorSnapshot(actor);
  const trimmedNotes = String(notes || '').trim();

  const updated = await ApprovalRequest.findOneAndUpdate(
    { approvalId, status: 'PENDING' },
    {
      $set: {
        status: 'APPROVED',
        decisionAt: now,
        decisionBy: actorSnap,
        decisionNotes: trimmedNotes,
      },
      $push: {
        decisionHistory: {
          event: 'APPROVAL_APPROVED',
          statusFrom: 'PENDING',
          statusTo: 'APPROVED',
          actorId: actorSnap.actorId,
          actorName: actorSnap.actorName,
          actorRole: actorSnap.actorRole,
          reason: trimmedNotes || 'Approved by authorized human operator',
          timestamp: now,
        },
      },
    },
    { new: true }
  ).lean();

  if (!updated) {
    const existing = await ApprovalRequest.findOne({ approvalId }).lean();
    if (!existing) {
      throw new AppError(
        `Approval request '${approvalId}' was not found.`,
        404,
        'APPROVAL_NOT_FOUND'
      );
    }
    throw new AppError(
      `Cannot approve request '${approvalId}' from status '${existing.status}'. Only PENDING requests can be approved.`,
      409,
      'INVALID_STATUS_TRANSITION',
      { currentStatus: existing.status, expectedStatus: 'PENDING' }
    );
  }

  const syncedInvestigation = await syncInvestigationDecisionStatus({
    investigationId: updated.investigationId,
    triggeredApproval: updated,
    actor,
    summary: trimmedNotes || `Approved ${updated.actionType} by ${actorSnap.actorName}`,
  });

  await recordAuditEvent({
    category: 'APPROVAL',
    eventType: 'APPROVAL_APPROVED',
    outcome: 'SUCCESS',
    actor,
    targetType: 'ApprovalRequest',
    targetId: updated.approvalId,
    investigationId: updated.investigationId,
    incidentId: updated.incidentId,
    batchId: updated.batchId,
    summary: `Approval request ${updated.approvalId} (${updated.actionType}) approved by ${actorSnap.actorName} (${actorSnap.actorRole}).`,
    metadata: {
      decisionNotes: trimmedNotes,
      evidenceReferences: updated.evidenceReferences,
      investigationDecisionStatus: syncedInvestigation?.humanDecisionStatus || 'APPROVED',
    },
  });

  scheduleGovernanceSheetSync({
    reason: 'APPROVAL_APPROVED',
    entityType: 'ApprovalRequest',
    entityId: updated.approvalId,
  });

  return updated;
}

export async function rejectRequest({ approvalId, actor, reason }) {
  const trimmedReason = String(reason || '').trim();
  if (!trimmedReason) {
    throw new AppError(
      'A non-empty rejection reason is required.',
      400,
      'REJECTION_REASON_REQUIRED'
    );
  }

  const now = new Date();
  const actorSnap = actorSnapshot(actor);

  const updated = await ApprovalRequest.findOneAndUpdate(
    { approvalId, status: 'PENDING' },
    {
      $set: {
        status: 'REJECTED',
        decisionAt: now,
        decisionBy: actorSnap,
        rejectionReason: trimmedReason,
      },
      $push: {
        decisionHistory: {
          event: 'APPROVAL_REJECTED',
          statusFrom: 'PENDING',
          statusTo: 'REJECTED',
          actorId: actorSnap.actorId,
          actorName: actorSnap.actorName,
          actorRole: actorSnap.actorRole,
          reason: trimmedReason,
          timestamp: now,
        },
      },
    },
    { new: true }
  ).lean();

  if (!updated) {
    const existing = await ApprovalRequest.findOne({ approvalId }).lean();
    if (!existing) {
      throw new AppError(
        `Approval request '${approvalId}' was not found.`,
        404,
        'APPROVAL_NOT_FOUND'
      );
    }
    throw new AppError(
      `Cannot reject request '${approvalId}' from status '${existing.status}'. Only PENDING requests can be rejected.`,
      409,
      'INVALID_STATUS_TRANSITION',
      { currentStatus: existing.status, expectedStatus: 'PENDING' }
    );
  }

  const syncedInvestigation = await syncInvestigationDecisionStatus({
    investigationId: updated.investigationId,
    triggeredApproval: updated,
    actor,
    summary: trimmedReason,
  });

  await recordAuditEvent({
    category: 'APPROVAL',
    eventType: 'APPROVAL_REJECTED',
    outcome: 'SUCCESS',
    actor,
    targetType: 'ApprovalRequest',
    targetId: updated.approvalId,
    investigationId: updated.investigationId,
    incidentId: updated.incidentId,
    batchId: updated.batchId,
    summary: `Approval request ${updated.approvalId} (${updated.actionType}) rejected by ${actorSnap.actorName}: ${trimmedReason}`,
    metadata: {
      rejectionReason: trimmedReason,
      investigationDecisionStatus: syncedInvestigation?.humanDecisionStatus || 'REJECTED',
    },
  });

  scheduleGovernanceSheetSync({
    reason: 'APPROVAL_REJECTED',
    entityType: 'ApprovalRequest',
    entityId: updated.approvalId,
  });

  return updated;
}

export async function executeApprovedRequest({ approvalId, actor, executor = executeApprovedSyntheticAction }) {
  const locked = await ApprovalRequest.findOneAndUpdate(
    { approvalId, status: 'APPROVED', executionLockAt: null },
    { $set: { executionLockAt: new Date() } },
    { new: true }
  ).lean();

  if (!locked) {
    const existing = await ApprovalRequest.findOne({ approvalId }).lean();
    if (!existing) {
      throw new AppError(
        `Approval request '${approvalId}' was not found.`,
        404,
        'APPROVAL_NOT_FOUND'
      );
    }
    if (existing.status === 'EXECUTED') {
      throw new AppError(
        `Approval request '${approvalId}' has already been executed and cannot be re-executed.`,
        409,
        'DUPLICATE_EXECUTION',
        { executedAt: existing.executedAt, executionResult: existing.executionResult }
      );
    }
    if (existing.status === 'APPROVED' && existing.executionLockAt) {
      throw new AppError(
        `Approval request '${approvalId}' execution is already in progress.`,
        409,
        'EXECUTION_IN_PROGRESS'
      );
    }
    throw new AppError(
      `Cannot execute approval request '${approvalId}' in status '${existing.status}'. Explicit human approval (APPROVED) is required prior to execution.`,
      409,
      'EXECUTION_NOT_PERMITTED',
      { currentStatus: existing.status, requiredStatus: 'APPROVED' }
    );
  }

  const actorSnap = actorSnapshot(actor);
  const completedAt = new Date();

  try {
    const executionResult = await executor({ approval: locked, actor });

    const updated = await ApprovalRequest.findOneAndUpdate(
      { approvalId, status: 'APPROVED' },
      {
        $set: {
          status: 'EXECUTED',
          executedAt: completedAt,
          executedBy: actorSnap,
          executionLockAt: null,
          executionResult,
        },
        $push: {
          decisionHistory: {
            event: 'APPROVAL_EXECUTED',
            statusFrom: 'APPROVED',
            statusTo: 'EXECUTED',
            actorId: actorSnap.actorId,
            actorName: actorSnap.actorName,
            actorRole: actorSnap.actorRole,
            reason: executionResult.summary,
            timestamp: completedAt,
          },
        },
      },
      { new: true }
    ).lean();

    const syncedInvestigation = await syncInvestigationDecisionStatus({
      investigationId: updated.investigationId,
      triggeredApproval: updated,
      actor,
      summary: executionResult.summary,
    });

    await recordAuditEvent({
      category: 'ACTION_EXECUTION',
      eventType: 'APPROVAL_EXECUTED',
      outcome: 'SUCCESS',
      actor,
      targetType: 'ApprovalRequest',
      targetId: updated.approvalId,
      investigationId: updated.investigationId,
      incidentId: updated.incidentId,
      batchId: updated.batchId,
      summary: executionResult.summary,
      metadata: {
        actionType: updated.actionType,
        executionResult,
        investigationDecisionStatus: syncedInvestigation?.humanDecisionStatus || 'EXECUTED',
      },
    });

    scheduleGovernanceSheetSync({
      reason: 'APPROVAL_EXECUTED',
      entityType: 'ApprovalRequest',
      entityId: updated.approvalId,
    });

    return updated;
  } catch (error) {
    const failureResult = {
      success: false,
      actionType: locked.actionType,
      summary: `Synthetic execution failed for ${locked.actionType}: ${error.message}`,
      affectedCollection: null,
      affectedRecordIds: [],
      details: error.details || {},
      errorCode: error.code || 'EXECUTION_FAILED',
      errorMessage: error.message,
    };

    const failedUpdated = await ApprovalRequest.findOneAndUpdate(
      { approvalId, status: 'APPROVED' },
      {
        $set: {
          status: 'EXECUTION_FAILED',
          executedAt: completedAt,
          executedBy: actorSnap,
          executionLockAt: null,
          executionResult: failureResult,
        },
        $push: {
          decisionHistory: {
            event: 'APPROVAL_EXECUTION_FAILED',
            statusFrom: 'APPROVED',
            statusTo: 'EXECUTION_FAILED',
            actorId: actorSnap.actorId,
            actorName: actorSnap.actorName,
            actorRole: actorSnap.actorRole,
            reason: error.message,
            timestamp: completedAt,
          },
        },
      },
      { new: true }
    ).lean();

    const syncedInvestigation = await syncInvestigationDecisionStatus({
      investigationId: locked.investigationId,
      triggeredApproval: failedUpdated,
      actor,
      summary: failureResult.summary,
    });

    await recordAuditEvent({
      category: 'ACTION_EXECUTION',
      eventType: 'APPROVAL_EXECUTION_FAILED',
      outcome: 'FAILED',
      actor,
      targetType: 'ApprovalRequest',
      targetId: locked.approvalId,
      investigationId: locked.investigationId,
      incidentId: locked.incidentId,
      batchId: locked.batchId,
      summary: failureResult.summary,
      metadata: {
        actionType: locked.actionType,
        errorCode: failureResult.errorCode,
        errorMessage: failureResult.errorMessage,
        investigationDecisionStatus: syncedInvestigation?.humanDecisionStatus || 'EXECUTION_FAILED',
      },
    });

    scheduleGovernanceSheetSync({
      reason: 'APPROVAL_EXECUTION_FAILED',
      entityType: 'ApprovalRequest',
      entityId: locked.approvalId,
    });

    throw error;
  }
}
