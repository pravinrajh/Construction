import { env } from '../env/index.js';
export const corsOptions = {
    origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
    credentials: true,
};
//# sourceMappingURL=index.js.map