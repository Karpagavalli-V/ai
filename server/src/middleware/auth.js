import crypto from 'node:crypto';
import { getEnv } from '../config/env.js';
import { findOperatorById, sanitizeOperatorProfile } from '../config/operators.js';
import { AppError } from './errorHandler.js';

const SESSION_COOKIE_NAME = 'rp_session';
const DEFAULT_TOKEN_TTL_SECONDS = 8 * 60 * 60; // 8 hours

// Ephemeral fallback avoids modifying .env while remaining isolated to dev/test processes.
let fallbackRuntimeSecret = null;

function getSigningSecret() {
  const env = getEnv();
  if (env.AUTH_SECRET && env.AUTH_SECRET.length >= 16) {
    return env.AUTH_SECRET;
  }
  if (env.NODE_ENV === 'production') {
    throw new AppError(
      'AUTH_SECRET must be configured in production mode.',
      500,
      'AUTH_CONFIGURATION_ERROR'
    );
  }
  if (!fallbackRuntimeSecret) {
    fallbackRuntimeSecret = crypto
      .createHash('sha256')
      .update(`recallpilot-local-dev-session:${env.MONGODB_URI || 'default'}`)
      .digest('hex');
  }
  return fallbackRuntimeSecret;
}

function base64UrlEncode(value) {
  return Buffer.from(value).toString('base64url');
}

function base64UrlDecode(value) {
  return Buffer.from(value, 'base64url').toString('utf8');
}

export function signSessionToken(operator, ttlSeconds = DEFAULT_TOKEN_TTL_SECONDS) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'RP-SESSION' }));
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: operator.actorId,
      role: operator.role,
      name: operator.name,
      email: operator.email,
      iat: nowSec,
      exp: nowSec + ttlSeconds,
    })
  );

  const signingInput = `${header}.${payload}`;
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(signingInput)
    .digest('base64url');

  return `${signingInput}.${signature}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }

  const [headerB64, payloadB64, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig);
  const expectedBuf = Buffer.from(expectedSig);
  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(payloadB64));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed.sub || !parsed.exp || parsed.exp <= nowSec) {
      return null;
    }

    // Re-hydrate actor from authoritative server-side operator registry rather than trusting claims alone.
    const operator = findOperatorById(parsed.sub);
    if (!operator) {
      return null;
    }

    return sanitizeOperatorProfile(operator);
  } catch {
    return null;
  }
}

function parseCookieHeader(cookieHeader) {
  if (!cookieHeader || typeof cookieHeader !== 'string') {
    return {};
  }
  return cookieHeader.split(';').reduce((acc, pair) => {
    const idx = pair.indexOf('=');
    if (idx <= 0) return acc;
    const key = pair.slice(0, idx).trim();
    const val = decodeURIComponent(pair.slice(idx + 1).trim());
    acc[key] = val;
    return acc;
  }, {});
}

export function extractTokenFromRequest(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice('Bearer '.length).trim();
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }
  return null;
}

export function getSessionCookieName() {
  return SESSION_COOKIE_NAME;
}

export function authenticateSession(req, _res, next) {
  const token = extractTokenFromRequest(req);
  if (!token) {
    return next(
      new AppError(
        'Authentication required. Sign in with an authorized operator session.',
        401,
        'UNAUTHENTICATED'
      )
    );
  }

  const actor = verifySessionToken(token);
  if (!actor) {
    return next(
      new AppError(
        'Session token is invalid or expired. Please sign in again.',
        401,
        'INVALID_SESSION'
      )
    );
  }

  req.user = actor;
  return next();
}

export function requireRole(allowedRoles, { onUnauthorized } = {}) {
  const allowedSet = new Set(Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles]);

  return async (req, _res, next) => {
    if (!req.user) {
      return next(
        new AppError(
          'Authentication required before role authorization.',
          401,
          'UNAUTHENTICATED'
        )
      );
    }

    if (!allowedSet.has(req.user.role)) {
      if (typeof onUnauthorized === 'function') {
        try {
          await onUnauthorized(req);
        } catch {
          // Never mask authorization denial behind audit write failures.
        }
      }
      return next(
        new AppError(
          `Role ${req.user.role} is not authorized for this action. Required role: ${Array.from(allowedSet).join(' or ')}.`,
          403,
          'FORBIDDEN_ROLE',
          {
            actorRole: req.user.role,
            requiredRoles: Array.from(allowedSet),
          }
        )
      );
    }

    return next();
  };
}
