import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError } from '../errors/app-error.js';
import type { RequestMeta } from '../types/records.js';

export function metaOf(request: Request): RequestMeta {
  const userAgent = request.header('user-agent');
  return {
    ipAddress: request.ip ?? null,
    userAgent: userAgent ? userAgent.slice(0, 255) : null,
  };
}

export function routeId(value: string | string[] | undefined, name: string): string {
  const id = Array.isArray(value) ? value[0] : value;
  if (!id) {
    throw new AppError(400, 'VALIDATION_ERROR', `Missing ${name}.`);
  }
  return id;
}

/** Wraps an async handler so rejected promises reach the error middleware. */
export function handle(work: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return (request: Request, response: Response, next: NextFunction) => {
    work(request, response).catch(next);
  };
}
