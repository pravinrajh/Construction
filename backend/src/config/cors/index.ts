import type { CorsOptions } from 'cors';
import { env } from '../env/index.js';

export const corsOptions: CorsOptions = {
  origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
  credentials: true,
};
