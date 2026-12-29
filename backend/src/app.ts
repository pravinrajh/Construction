import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import { corsOptions } from './config/cors/index.js';
import { env } from './config/env/index.js';
import { logger } from './config/logger/index.js';
import { createPrismaStore } from './composition/prisma-store.js';
import { errorHandler } from './middleware/error-handling/index.js';
import type { PasswordResetMailer } from './modules/auth/services/auth.service.js';
import { withNotifications } from './modules/notifications/services/notify.service.js';
import { createApiRouter } from './routes/index.js';
import type { DataStore } from './shared/types/data-store.js';
import './types/http.js';

const silentMailer: PasswordResetMailer = {
  async send() {
    logger.info('Password reset requested.');
  },
};

const frontendDist = path.resolve(import.meta.dirname, '../../frontend/dist');
const frontendIndex = path.join(frontendDist, 'index.html');

/** Serve the built web app from the API process when `frontend/dist` exists. */
function serveFrontend(app: Express): void {
  if (env.NODE_ENV === 'test' || !fs.existsSync(frontendIndex)) {
    return;
  }

  app.use(express.static(frontendDist, { index: false }));
  app.use((request, response, next) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      next();
      return;
    }
    if (request.path.startsWith('/api') || request.path === '/health') {
      next();
      return;
    }
    response.sendFile(frontendIndex);
  });
}

export function createApp(store: DataStore = createPrismaStore(), mailer: PasswordResetMailer = silentMailer): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(cors(corsOptions));
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_request, response) => {
    response.status(200).json({ status: 'ok' });
  });

  app.use('/api', createApiRouter(withNotifications(store), mailer));
  serveFrontend(app);

  app.use((_request, response) => {
    response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found' } });
  });
  app.use(errorHandler);

  return app;
}
