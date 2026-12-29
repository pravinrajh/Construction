import type { ZodType } from 'zod';
import { AppError } from '../../shared/errors/app-error.js';

export function parseInput<T>(schema: ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(
      422,
      'VALIDATION_ERROR',
      'Request validation failed.',
      parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  return parsed.data;
}
