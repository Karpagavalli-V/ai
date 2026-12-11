import { Router } from 'express';
import healthRoutes from './healthRoutes.js';
import authRoutes from './authRoutes.js';
import productRoutes from './productRoutes.js';
import batchRoutes from './batchRoutes.js';
import incidentRoutes from './incidentRoutes.js';
import investigationRoutes from './investigationRoutes.js';
import approvalRoutes from './approvalRoutes.js';
import auditRoutes from './auditRoutes.js';
import sheetRoutes from './sheetRoutes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/products', productRoutes);
router.use('/batches', batchRoutes);
router.use('/incidents', incidentRoutes);
router.use('/investigations', investigationRoutes);
router.use('/approvals', approvalRoutes);
router.use('/audit-logs', auditRoutes);
router.use('/sheets', sheetRoutes);

export default router;
