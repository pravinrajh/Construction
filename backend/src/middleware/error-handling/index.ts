import type { NextFunction, Request, Response } from 'express';
import { logger } from '../../config/logger/index.js';
import { env } from '../../config/env/index.js';
import { AppError } from '../../shared/errors/app-error.js';
import { sendError } from '../../shared/responses/index.js';

function isDatabaseUnavailable(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false;
  }
  const code = error.code;
  return code === 'P2039' || code === 'P1001' || code === 'P1017';
}

export function errorHandler(
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction,
): void {
  if (error instanceof AppError) {
    sendError(response, error.statusCode, error.code, error.message, error.details);
    return;
  }

  if (isDatabaseUnavailable(error)) {
    sendError(response, 503, 'DATABASE_UNAVAILABLE', 'The database is not available, so this action cannot finish.');
    return;
  }

  logger.error('Unhandled API error', { error });
  sendError(
    response,
    500,
    'INTERNAL_ERROR',
    env.NODE_ENV === 'production' ? 'Something went wrong.' : 'Internal server error.',
  );
}
