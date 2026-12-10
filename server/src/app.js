import cors from 'cors';
import express from 'express';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import apiRoutes from './routes/index.js';

export function createApp({ clientUrl = 'http://localhost:5173' } = {}) {
  const app = express();

  const allowedOrigins = new Set(
    clientUrl
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean)
  );
  if (allowedOrigins.has('http://localhost:5173')) {
    allowedOrigins.add('http://127.0.0.1:5173');
  }

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(requestLogger);

  app.use('/api', apiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
