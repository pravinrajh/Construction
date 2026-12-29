import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/app-error.js';
import type { DataStore } from '../../shared/types/data-store.js';
import { requireActiveMembership } from '../../modules/tenants/services/tenant-context.js';

export type TenantContext = {
  tenantId: string;
  membershipId: string;
  roles: string[];
  permissions: string[];
};

declare global {
  namespace Express {
    interface Request {
      tenant?: TenantContext;
    }
  }
}

export function createRequireTenant(store: DataStore) {
  return async function requireTenant(
    request: Request,
    _response: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const auth = request.auth;
      if (!auth) {
        throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
      }

      const headerTenant = request.header('x-tenant-id');
      if (!auth.activeTenantId) {
        throw new AppError(403, 'TENANT_REQUIRED', 'Select a company before using this resource.');
      }
      if (headerTenant && headerTenant !== auth.activeTenantId) {
        throw new AppError(403, 'CROSS_TENANT', 'The requested company does not match the active company.');
      }

      const membership = await requireActiveMembership(store, auth.user.id, auth.activeTenantId);
      request.tenant = {
        tenantId: auth.activeTenantId,
        membershipId: membership.membershipId,
        roles: membership.roles,
        permissions: membership.permissions,
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}
