import { z } from 'zod';
import { Batch, Product } from '../models/index.js';
import { buildCaseInsensitiveRegex } from '../services/queryHelpers.js';
import { buildToolResult } from './toolHelpers.js';

export const getProductDetailsTool = {
  name: 'getProductDetails',
  description:
    'Retrieve product master record and sibling batches using productId, GTIN barcode, or productName. Useful to identify manufacturer details, product category, and whether related batches exist.',
  inputSchema: z
    .object({
      productId: z.string().trim().min(2).max(64).optional(),
      gtin: z.string().trim().min(8).max(14).optional(),
      productName: z.string().trim().min(2).max(160).optional(),
    })
    .strict()
    .refine((data) => Boolean(data.productId || data.gtin || data.productName), {
      message: 'At least one of productId, gtin, or productName must be provided',
    }),
  jsonSchema: {
    type: 'object',
    properties: {
      productId: {
        type: 'string',
        description: 'Catalog product ID, e.g. PRD-1001.',
      },
      gtin: {
        type: 'string',
        description: '8 to 14 digit GTIN code.',
      },
      productName: {
        type: 'string',
        description: 'Partial or full product name, e.g. Organic Honey 500g.',
      },
    },
    additionalProperties: false,
  },
  async execute({ productId, gtin, productName }) {
    const filter = {};
    if (productId) {
      filter.productId = productId.trim().toUpperCase();
    } else if (gtin) {
      filter.gtin = gtin.trim();
    } else if (productName) {
      filter.productName = buildCaseInsensitiveRegex(productName);
    }

    const product = await Product.findOne(filter).lean();
    if (!product) {
      return buildToolResult({
        found: false,
        message: 'No matching product record found for the supplied identifier.',
        evidenceReferences: [],
        data: { query: { productId, gtin, productName } },
      });
    }

    const siblingBatches = await Batch.find({ productId: product.productId })
      .select('batchId currentStatus manufacturingDate expiryDate productionQuantity unit')
      .sort({ manufacturingDate: -1 })
      .lean();

    const evidenceRefs = [
      product.productId,
      product.manufacturerId,
      ...siblingBatches.map((b) => b.batchId),
    ];

    return buildToolResult({
      found: true,
      evidenceReferences: evidenceRefs,
      data: {
        productId: product.productId,
        productName: product.productName,
        category: product.category,
        manufacturerId: product.manufacturerId,
        manufacturerName: product.manufacturerName,
        gtin: product.gtin,
        description: product.description,
        isSynthetic: product.isSynthetic,
        relatedBatches: siblingBatches,
      },
    });
  },
};
