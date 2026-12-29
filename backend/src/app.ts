import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import { corsOptions } from './config/cors/index.js';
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

  app.use((_request, response) => {
    response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found' } });
  });
  app.use(errorHandler);

  return app;
}
