export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: readonly unknown[];

  constructor(statusCode: number, code: string, message: string, details?: readonly unknown[]) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    if (details) {
      this.details = details;
    }
  }
}
