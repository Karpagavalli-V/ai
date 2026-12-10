import { Router } from 'express';
import { z } from 'zod';
import { ALL_ROLES, USER_ROLES } from '../config/operators.js';
import {
  approveRequestHandler,
  createApprovalHandler,
  executeApprovalHandler,
  getActionCatalogHandler,
  getApprovalByIdHandler,
  listApprovalsHandler,
  listPendingApprovalsHandler,
  rejectRequestHandler,
} from '../controllers/approvalController.js';
import { authenticateSession, requireRole } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  APPROVAL_ACTION_TYPES,
  APPROVAL_RISK_LEVELS,
  APPROVAL_STATUSES,
} from '../models/index.js';
import { recordAuditEvent } from '../services/auditService.js';

const router = Router();

async function logUnauthorizedApprovalAttempt(req) {
  await recordAuditEvent({
    category: 'SECURITY',
    eventType: 'UNAUTHORIZED_APPROVAL_ATTEMPT',
    outcome: 'DENIED',
    actor: req.user,
    targetType: 'ApprovalRequest',
    targetId: req.params?.id || 'NEW_APPROVAL',
    batchId: req.body?.batchId || null,
    investigationId: req.body?.investigationId || null,
    summary: `Denied ${req.method} ${req.originalUrl} for role ${req.user?.role}.`,
    metadata: {
      method: req.method,
      path: req.originalUrl,
    },
  });
}

const idParamsSchema = z.object({
  id: z.string().trim().min(1),
});

const listQuerySchema = z.object({
  status: z.enum(APPROVAL_STATUSES).optional(),
  batchId: z.string().trim().min(1).optional(),
  investigationId: z.string().trim().min(1).optional(),
  incidentId: z.string().trim().min(1).optional(),
  actionType: z.enum(APPROVAL_ACTION_TYPES).optional(),
  riskLevel: z.enum(APPROVAL_RISK_LEVELS).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

const createApprovalSchema = z.object({
  investigationId: z.string().trim().min(1, 'investigationId is required'),
  batchId: z.string().trim().min(1).optional(),
  incidentId: z.string().trim().min(1).nullable().optional(),
  recommendationIndex: z.number().int().min(0).optional(),
  recommendationTitle: z
    .string()
    .trim()
    .min(3, 'recommendationTitle must be at least 3 characters')
    .max(300),
  recommendationDescription: z.string().trim().max(2000).optional().default(''),
  actionType: z.enum(APPROVAL_ACTION_TYPES, {
    errorMap: () => ({
      message: `Invalid actionType. Permitted Phase 3 actions: ${APPROVAL_ACTION_TYPES.join(', ')}`,
    }),
  }),
  actionPayload: z
    .object({
      notes: z.string().trim().max(1000).optional(),
    })
    .optional()
    .default({}),
  riskLevel: z.enum(APPROVAL_RISK_LEVELS).optional().default('HIGH'),
  evidenceReferences: z.array(z.string().trim().min(1)).max(50).optional().default([]),
});

const approveBodySchema = z.object({
  notes: z.string().trim().max(1000).optional().default(''),
});

const rejectBodySchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'A rejection reason of at least 3 characters is required.')
    .max(1000),
});

const executeBodySchema = z.object({
  confirmed: z.boolean().optional(),
});

router.use(authenticateSession);

router.get('/action-types', requireRole(ALL_ROLES), getActionCatalogHandler);

router.get(
  '/pending',
  requireRole(ALL_ROLES),
  validateRequest({ query: listQuerySchema.omit({ status: true }) }),
  listPendingApprovalsHandler
);

router.get(
  '/',
  requireRole(ALL_ROLES),
  validateRequest({ query: listQuerySchema }),
  listApprovalsHandler
);

router.get(
  '/:id',
  requireRole(ALL_ROLES),
  validateRequest({ params: idParamsSchema }),
  getApprovalByIdHandler
);

router.post(
  '/',
  requireRole([USER_ROLES.QA_ANALYST, USER_ROLES.QA_APPROVER], {
    onUnauthorized: logUnauthorizedApprovalAttempt,
  }),
  validateRequest({ body: createApprovalSchema }),
  createApprovalHandler
);

router.post(
  '/:id/approve',
  requireRole([USER_ROLES.QA_APPROVER], {
    onUnauthorized: logUnauthorizedApprovalAttempt,
  }),
  validateRequest({ params: idParamsSchema, body: approveBodySchema }),
  approveRequestHandler
);

router.post(
  '/:id/reject',
  requireRole([USER_ROLES.QA_APPROVER], {
    onUnauthorized: logUnauthorizedApprovalAttempt,
  }),
  validateRequest({ params: idParamsSchema, body: rejectBodySchema }),
  rejectRequestHandler
);

router.post(
  '/:id/execute',
  requireRole([USER_ROLES.QA_APPROVER], {
    onUnauthorized: logUnauthorizedApprovalAttempt,
  }),
  validateRequest({ params: idParamsSchema, body: executeBodySchema }),
  executeApprovalHandler
);

export default router;
