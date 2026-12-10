import crypto from 'node:crypto';
import { AppError } from '../middleware/errorHandler.js';
import {
  APPROVAL_ACTION_TYPES,
  Batch,
  Document,
  Incident,
  SupplyChainEvent,
} from '../models/index.js';

export const ALLOWED_ACTION_CATALOG = Object.freeze({
  PLACE_BATCH_HOLD: {
    actionType: 'PLACE_BATCH_HOLD',
    label: 'Place Synthetic Batch Hold',
    description:
      'Sets synthetic batch status to HOLD, logs a discrepancy flag supply-chain event, and transitions open linked incidents to PENDING_APPROVAL.',
    supportedModels: ['Batch', 'SupplyChainEvent', 'Incident'],
    requiresHumanApproval: true,
    isSyntheticOnly: true,
  },
  QUARANTINE_BATCH: {
    actionType: 'QUARANTINE_BATCH',
    label: 'Quarantine Synthetic Batch',
    description:
      'Sets synthetic batch status to QUARANTINED, logs a QUARANTINE_PLACED supply-chain event, and transitions open linked incidents to PENDING_APPROVAL.',
    supportedModels: ['Batch', 'SupplyChainEvent', 'Incident'],
    requiresHumanApproval: true,
    isSyntheticOnly: true,
  },
  CREATE_QUALITY_VERIFICATION_TASK: {
    actionType: 'CREATE_QUALITY_VERIFICATION_TASK',
    label: 'Create Quality Verification Task',
    description:
      'Creates a synthetic PENDING inspection document placeholder and logs a QUALITY_INSPECTION task event for human QA follow-up.',
    supportedModels: ['Document', 'SupplyChainEvent'],
    requiresHumanApproval: true,
    isSyntheticOnly: true,
  },
  CREATE_SHIPMENT_RECONCILIATION_TASK: {
    actionType: 'CREATE_SHIPMENT_RECONCILIATION_TASK',
    label: 'Create Shipment Reconciliation Task',
    description:
      'Creates a synthetic PENDING shipment manifest reconciliation document and logs a DISCREPANCY_FLAGGED logistics audit event.',
    supportedModels: ['Document', 'SupplyChainEvent'],
    requiresHumanApproval: true,
    isSyntheticOnly: true,
  },
});

export const DISALLOWED_REAL_WORLD_LIMITATIONS = Object.freeze([
  'No real-world physical quarantine, warehouse lock, or recall execution',
  'No external distributor/retailer emails, SMS, webhooks, or regulatory submissions',
  'No live ERP shipment cancellation or financial chargebacks',
]);

