import { Router } from 'express';
import { REFRESH_COOKIE } from '../../../shared/constants/security.js';
import { sendData } from '../../../shared/responses/index.js';
import { clearRefreshCookie, setRefreshCookie } from '../../../shared/utils/cookies.js';
import { verifyAccessToken } from '../../../shared/utils/tokens.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import type { PasswordResetMailer } from '../services/auth.service.js';
import {
  currentSession,
  forgotPassword,
  loginUser,
  logoutSession,
  refreshSession,
  registerUser,
  resetPassword,
} from '../services/auth.service.js';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from '../validators/auth.schema.js';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { createRateLimiter } from '../../../middleware/rate-limiting/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import type { Request } from 'express';

function metaOf(request: Request): RequestMeta {
  const userAgent = request.header('user-agent');
  return {
    ipAddress: request.ip ?? null,
    userAgent: userAgent ? userAgent.slice(0, 255) : null,
  };
}

function withoutRefreshToken<T extends { refreshToken: string }>(result: T): Omit<T, 'refreshToken'> {
  const { refreshToken: _refreshToken, ...body } = result;
  return body;
}

export function createAuthRouter(store: DataStore, mailer: PasswordResetMailer): Router {
  const router = Router();
  const requireAuth = createRequireAuth(store);
  const limitAuth = createRateLimiter(20, 15 * 60 * 1000);

  router.post('/register', limitAuth, async (request, response, next) => {
    try {
      const input = parseInput(registerSchema, request.body);
      const result = await registerUser(store, input, metaOf(request));
      setRefreshCookie(response, result.refreshToken);
      sendData(response, 201, withoutRefreshToken(result));
    } catch (error) {
      next(error);
    }
  });

  router.post('/login', limitAuth, async (request, response, next) => {
    try {
      const input = parseInput(loginSchema, request.body);
      const result = await loginUser(store, input, metaOf(request));
      setRefreshCookie(response, result.refreshToken);
      sendData(response, 200, withoutRefreshToken(result));
    } catch (error) {
      next(error);
    }
  });

  router.post('/refresh', async (request, response, next) => {
    try {
      const refreshToken = request.cookies?.[REFRESH_COOKIE];
      if (typeof refreshToken !== 'string' || refreshToken.length === 0) {
        response.status(401).json({
          error: { code: 'UNAUTHENTICATED', message: 'Refresh token is not valid.' },
        });
        return;
      }
      const result = await refreshSession(store, refreshToken, metaOf(request));
      setRefreshCookie(response, result.refreshToken);
      sendData(response, 200, withoutRefreshToken(result));
    } catch (error) {
      next(error);
    }
  });

  router.post('/logout', async (request, response, next) => {
    try {
      const header = request.header('authorization');
      const accessToken = header?.startsWith('Bearer ') ? header.slice(7) : null;
      let sessionId: string | null = null;
      if (accessToken) {
        try {
          sessionId = verifyAccessToken(accessToken).sid;
        } catch {
          sessionId = null;
        }
      }
      const refreshToken = request.cookies?.[REFRESH_COOKIE];
      await logoutSession(
        store,
        {
          sessionId,
          refreshToken: typeof refreshToken === 'string' ? refreshToken : null,
        },
        metaOf(request),
      );
      clearRefreshCookie(response);
      response.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  router.get('/me', requireAuth, async (request, response, next) => {
    try {
      const auth = request.auth;
      if (!auth) {
        response.status(401).json({
          error: { code: 'UNAUTHENTICATED', message: 'Authentication is required.' },
        });
        return;
      }
      const view = await currentSession(store, auth.user.id, auth.activeTenantId);
      sendData(response, 200, view);
    } catch (error) {
      next(error);
    }
  });

  router.post('/forgot-password', limitAuth, async (request, response, next) => {
    try {
      const input = parseInput(forgotPasswordSchema, request.body);
      const result = await forgotPassword(store, mailer, input, metaOf(request));
      sendData(response, 200, result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/reset-password', async (request, response, next) => {
    try {
      const input = parseInput(resetPasswordSchema, request.body);
      const result = await resetPassword(store, input, metaOf(request));
      sendData(response, 200, result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
