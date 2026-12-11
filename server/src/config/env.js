import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Prefer root .env alongside .env.example; fall back to server/.env if present
const rootEnvPath = path.resolve(__dirname, '../../../.env');
const serverEnvPath = path.resolve(__dirname, '../../.env');

if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
} else if (fs.existsSync(serverEnvPath)) {
  dotenv.config({ path: serverEnvPath });
} else {
  dotenv.config();
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().max(65535).default(5000),
  MONGODB_URI: z
    .string()
    .trim()
    .min(1, 'MONGODB_URI is required. Configure it in .env (see .env.example).'),
  CLIENT_URL: z.string().trim().min(1).default('http://localhost:5173'),
  OPENAI_API_KEY: z.string().trim().optional().default(''),
  OPENAI_MODEL: z.string().trim().optional().default('gpt-6.2-astra'),
  OPENAI_BASE_URL: z.string().trim().optional().default(''),
  AGENT_MAX_ITERATIONS: z.coerce.number().int().min(1).max(20).default(8),
  AGENT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(480000),
  AGENT_TURN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(120000),
  AUTH_SECRET: z.string().trim().optional().default(''),
  GOOGLE_SHEETS_ID: z.string().trim().optional().default(''),
  GOOGLE_SHEETS_WEBHOOK_URL: z
    .union([z.literal(''), z.string().trim().url('GOOGLE_SHEETS_WEBHOOK_URL must be a valid URL')])
    .optional()
    .default(''),
  GOOGLE_SHEETS_WEBHOOK_SECRET: z.string().trim().optional().default(''),
});

let cachedEnv = null;

export function getEnv({ forceReload = false } = {}) {
  if (cachedEnv && !forceReload) {
    return cachedEnv;
  }

  const envInput = {
    ...process.env,
    MONGODB_URI: process.env.MONGODB_URI || process.env.MONGODB_URL || '',
  };

  const parsed = envSchema.safeParse(envInput);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Environment validation failed: ${details}`);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}
