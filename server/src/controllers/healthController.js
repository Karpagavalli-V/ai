import { getDbStatus } from '../config/db.js';

export function getHealth(_req, res) {
  const database = getDbStatus();
  const isConnected = database.readyState === 1;

  res.status(isConnected ? 200 : 503).json({
    success: isConnected,
    status: isConnected ? 'healthy' : 'degraded',
    service: 'recallpilot-ai-api',
    phase: 'Phase 1: Foundation',
    database,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}