function generateSyntheticId(prefix) {
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${prefix}-${suffix}`;
}

async function moveLinkedIncidentToPendingApproval(incidentId) {
  if (!incidentId) return null;
  const incident = await Incident.findOne({ incidentId });
  if (!incident) return null;
  if (incident.status === 'OPEN' || incident.status === 'INVESTIGATING') {
    incident.status = 'PENDING_APPROVAL';
    await incident.save();
    return incident.incidentId;
  }
  return null;
}

export async function executeApprovedSyntheticAction({ approval, actor }) {
  if (!APPROVAL_ACTION_TYPES.includes(approval.actionType)) {
    throw new AppError(
      `Action type '${approval.actionType}' is not in the Phase 3 synthetic allowlist.`,
      400,
      'INVALID_ACTION_TYPE',
      { allowedActionTypes: APPROVAL_ACTION_TYPES }
    );
  }

  const batch = await Batch.findOne({ batchId: approval.batchId });
  if (!batch) {
    throw new AppError(
      `Cannot execute synthetic action: batch '${approval.batchId}' was not found.`,
      404,
      'BATCH_NOT_FOUND'
    );
  }

  const now = new Date();
  const affectedRecordIds = [];

  if (approval.actionType === 'PLACE_BATCH_HOLD') {
    const previousStatus = batch.currentStatus;
    batch.currentStatus = 'HOLD';
    await batch.save();
    affectedRecordIds.push(batch.batchId);

    const eventId = generateSyntheticId('EVT-HLD');
    await SupplyChainEvent.create({
      eventId,
      batchId: batch.batchId,
      batchRef: batch._id,
      eventType: 'DISCREPANCY_FLAGGED',
      location: 'RecallPilot Approval Operations Desk (Synthetic)',
      organizationName: `Approved by ${actor.name} (${actor.role})`,
      timestamp: now,
      quantity: batch.productionQuantity,
      referenceId: approval.approvalId,
      notes: `SYNTHETIC DEMO ACTION [${approval.approvalId}]: Batch placed on HOLD (was ${previousStatus}). Recommendation: ${approval.recommendationTitle}`,
      isSynthetic: true,
    });
    affectedRecordIds.push(eventId);

    const updatedIncidentId = await moveLinkedIncidentToPendingApproval(approval.incidentId);
    if (updatedIncidentId) {
      affectedRecordIds.push(updatedIncidentId);
    }

    return {
      success: true,
      actionType: approval.actionType,
      summary: `Synthetic batch ${batch.batchId} status updated from ${previousStatus} to HOLD; audit event ${eventId} recorded.`,
      affectedCollection: 'batches',
      affectedRecordIds,
      details: {
        isSyntheticDemoOnly: true,
        batchId: batch.batchId,
        previousBatchStatus: previousStatus,
        newBatchStatus: 'HOLD',
        createdEventId: eventId,
        updatedIncidentId,
      },
      errorCode: null,
      errorMessage: null,
    };
  }

  if (approval.actionType === 'QUARANTINE_BATCH') {
    const previousStatus = batch.currentStatus;
    batch.currentStatus = 'QUARANTINED';
    await batch.save();
    affectedRecordIds.push(batch.batchId);

    const eventId = generateSyntheticId('EVT-QRN');
    await SupplyChainEvent.create({
      eventId,
      batchId: batch.batchId,
      batchRef: batch._id,
      eventType: 'QUARANTINE_PLACED',
      location: 'RecallPilot Quarantine Control (Synthetic)',
      organizationName: `Approved by ${actor.name} (${actor.role})`,
      timestamp: now,
      quantity: batch.productionQuantity,
      referenceId: approval.approvalId,
      notes: `SYNTHETIC DEMO ACTION [${approval.approvalId}]: Batch moved to QUARANTINED (was ${previousStatus}). Recommendation: ${approval.recommendationTitle}`,
      isSynthetic: true,
    });
    affectedRecordIds.push(eventId);

    const updatedIncidentId = await moveLinkedIncidentToPendingApproval(approval.incidentId);
    if (updatedIncidentId) {
      affectedRecordIds.push(updatedIncidentId);
    }

    return {
      success: true,
      actionType: approval.actionType,
      summary: `Synthetic batch ${batch.batchId} status updated from ${previousStatus} to QUARANTINED; quarantine event ${eventId} recorded.`,
      affectedCollection: 'batches',
      affectedRecordIds,
      details: {
        isSyntheticDemoOnly: true,
        batchId: batch.batchId,
        previousBatchStatus: previousStatus,
        newBatchStatus: 'QUARANTINED',
        createdEventId: eventId,
        updatedIncidentId,
      },
      errorCode: null,
      errorMessage: null,
    };
  }

  if (approval.actionType === 'CREATE_QUALITY_VERIFICATION_TASK') {
    const documentId = generateSyntheticId('DOC-QVT');
    const eventId = generateSyntheticId('EVT-QVT');

    await Document.create({
      documentId,
      batchId: batch.batchId,
      batchRef: batch._id,
      documentType: 'INSPECTION_REPORT',
      fileName: `qc-verification-${batch.batchId}-${approval.approvalId}.task.json`,
      filePath: `/synthetic-tasks/${batch.batchId}/${documentId}.json`,
      extractedData: {
        syntheticTask: true,
        taskType: 'QUALITY_VERIFICATION_TASK',
        approvalId: approval.approvalId,
        investigationId: approval.investigationId,
        requestedBy: approval.requestedBy?.actorName || null,
        approvedBy: actor.name,
        scope: approval.recommendationTitle,
        notes: approval.recommendationDescription || approval.actionPayload?.notes || '',
        createdAt: now.toISOString(),
      },
      verificationStatus: 'PENDING',
      isSynthetic: true,
    });
    affectedRecordIds.push(documentId);

    await SupplyChainEvent.create({
      eventId,
      batchId: batch.batchId,
      batchRef: batch._id,
      eventType: 'QUALITY_INSPECTION',
      location: 'Synthetic QA Verification Queue',
      organizationName: `Assigned via ${approval.approvalId}`,
      timestamp: now,
      quantity: batch.productionQuantity,
      referenceId: documentId,
      notes: `SYNTHETIC DEMO TASK [${approval.approvalId}]: Quality verification task ${documentId} opened for human QA review.`,
      isSynthetic: true,
    });
    affectedRecordIds.push(eventId);

    return {
      success: true,
      actionType: approval.actionType,
      summary: `Created synthetic pending inspection task ${documentId} and logged QUALITY_INSPECTION event ${eventId} for batch ${batch.batchId}.`,
      affectedCollection: 'documents',
      affectedRecordIds,
      details: {
        isSyntheticDemoOnly: true,
        batchId: batch.batchId,
        createdDocumentId: documentId,
        documentVerificationStatus: 'PENDING',
        createdEventId: eventId,
      },
      errorCode: null,
      errorMessage: null,
    };
  }

  if (approval.actionType === 'CREATE_SHIPMENT_RECONCILIATION_TASK') {
    const documentId = generateSyntheticId('DOC-SRT');
    const eventId = generateSyntheticId('EVT-SRT');

    await Document.create({
      documentId,
      batchId: batch.batchId,
      batchRef: batch._id,
      documentType: 'SHIPMENT_MANIFEST',
      fileName: `shipment-reconciliation-${batch.batchId}-${approval.approvalId}.task.json`,
      filePath: `/synthetic-tasks/${batch.batchId}/${documentId}.json`,
      extractedData: {
        syntheticTask: true,
        taskType: 'SHIPMENT_RECONCILIATION_TASK',
        approvalId: approval.approvalId,
        investigationId: approval.investigationId,
        requestedBy: approval.requestedBy?.actorName || null,
        approvedBy: actor.name,
        scope: approval.recommendationTitle,
        notes: approval.recommendationDescription || approval.actionPayload?.notes || '',
        createdAt: now.toISOString(),
      },
      verificationStatus: 'PENDING',
      isSynthetic: true,
    });
    affectedRecordIds.push(documentId);

    await SupplyChainEvent.create({
      eventId,
      batchId: batch.batchId,
      batchRef: batch._id,
      eventType: 'DISCREPANCY_FLAGGED',
      location: 'Synthetic Logistics Audit Desk',
      organizationName: `Assigned via ${approval.approvalId}`,
      timestamp: now,
      quantity: batch.productionQuantity,
      referenceId: documentId,
      notes: `SYNTHETIC DEMO TASK [${approval.approvalId}]: Shipment quantity reconciliation task ${documentId} opened.`,
      isSynthetic: true,
    });
    affectedRecordIds.push(eventId);

    return {
      success: true,
      actionType: approval.actionType,
      summary: `Created synthetic shipment reconciliation task ${documentId} and logged discrepancy event ${eventId} for batch ${batch.batchId}.`,
      affectedCollection: 'documents',
      affectedRecordIds,
      details: {
        isSyntheticDemoOnly: true,
        batchId: batch.batchId,
        createdDocumentId: documentId,
        documentVerificationStatus: 'PENDING',
        createdEventId: eventId,
      },
      errorCode: null,
      errorMessage: null,
    };
  }

  throw new AppError(`Unsupported action type '${approval.actionType}'.`, 400, 'INVALID_ACTION_TYPE');
}
