import mongoose from 'mongoose';

export const APPROVAL_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'EXECUTED',
  'EXECUTION_FAILED',
];

export const APPROVAL_ACTION_TYPES = [
  'PLACE_BATCH_HOLD',
  'QUARANTINE_BATCH',
  'CREATE_QUALITY_VERIFICATION_TASK',
  'CREATE_SHIPMENT_RECONCILIATION_TASK',
];

export const APPROVAL_RISK_LEVELS = ['IMMEDIATE', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

const actorSnapshotSchema = new mongoose.Schema(
  {
    actorId: { type: String, required: true, trim: true },
    actorName: { type: String, required: true, trim: true },
    actorRole: { type: String, required: true, trim: true },
    actorEmail: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const decisionHistoryEntrySchema = new mongoose.Schema(
  {
    event: { type: String, required: true, trim: true },
    statusFrom: { type: String, trim: true, default: null },
    statusTo: { type: String, required: true, trim: true },
    actorId: { type: String, required: true, trim: true },
    actorName: { type: String, required: true, trim: true },
    actorRole: { type: String, required: true, trim: true },
    reason: { type: String, trim: true, default: '' },
    timestamp: { type: Date, required: true, default: Date.now },
  },
  { _id: false }
);

const executionResultSchema = new mongoose.Schema(
  {
    success: { type: Boolean, required: true },
    actionType: { type: String, required: true, trim: true },
    summary: { type: String, required: true, trim: true },
    affectedCollection: { type: String, trim: true, default: null },
    affectedRecordIds: [{ type: String, trim: true }],
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
    errorCode: { type: String, trim: true, default: null },
    errorMessage: { type: String, trim: true, default: null },
  },
  { _id: false }
);

const approvalRequestSchema = new mongoose.Schema(
  {
    approvalId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    investigationId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    investigationRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Investigation',
      required: true,
    },
    incidentId: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },
    incidentRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      default: null,
    },
    batchId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    batchRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      required: true,
    },
    recommendationIndex: {
      type: Number,
      default: null,
    },
    recommendationKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    recommendationTitle: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },
    recommendationDescription: {
      type: String,
      trim: true,
      default: '',
      maxlength: 2000,
    },
    actionType: {
      type: String,
      enum: APPROVAL_ACTION_TYPES,
      required: true,
      index: true,
    },
    actionPayload: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    riskLevel: {
      type: String,
      enum: APPROVAL_RISK_LEVELS,
      default: 'HIGH',
      index: true,
    },
    evidenceReferences: [{ type: String, trim: true }],
    status: {
      type: String,
      enum: APPROVAL_STATUSES,
      required: true,
      default: 'PENDING',
      index: true,
    },
    requestedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    requestedBy: {
      type: actorSnapshotSchema,
      required: true,
    },
    decisionAt: {
      type: Date,
      default: null,
    },
    decisionBy: {
      type: actorSnapshotSchema,
      default: null,
    },
    decisionNotes: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000,
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000,
    },
    executedAt: {
      type: Date,
      default: null,
    },
    executedBy: {
      type: actorSnapshotSchema,
      default: null,
    },
    executionLockAt: {
      type: Date,
      default: null,
    },
    executionResult: {
      type: executionResultSchema,
      default: null,
    },
    decisionHistory: {
      type: [decisionHistoryEntrySchema],
      default: [],
    },
    isSynthetic: {
      type: Boolean,
      required: true,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

approvalRequestSchema.index({ status: 1, requestedAt: -1 });
approvalRequestSchema.index({ batchId: 1, status: 1 });
approvalRequestSchema.index({ investigationId: 1, requestedAt: -1 });

export const ApprovalRequest = mongoose.model('ApprovalRequest', approvalRequestSchema);
