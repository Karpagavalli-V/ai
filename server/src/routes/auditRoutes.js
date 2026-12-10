import { Router } from 'express';
import { z } from 'zod';
import { ALL_ROLES } from '../config/operators.js';
import {
  getAuditLogByIdHandler,
  listAuditLogsHandler,
  rejectAuditMutationHandler,
} from '../controllers/auditController.js';
import { authenticateSession, requireRole } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  AUDIT_CATEGORIES,
  AUDIT_EVENT_TYPES,
  AUDIT_OUTCOMES,
} from '../models/index.js';

const router = Router();

const optionalNonEmptyString = (maxLen = 120) =>
  z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    z.string().trim().min(1).max(maxLen).optional()
  );

const optionalDateString = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
  z
    .string()
    .trim()
    .refine((val) => !Number.isNaN(Date.parse(val)), {
      message: 'Must be a valid ISO date or datetime string',
    })
    .optional()
);

const listAuditQuerySchema = z.object({
  category: z.preprocess(
    (val) => (val === '' ? undefined : val),
    z.enum(AUDIT_CATEGORIES).optional()
  ),
  eventType: z.preprocess(
    (val) => (val === '' ? undefined : val),
    z.enum(AUDIT_EVENT_TYPES).optional()
  ),
  outcome: z.preprocess(
    (val) => (val === '' ? undefined : val),
    z.enum(AUDIT_OUTCOMES).optional()
  ),
  actor: optionalNonEmptyString(120),
  investigationId: optionalNonEmptyString(80),
  batchId: optionalNonEmptyString(80),
  targetId: optionalNonEmptyString(80),
  search: optionalNonEmptyString(120),
  startDate: optionalDateString,
  endDate: optionalDateString,
  from: optionalDateString,
  to: optionalDateString,
  page: z.coerce.number().int().min(1).max(10000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  sortBy: z.enum(['timestamp', 'category', 'eventType', 'outcome']).optional().default('timestamp'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

const auditIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(80),
});

router.use(authenticateSession);

router.get(
  '/',
  requireRole(ALL_ROLES),
  validateRequest({ query: listAuditQuerySchema }),
  listAuditLogsHandler
);

router.get(
  '/:id',
  requireRole(ALL_ROLES),
  validateRequest({ params: auditIdParamsSchema }),
  getAuditLogByIdHandler
);

// Explicit block on creating, editing, or deleting audit records through the API.
router.post('/', requireRole(ALL_ROLES), rejectAuditMutationHandler);
router.put('/', requireRole(ALL_ROLES), rejectAuditMutationHandler);
router.patch('/', requireRole(ALL_ROLES), rejectAuditMutationHandler);
router.delete('/', requireRole(ALL_ROLES), rejectAuditMutationHandler);
router.post('/:id', requireRole(ALL_ROLES), rejectAuditMutationHandler);
router.put('/:id', requireRole(ALL_ROLES), rejectAuditMutationHandler);
router.patch('/:id', requireRole(ALL_ROLES), rejectAuditMutationHandler);
router.delete('/:id', requireRole(ALL_ROLES), rejectAuditMutationHandler);

export default router;
