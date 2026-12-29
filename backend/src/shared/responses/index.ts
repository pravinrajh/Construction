import type { Response } from 'express';

export function sendData<T>(response: Response, statusCode: number, data: T): void {
  response.status(statusCode).json({ data });
}

export function sendError(
  response: Response,
  statusCode: number,
  code: string,
  message: string,
  details?: readonly unknown[],
): void {
  response.status(statusCode).json({
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
  });
}
