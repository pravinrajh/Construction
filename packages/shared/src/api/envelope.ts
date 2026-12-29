export type FieldError = {
  path: string;
  message: string;
};

export type ApiErrorBody = {
  code: string;
  message: string;
  details?: FieldError[];
};

export type ApiSuccess<T> = {
  data: T;
};

export type ApiFailure = {
  error: ApiErrorBody;
};

export type PageQuery = {
  page: number;
  pageSize: number;
};

export function readApiMessage(body: unknown, fallback: string): string {
  if (typeof body !== 'object' || body === null || !('error' in body)) {
    return fallback;
  }
  const error = body.error;
  if (typeof error !== 'object' || error === null || !('message' in error)) {
    return fallback;
  }
  return typeof error.message === 'string' && error.message.length > 0 ? error.message : fallback;
}
