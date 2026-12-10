import { Router } from 'express';
import { z } from 'zod';
import {
  getMeHandler,
  getOperatorsHandler,
  loginHandler,
  logoutHandler,
} from '../controllers/authController.js';
import { authenticateSession } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validateRequest.js';

const router = Router();

const loginSchema = z
  .object({
    email: z.string().trim().min(1).optional(),
    identifier: z.string().trim().min(1).optional(),
    password: z.string().min(1, 'Password is required'),
  })
  .refine((data) => Boolean(data.email || data.identifier), {
    message: 'Either email or identifier is required',
  });

router.get('/operators', getOperatorsHandler);
router.post('/login', validateRequest({ body: loginSchema }), loginHandler);
router.post('/logout', logoutHandler);
router.get('/me', authenticateSession, getMeHandler);

export default router;
