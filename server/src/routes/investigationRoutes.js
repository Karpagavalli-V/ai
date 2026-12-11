import { Router } from 'express';
import { z } from 'zod';
import {
  getInvestigationDetails,
  getInvestigations,
  postInvestigation,
  postResumeInvestigation,
} from '../controllers/investigationController.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { INVESTIGATION_DECISION_STATUSES, INVESTIGATION_STATUSES } from '../models/index.js';

const router = Router();

const createInvestigationBodySchema = z
  .object({
    incidentId: z.string().trim().min(2).max(64).optional().nullable(),
    batchId: z.string().trim().min(2).max(64).optional().nullable(),
    userRequest: z.string().trim().max(1000).optional().default(''),
    model: z.string().trim().min(2).max(80).optional().nullable(),
    maxIterations: z.coerce.number().int().min(1).max(15).optional(),
    timeoutMs: z.coerce.number().int().min(1000).max(600000).optional(),
    mode: z.enum(['agent', 'deterministic']).optional().default('agent'),
  })
  .strict()
  .refine((data) => Boolean(data.incidentId || data.batchId), {
    message: 'Either incidentId or batchId is required',
  });

const listInvestigationsQuerySchema = z.object({
  status: z.enum(['ALL', ...INVESTIGATION_STATUSES]).optional(),
  humanDecisionStatus: z.enum(['ALL', ...INVESTIGATION_DECISION_STATUSES]).optional(),
  batchId: z.string().trim().max(64).optional(),
  incidentId: z.string().trim().max(64).optional(),
});

const investigationIdParamsSchema = z.object({
  id: z.string().trim().min(2, 'Investigation ID is required').max(64),
});

const resumeInvestigationBodySchema = z
  .object({
    instruction: z.string().trim().max(1000).optional().default(''),
    additionalIterations: z.coerce.number().int().min(1).max(10).optional().default(4),
    timeoutMs: z.coerce.number().int().min(1000).max(600000).optional(),
    mode: z.enum(['agent', 'deterministic']).optional().default('agent'),
  })
  .strict();

router.get(
  '/',
  validateRequest({ query: listInvestigationsQuerySchema }),
  getInvestigations
);

router.post(
  '/',
  validateRequest({ body: createInvestigationBodySchema }),
  postInvestigation
);

router.get(
  '/:id',
  validateRequest({ params: investigationIdParamsSchema }),
  getInvestigationDetails
);

router.post(
  '/:id/resume',
  validateRequest({
    params: investigationIdParamsSchema,
    body: resumeInvestigationBodySchema,
  }),
  postResumeInvestigation
);

export default router;
