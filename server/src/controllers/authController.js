import {
  authenticateOperatorCredentials,
  listPublicOperators,
} from '../config/operators.js';
import { getEnv } from '../config/env.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { getSessionCookieName, signSessionToken } from '../middleware/auth.js';

export const getOperatorsHandler = asyncHandler(async (_req, res) => {
  res.json({
    success: true,
    data: listPublicOperators(),
  });
});

export const loginHandler = asyncHandler(async (req, res) => {
  const { email, identifier, password } = req.body;
  const operator = authenticateOperatorCredentials({ email, identifier, password });

  if (!operator) {
    throw new AppError(
      'Invalid operator credentials.',
      401,
      'INVALID_CREDENTIALS'
    );
  }

  const token = signSessionToken(operator);
  const env = getEnv();

  res.cookie(getSessionCookieName(), token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    maxAge: 8 * 60 * 60 * 1000,
    path: '/',
  });

  res.json({
    success: true,
    data: {
      token,
      user: operator,
    },
  });
});

export const logoutHandler = asyncHandler(async (_req, res) => {
  res.clearCookie(getSessionCookieName(), { path: '/' });
  res.json({
    success: true,
    data: { loggedOut: true },
  });
});

export const getMeHandler = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: req.user,
  });
});
