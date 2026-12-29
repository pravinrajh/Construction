import type { Response } from 'express';
import { env } from '../../config/env/index.js';
import { REFRESH_COOKIE, REFRESH_COOKIE_PATH } from '../constants/security.js';
import { durationToMs } from './duration.js';

const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: REFRESH_COOKIE_PATH,
};

export function setRefreshCookie(response: Response, token: string): void {
  response.cookie(REFRESH_COOKIE, token, {
    ...cookieOptions,
    maxAge: durationToMs(env.JWT_REFRESH_EXPIRES_IN),
  });
}

export function clearRefreshCookie(response: Response): void {
  response.clearCookie(REFRESH_COOKIE, cookieOptions);
}
