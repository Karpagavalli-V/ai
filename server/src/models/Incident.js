import mongoose from 'mongoose';

export const INCIDENT_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export const INCIDENT_STATUSES = [
  'OPEN',
  'INVESTIGATING',
  'PENDING_APPROVAL',
  'RESOLVED',
  'CLOSED',
];

const incidentSchema = new mongoose.Schema(
  {
    incidentId: {
      type: String,
      required: [true, 'incidentId is required'],
      unique: true,
      trim: true,
      uppercase: true,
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
      required: [true, 'batchRef is required'],
      index: true,
    },
    incidentType: {
      type: String,
      required: [true, 'incidentType is required'],
      trim: true,
      minlength: [2, 'incidentType must be at least 2 characters'],
      maxlength: [120, 'incidentType cannot exceed 120 characters'],
    },
    description: {
      type: String,
      required: [true, 'description is required'],
      trim: true,
      minlength: [10, 'description must be at least 10 characters'],
      maxlength: [2000, 'description cannot exceed 2000 characters'],
    },
    severity: {
      type: String,
      required: [true, 'severity is required'],
      enum: {
        values: INCIDENT_SEVERITIES,
        message: 'severity `{VALUE}` is not valid',
      },
      index: true,
    },
    status: {
      type: String,
      required: [true, 'status is required'],
      enum: {
        values: INCIDENT_STATUSES,
        message: 'status `{VALUE}` is not valid',
      },
      default: 'OPEN',
      index: true,
    },
    reportedBy: {
      type: String,
      trim: true,
      default: 'QA Operations (Synthetic)',
    },
    isSynthetic: {
      type: Boolean,
      default: true,
      required: true,
    },
    syntheticNote: {
      type: String,
      default: 'SYNTHETIC DEMONSTRATION RECORD — FOR HACKATHON TESTING ONLY',
      trim: true,
    },
  },
  {
    timestamps: true,
    collection: 'incidents',
  }
);

incidentSchema.index({ batchId: 1, status: 1 });
incidentSchema.index({ severity: 1, createdAt: -1 });

export const Incident = mongoose.model('Incident', incidentSchema);
