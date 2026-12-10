import OpenAI from 'openai';
import { AppError } from '../middleware/errorHandler.js';
import { getEnv } from './env.js';

export const DEFAULT_GPT_MODEL = 'gpt-6.2-astra';

export function isReasoningGPTModel(model = '') {
  const normalized = String(model).trim().toLowerCase();
  return (
    normalized.startsWith('gpt-6') ||
    normalized.startsWith('gpt-5') ||
    normalized.startsWith('o1') ||
    normalized.startsWith('o3') ||
    normalized.startsWith('o4')
  );
}

export function getOpenAIConfig() {
  const env = getEnv();
  return {
    apiKeyConfigured: Boolean(env.OPENAI_API_KEY),
    model: env.OPENAI_MODEL || DEFAULT_GPT_MODEL,
    maxIterations: env.AGENT_MAX_ITERATIONS || 8,
    timeoutMs: env.AGENT_TIMEOUT_MS || 480000,
    turnTimeoutMs: env.AGENT_TURN_TIMEOUT_MS || 120000,
  };
}

export function createOpenAIClient({ apiKey, timeoutMs } = {}) {
  const env = getEnv();
  const resolvedKey = apiKey !== undefined ? apiKey : env.OPENAI_API_KEY;

  if (!resolvedKey) {
    throw new AppError(
      'OPENAI_API_KEY is not configured in environment variables.',
      503,
      'OPENAI_NOT_CONFIGURED'
    );
  }

  // Disable automatic SDK retries (maxRetries: 0) so free-tier 429 rate limits and turn timeouts do not burn quota
  return new OpenAI({
    apiKey: resolvedKey,
    ...(env.OPENAI_BASE_URL ? { baseURL: env.OPENAI_BASE_URL } : {}),
    timeout: timeoutMs || env.AGENT_TURN_TIMEOUT_MS || env.AGENT_TIMEOUT_MS || 120000,
    maxRetries: 0,
  });
}

export function sanitizeOpenAIError(error) {
  const rawMessage = String(error?.message || 'OpenAI API request failed');
  // Strip any accidental sk- token or MongoDB URI fragments
  const safeMessage = rawMessage
    .replace(/sk-[a-zA-Z0-9_-]+/g, '[REDACTED_KEY]')
    .replace(/mongodb(\+srv)?:\/\/[^\s]+/gi, '[REDACTED_DB_URI]');

  const status = error?.status || error?.statusCode || null;
  const isRateLimit =
    status === 429 ||
    /\b429\b|rate\s*limit|free-models-per-day|too many requests/i.test(safeMessage);
  const isTimeout =
    error?.name === 'AbortError' ||
    error?.name === 'APIConnectionTimeoutError' ||
    /timed?\s*out|timeout/i.test(safeMessage);
  const isAuthError = status === 401 || status === 403;

  const errorType = isRateLimit
    ? 'RATE_LIMITED'
    : isTimeout
      ? 'TIMEOUT'
      : isAuthError
        ? 'AUTH_ERROR'
        : 'API_ERROR';

  return {
    status,
    code: error?.code || 'OPENAI_API_ERROR',
    errorType,
    isRateLimit,
    isTimeout,
    isAuthError,
    retryableWithLLM: false,
    message: safeMessage,
  };
}
