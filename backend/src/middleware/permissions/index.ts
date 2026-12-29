import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/app-error.js';

function holdsPermission(request: Request, permission: string): boolean {
  if (request.auth?.user.platformRole === 'SUPER_ADMIN') {
    return true;
  }
  return request.tenant?.permissions.includes(permission) ?? false;
}

export function requirePermission(permission: string) {
  return function checkPermission(request: Request, _response: Response, next: NextFunction): void {
    if (!holdsPermission(request, permission)) {
      next(new AppError(403, 'PERMISSION_DENIED', 'You do not have permission to perform this action.'));
      return;
    }
    next();
  };
}

export function requireAnyPermission(permissions: readonly string[]) {
  return function checkPermission(request: Request, _response: Response, next: NextFunction): void {
    if (!permissions.some((permission) => holdsPermission(request, permission))) {
      next(new AppError(403, 'PERMISSION_DENIED', 'You do not have permission to perform this action.'));
      return;
    }
    next();
  };
}
