import cors from 'cors';
import express, {} from 'express';
import { corsOptions } from './config/cors/index.js';
import { apiRouter } from './routes/index.js';
export function createApp() {
    const app = express();
    app.disable('x-powered-by');
    app.use(cors(corsOptions));
    app.use(express.json());
    app.get('/health', (_request, response) => {
        response.status(200).json({ status: 'ok' });
    });
    app.use('/api', apiRouter);
    app.use((_request, response) => {
        response.status(404).json({ message: 'Not found' });
    });
    return app;
}
//# sourceMappingURL=app.js.map