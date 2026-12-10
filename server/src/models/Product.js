import mongoose from 'mongoose';

const productSchema = new mongoose.Schema(
  {
    productId: {
      type: String,
      required: [true, 'productId is required'],
      unique: true,
      trim: true,
      uppercase: true,
    },
    productName: {
      type: String,
      required: [true, 'productName is required'],
      trim: true,
      minlength: [2, 'productName must be at least 2 characters'],
      maxlength: [160, 'productName cannot exceed 160 characters'],
    },
    category: {
      type: String,
      required: [true, 'category is required'],
      trim: true,
      index: true,
    },
    manufacturerId: {
      type: String,
      required: [true, 'manufacturerId is required'],
      trim: true,
      uppercase: true,
      index: true,
    },
    manufacturerName: {
      type: String,
      required: [true, 'manufacturerName is required'],
      trim: true,
    },
    gtin: {
      type: String,
      required: [true, 'gtin is required'],
      unique: true,
      trim: true,
      match: [/^\d{8,14}$/, 'GTIN must be an 8 to 14 digit numeric string'],
    },
    description: {
      type: String,
      required: [true, 'description is required'],
      trim: true,
      maxlength: [1000, 'description cannot exceed 1000 characters'],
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
    collection: 'products',
  }
);

productSchema.index({ category: 1, manufacturerId: 1 });

export const Product = mongoose.model('Product', productSchema);
