import mongoose from 'mongoose';

export const AUDIT_CATEGORIES = ['APPROVAL', 'ACTION_EXECUTION', 'SECURITY'];

export const AUDIT_EVENT_TYPES = [
  'APPROVAL_REQUESTED',
  'APPROVAL_APPROVED',
  'APPROVAL_REJECTED',
  'APPROVAL_EXECUTED',
  'APPROVAL_EXECUTION_FAILED',
  'UNAUTHORIZED_APPROVAL_ATTEMPT',
];

export const AUDIT_OUTCOMES = ['SUCCESS', 'DENIED', 'FAILED'];

const auditLogSchema = new mongoose.Schema(
  {
    auditId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    category: {
      type: String,
      enum: AUDIT_CATEGORIES,
      required: true,
      index: true,
    },
    eventType: {
      type: String,
      enum: AUDIT_EVENT_TYPES,
      required: true,
      index: true,
    },
    outcome: {
      type: String,
      enum: AUDIT_OUTCOMES,
      required: true,
      index: true,
    },
    actor: {
      actorId: { type: String, required: true, trim: true },
      actorName: { type: String, required: true, trim: true },
      actorRole: { type: String, required: true, trim: true },
      actorEmail: { type: String, trim: true, default: '' },
    },
    targetType: {
      type: String,
      required: true,
      trim: true,
    },
    targetId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    investigationId: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },
    incidentId: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },
    batchId: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },
    summary: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    isSynthetic: {
      type: Boolean,
      required: true,
      default: true,
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

auditLogSchema.index({ timestamp: -1, category: 1 });

function createImmutabilityError(message) {
  const err = new Error(message);
  err.name = 'AuditLogImmutabilityError';
  err.code = 'AUDIT_LOG_IMMUTABLE';
  err.statusCode = 403;
  return err;
}

// Application-level append-only enforcement: block document updates and deletes through Mongoose.
auditLogSchema.pre('save', function preventAuditMutation(next) {
  if (!this.isNew) {
    return next(createImmutabilityError('Audit log records are append-only and cannot be modified.'));
  }
  return next();
});

const BLOCKED_UPDATE_METHODS = [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
];

for (const hook of BLOCKED_UPDATE_METHODS) {
  auditLogSchema.pre(hook, function preventAuditUpdate(next) {
    next(createImmutabilityError(`Audit log records cannot be updated (${hook}).`));
  });
}

const BLOCKED_DELETE_METHODS = [
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
  'findByIdAndDelete',
];

for (const hook of BLOCKED_DELETE_METHODS) {
  auditLogSchema.pre(hook, function preventAuditDelete(next) {
    next(createImmutabilityError(`Audit log records cannot be deleted (${hook}).`));
  });
}

export const AuditLog = mongoose.model('AuditLog', auditLogSchema);
