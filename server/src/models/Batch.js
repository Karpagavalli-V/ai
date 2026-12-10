import mongoose from 'mongoose';

export const BATCH_STATUSES = [
  'RELEASED',
  'IN_TRANSIT',
  'DISTRIBUTED',
  'QUARANTINED',
  'UNDER_INVESTIGATION',
  'RECALLED',
  'HOLD',
];

const batchSchema = new mongoose.Schema(
  {
    batchId: {
      type: String,
      required: [true, 'batchId is required'],
      unique: true,
      trim: true,
      uppercase: true,
    },
    productId: {
      type: String,
      required: [true, 'productId is required'],
      trim: true,
      uppercase: true,
      index: true,
    },
    productRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'productRef is required'],
      index: true,
    },
    manufacturingDate: {
      type: Date,
      required: [true, 'manufacturingDate is required'],
    },
    expiryDate: {
      type: Date,
      required: [true, 'expiryDate is required'],
      validate: {
        validator(value) {
          return !this.manufacturingDate || value > this.manufacturingDate;
        },
        message: 'expiryDate must be later than manufacturingDate',
      },
    },
    productionQuantity: {
      type: Number,
      required: [true, 'productionQuantity is required'],
      min: [1, 'productionQuantity must be at least 1'],
    },
    unit: {
      type: String,
      trim: true,
      default: 'units',
    },
    currentStatus: {
      type: String,
      required: [true, 'currentStatus is required'],
      enum: {
        values: BATCH_STATUSES,
        message: 'currentStatus `{VALUE}` is not valid',
      },
      default: 'RELEASED',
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
    collection: 'batches',
  }
);

batchSchema.index({ productId: 1, currentStatus: 1 });

export const Batch = mongoose.model('Batch', batchSchema);
