import { Router } from 'express';
import healthRoutes from './healthRoutes.js';
import productRoutes from './productRoutes.js';
import batchRoutes from './batchRoutes.js';
import incidentRoutes from './incidentRoutes.js';
import investigationRoutes from './investigationRoutes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/products', productRoutes);
router.use('/batches', batchRoutes);
router.use('/incidents', incidentRoutes);
router.use('/investigations', investigationRoutes);

export default router;
