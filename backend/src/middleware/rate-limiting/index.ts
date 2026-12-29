import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/app-error.js';

type Bucket = {
  count: number;
  resetAt: number;
};

export function createRateLimiter(limit: number, windowMs: number) {
  const buckets = new Map<string, Bucket>();

  return function rateLimit(request: Request, _response: Response, next: NextFunction): void {
    const key = request.ip ?? 'unknown';
    const now = Date.now();
    const current = buckets.get(key);

    if (!current || current.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (current.count >= limit) {
      next(new AppError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.'));
      return;
    }

    current.count += 1;
    next();
  };
}
