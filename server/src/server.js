import { createApp } from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { getEnv } from './config/env.js';

let serverInstance = null;

async function startServer() {
  const env = getEnv();
  await connectDB(env.MONGODB_URI);

  const app = createApp({ clientUrl: env.CLIENT_URL });

  serverInstance = app.listen(env.PORT, () => {
    console.log(
      `[server] RecallPilot AI API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`
    );
  });
  serverInstance.requestTimeout = 600000;
  serverInstance.headersTimeout = 600000;
}

async function shutdown(signal) {
  console.log(`[server] Received ${signal}. Shutting down gracefully...`);
  try {
    if (serverInstance) {
      await new Promise((resolve) => serverInstance.close(resolve));
    }
    await disconnectDB();
    process.exit(0);
  } catch (error) {
    console.error('[server] Error during shutdown:', error);
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer().catch((error) => {
  console.error('[server] Startup failed:', error.message);
  process.exit(1);
});
