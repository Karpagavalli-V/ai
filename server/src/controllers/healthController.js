import { getDbStatus } from '../config/db.js';
import { getOpenAIConfig } from '../config/openai.js';

export function getHealth(_req, res) {
  const database = getDbStatus();
  const openAI = getOpenAIConfig();
  const isConnected = database.readyState === 1;

  res.status(isConnected ? 200 : 503).json({
    success: isConnected,
    status: isConnected ? 'healthy' : 'degraded',
    service: 'recallpilot-ai-api',
    phase: 'Phase 2: Autonomous Agent',
    database,
    agent: {
      model: openAI.model,
      apiKeyConfigured: openAI.apiKeyConfigured,
    },
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}
