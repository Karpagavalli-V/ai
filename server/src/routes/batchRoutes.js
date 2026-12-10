import { Router } from 'express';
import { z } from 'zod';
import {
  getBatchDetails,
  getBatches,
  getBatchSupplyChainEvents,
} from '../controllers/batchController.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { BATCH_STATUSES } from '../models/index.js';

const router = Router();

const listBatchesQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(['ALL', ...BATCH_STATUSES]).optional(),
  productId: z.string().trim().max(60).optional(),
});

const batchIdParamsSchema = z.object({
  batchId: z.string().trim().min(2, 'batchId parameter is required').max(64),
});

router.get('/', validateRequest({ query: listBatchesQuerySchema }), getBatches);

router.get(
  '/:batchId',
  validateRequest({ params: batchIdParamsSchema }),
  getBatchDetails
);

router.get(
  '/:batchId/events',
  validateRequest({ params: batchIdParamsSchema }),
  getBatchSupplyChainEvents
);

export default router;
