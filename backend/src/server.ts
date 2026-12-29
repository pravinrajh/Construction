import { createApp } from './app.js';
import { createPrismaStore } from './composition/prisma-store.js';
import { startScheduler } from './jobs/scheduler.js';
import { env } from './config/env/index.js';
import { logger } from './config/logger/index.js';

const store = createPrismaStore();
const app = createApp(store);
startScheduler(store);

const server = app.listen(env.PORT, () => {
  logger.info('API listening', { port: env.PORT });
});

server.on('error', (error: NodeJS.ErrnoException) => {
  logger.error('API failed to start', { error });
  process.exit(1);
});
