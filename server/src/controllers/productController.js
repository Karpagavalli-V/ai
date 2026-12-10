import { asyncHandler } from '../middleware/errorHandler.js';
import { listProducts } from '../services/productService.js';

export const getProducts = asyncHandler(async (req, res) => {
  const { search, category, manufacturerId } = req.query;
  const products = await listProducts({ search, category, manufacturerId });

  res.status(200).json({
    success: true,
    count: products.length,
    data: products,
  });
});
