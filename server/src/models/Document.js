import mongoose from 'mongoose';

export const DOCUMENT_TYPES = [
  'QUALITY_CERTIFICATE',
  'INVOICE',
  'PACKING_SLIP',
  'LAB_REPORT',
  'SHIPMENT_MANIFEST',
  'INSPECTION_REPORT',
];

export const VERIFICATION_STATUSES = [
  'VERIFIED',
  'PENDING',
  'MISSING',
  'DISCREPANCY',
  'REJECTED',
];

const documentSchema = new mongoose.Schema(
  {
    documentId: {
      type: String,
      required: [true, 'documentId is required'],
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
    documentType: {
      type: String,
      required: [true, 'documentType is required'],
      enum: {
        values: DOCUMENT_TYPES,
        message: 'documentType `{VALUE}` is not valid',
      },
      index: true,
    },
    fileName: {
      type: String,
      required: [true, 'fileName is required'],
      trim: true,
    },
    filePath: {
      type: String,
      trim: true,
      default: '',
      validate: {
        validator(value) {
          if (this.verificationStatus === 'MISSING') {
            return true;
          }
          return typeof value === 'string' && value.trim().length > 0;
        },
        message: 'filePath is required unless verificationStatus is MISSING',
      },
    },
    extractedData: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    verificationStatus: {
      type: String,
      required: [true, 'verificationStatus is required'],
      enum: {
        values: VERIFICATION_STATUSES,
        message: 'verificationStatus `{VALUE}` is not valid',
      },
      default: 'PENDING',
      index: true,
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
    collection: 'documents',
  }
);

documentSchema.index({ batchId: 1, documentType: 1 });

export const Document = mongoose.model('Document', documentSchema);
