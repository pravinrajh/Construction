import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/app-error.js';
import type { DataStore } from '../../shared/types/data-store.js';
import { verifyAccessToken } from '../../shared/utils/tokens.js';

export function createRequireAuth(store: DataStore) {
  return async function requireAuth(
    request: Request,
    _response: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const header = request.header('authorization');
      const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
      if (!token) {
        throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
      }

      const claims = verifyAccessToken(token);
      const session = await store.sessions.findById(claims.sid);
      if (!session || session.revokedAt || session.expiresAt <= new Date() || session.userId !== claims.sub) {
        throw new AppError(401, 'SESSION_REVOKED', 'The session is no longer valid.');
      }

      const user = await store.users.findById(claims.sub);
      if (!user || user.status !== 'ACTIVE') {
        throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
      }

      if (claims.tid && claims.tid !== session.activeTenantId) {
        throw new AppError(401, 'TOKEN_STALE', 'The access token does not match the active company.');
      }

      request.auth = {
        claims,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          status: user.status,
          platformRole: user.platformRole,
        },
        sessionId: session.id,
        activeTenantId: session.activeTenantId,
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function createRequirePlatformAdmin(store: DataStore) {
  const requireAuth = createRequireAuth(store);

  return function requirePlatformAdmin(request: Request, response: Response, next: NextFunction): void {
    void requireAuth(request, response, (error?: unknown) => {
      if (error) {
        next(error);
        return;
      }
      if (request.auth?.user.platformRole !== 'SUPER_ADMIN') {
        next(new AppError(403, 'PLATFORM_FORBIDDEN', 'SaaS super admin access is required.'));
        return;
      }
      next();
    });
  };
}
