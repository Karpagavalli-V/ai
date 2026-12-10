import { Batch, Product } from '../models/index.js';
import { buildCaseInsensitiveRegex } from './queryHelpers.js';

export async function listProducts({ search, category, manufacturerId } = {}) {
  const filter = {};

  if (category && category !== 'ALL') {
    filter.category = category.trim();
  }

  if (manufacturerId) {
    filter.manufacturerId = manufacturerId.trim().toUpperCase();
  }

  if (search && search.trim()) {
    const regex = buildCaseInsensitiveRegex(search);
    filter.$or = [
      { productId: regex },
      { productName: regex },
      { manufacturerName: regex },
      { gtin: regex },
      { category: regex },
    ];
  }

  const [products, batchCounts] = await Promise.all([
    Product.find(filter).sort({ productId: 1 }).lean(),
    Batch.aggregate([
      {
        $group: {
          _id: '$productId',
          batchCount: { $sum: 1 },
          totalUnits: { $sum: '$productionQuantity' },
        },
      },
    ]),
  ]);

  const countMap = new Map(batchCounts.map((item) => [item._id, item]));

  return products.map((product) => {
    const stats = countMap.get(product.productId);
    return {
      ...product,
      batchCount: stats?.batchCount || 0,
      totalProductionUnits: stats?.totalUnits || 0,
    };
  });
}
