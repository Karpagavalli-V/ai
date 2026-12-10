import mongoose from 'mongoose';

export const EVENT_TYPES = [
  'MANUFACTURED',
  'QUALITY_INSPECTION',
  'WAREHOUSE_INTAKE',
  'SHIPMENT_DISPATCHED',
  'DISTRIBUTOR_RECEIVED',
  'RETAILER_DELIVERED',
  'QUARANTINE_PLACED',
  'DISCREPANCY_FLAGGED',
];

const supplyChainEventSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: [true, 'eventId is required'],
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
    eventType: {
      type: String,
      required: [true, 'eventType is required'],
      enum: {
        values: EVENT_TYPES,
        message: 'eventType `{VALUE}` is not valid',
      },
      index: true,
    },
    location: {
      type: String,
      required: [true, 'location is required'],
      trim: true,
    },
    organizationName: {
      type: String,
      required: [true, 'organizationName is required'],
      trim: true,
    },
    timestamp: {
      type: Date,
      required: [true, 'timestamp is required'],
      index: true,
    },
    quantity: {
      type: Number,
      required: [true, 'quantity is required'],
      min: [0, 'quantity cannot be negative'],
    },
    referenceId: {
      type: String,
      required: [true, 'referenceId is required'],
      trim: true,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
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
    collection: 'supply_chain_events',
  }
);

supplyChainEventSchema.index({ batchId: 1, timestamp: 1 });
supplyChainEventSchema.index({ referenceId: 1 });

export const SupplyChainEvent = mongoose.model('SupplyChainEvent', supplyChainEventSchema);
