import mongoose from 'mongoose';

export const INVESTIGATION_STATUSES = [
  'PENDING',
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'INSUFFICIENT_EVIDENCE',
  'MAX_ITERATIONS_REACHED',
  'TIMED_OUT',
];

export const INVESTIGATION_DECISION_STATUSES = [
  'NOT_SUBMITTED',
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'EXECUTED',
  'EXECUTION_FAILED',
];

const humanDecisionActorSchema = new mongoose.Schema(
  {
    actorId: { type: String, trim: true, required: true },
    actorName: { type: String, trim: true, required: true },
    actorRole: { type: String, trim: true, required: true },
  },
  { _id: false }
);

const toolCallRecordSchema = new mongoose.Schema(
  {
    callId: { type: String, required: true },
    iteration: { type: Number, required: true },
    toolName: { type: String, required: true },
    arguments: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ['SUCCESS', 'ERROR', 'BLOCKED_DUPLICATE', 'BLOCKED_UNAUTHORIZED', 'VALIDATION_ERROR'],
      required: true,
    },
    durationMs: { type: Number, default: 0 },
    output: { type: mongoose.Schema.Types.Mixed, default: null },
    error: { type: String, default: null },
    evidenceReferences: { type: [String], default: [] },
    executedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const investigationErrorSchema = new mongoose.Schema(
  {
    stage: { type: String, required: true },
    code: { type: String, required: true },
    message: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const resumeEntrySchema = new mongoose.Schema(
  {
    resumedAt: { type: Date, default: Date.now },
    instruction: { type: String, default: '' },
    previousStatus: { type: String, default: '' },
  },
  { _id: false }
);

const investigationSchema = new mongoose.Schema(
  {
    investigationId: {
      type: String,
      required: [true, 'investigationId is required'],
      unique: true,
      trim: true,
      uppercase: true,
    },
    incidentId: {
      type: String,
      trim: true,
      uppercase: true,
      default: null,
      index: true,
    },
    incidentRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      default: null,
      index: true,
    },
    batchId: {
      type: String,
      required: [true, 'batchId is required'],
      trim: true,
      uppercase: true,
      index: true,
    },
    batchRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      default: null,
      index: true,
    },
    userRequest: {
      type: String,
      required: [true, 'userRequest is required'],
      trim: true,
    },
    agentStatus: {
      type: String,
      required: true,
      enum: {
        values: INVESTIGATION_STATUSES,
        message: 'agentStatus `{VALUE}` is not valid',
      },
      default: 'PENDING',
      index: true,
    },
    humanDecisionStatus: {
      type: String,
      enum: {
        values: INVESTIGATION_DECISION_STATUSES,
        message: 'humanDecisionStatus `{VALUE}` is not valid',
      },
      default: 'NOT_SUBMITTED',
      index: true,
    },
    latestApprovalId: {
      type: String,
      trim: true,
      default: null,
    },
    humanDecisionAt: {
      type: Date,
      default: null,
    },
    humanDecisionBy: {
      type: humanDecisionActorSchema,
      default: null,
    },
    humanDecisionSummary: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    model: {
      type: String,
      trim: true,
      default: 'gpt-6.2-astra',
    },
    executionMode: {
      type: String,
      enum: ['agent', 'deterministic'],
      default: 'agent',
      index: true,
    },
    selectedTools: {
      type: [String],
      default: [],
    },
    toolCalls: {
      type: [toolCallRecordSchema],
      default: [],
    },
    findings: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    finalReport: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    iterationCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxIterations: {
      type: Number,
      default: 8,
      min: 1,
    },
    startedAt: {
      type: Date,
      default: Date.now,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    errors: {
      type: [investigationErrorSchema],
      default: [],
    },
    stoppingReason: {
      type: String,
      trim: true,
      default: '',
    },
    conversationMessages: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
      select: false,
    },
    resumeHistory: {
      type: [resumeEntrySchema],
      default: [],
    },
    isSynthetic: {
      type: Boolean,
      default: true,
      required: true,
    },
  },
  {
    timestamps: true,
    collection: 'investigations',
    suppressReservedKeysWarning: true,
  }
);

investigationSchema.index({ createdAt: -1 });
investigationSchema.index({ batchId: 1, createdAt: -1 });

export const Investigation = mongoose.model('Investigation', investigationSchema);
