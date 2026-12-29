import { createApp } from './app.js';
import { env } from './config/env/index.js';
import { logger } from './config/logger/index.js';
const app = createApp();
const server = app.listen(env.PORT, () => {
    logger.info('API listening', { port: env.PORT });
});
server.on('error', (error) => {
    logger.error('API failed to start', { error });
    process.exit(1);
});
//# sourceMappingURL=server.js.map