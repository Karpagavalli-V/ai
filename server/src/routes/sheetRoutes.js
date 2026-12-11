import { Router } from 'express';
import { z } from 'zod';
import { ALL_ROLES, USER_ROLES } from '../config/operators.js';
import {
  exportGovernanceTabCsvHandler,
  getGovernanceWorkbookHandler,
  syncGovernanceWebhookHandler,
} from '../controllers/sheetController.js';
import { authenticateSession, requireRole } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { GOVERNANCE_SHEET_TAB_NAMES } from '../services/sheetSyncService.js';

const router = Router();

const exportCsvQuerySchema = z.object({
  tab: z.enum(GOVERNANCE_SHEET_TAB_NAMES).optional().default('Overview'),
});

router.use(authenticateSession);

router.get('/workbook', requireRole(ALL_ROLES), getGovernanceWorkbookHandler);

router.get(
  '/export.csv',
  requireRole(ALL_ROLES),
  validateRequest({ query: exportCsvQuerySchema }),
  exportGovernanceTabCsvHandler
);

router.post(
  '/sync',
  requireRole([USER_ROLES.QA_APPROVER, USER_ROLES.QA_ANALYST]),
  syncGovernanceWebhookHandler
);

export default router;
