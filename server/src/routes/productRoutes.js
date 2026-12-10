import { Router } from 'express';
import { z } from 'zod';
import { getProducts } from '../controllers/productController.js';
import { validateRequest } from '../middleware/validateRequest.js';

const router = Router();

const listProductsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  category: z.string().trim().max(120).optional(),
  manufacturerId: z.string().trim().max(60).optional(),
});

router.get('/', validateRequest({ query: listProductsQuerySchema }), getProducts);

export default router;
