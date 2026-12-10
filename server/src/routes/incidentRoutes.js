import { Router } from 'express';
import { z } from 'zod';
import { getIncidents, postIncident } from '../controllers/incidentController.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { INCIDENT_SEVERITIES, INCIDENT_STATUSES } from '../models/index.js';

const router = Router();

const listIncidentsQuerySchema = z.object({
  status: z.enum(['ALL', ...INCIDENT_STATUSES]).optional(),
  severity: z.enum(['ALL', ...INCIDENT_SEVERITIES]).optional(),
  batchId: z.string().trim().max(64).optional(),
});

const createIncidentBodySchema = z.object({
  batchId: z.string().trim().min(2, 'batchId is required').max(64),
  incidentType: z
    .string()
    .trim()
    .min(2, 'incidentType must be at least 2 characters')
    .max(120),
  description: z
    .string()
    .trim()
    .min(10, 'description must be at least 10 characters')
    .max(2000),
  severity: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim().toUpperCase() : val),
    z.enum(INCIDENT_SEVERITIES)
  ),
  reportedBy: z.string().trim().max(120).optional(),
});

router.get('/', validateRequest({ query: listIncidentsQuerySchema }), getIncidents);

router.post('/', validateRequest({ body: createIncidentBodySchema }), postIncident);

export default router;
