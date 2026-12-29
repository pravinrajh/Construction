import { authPaths, readApiMessage, type ApiSuccess, type SessionPayload } from '@sipl/shared';
import axios from 'axios';
import { httpClient } from '@/services/http-client';

export function readApiError(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    return readApiMessage(error.response?.data, fallback);
  }
  return fallback;
}

export async function login(input: { email: string; password: string }): Promise<SessionPayload> {
  const response = await httpClient.post<ApiSuccess<SessionPayload>>(authPaths.login, input);
  return response.data.data;
}

export async function register(input: {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}): Promise<SessionPayload> {
  const response = await httpClient.post<ApiSuccess<SessionPayload>>(authPaths.register, input);
  return response.data.data;
}

export async function restoreSession(): Promise<SessionPayload> {
  const response = await httpClient.post<ApiSuccess<SessionPayload>>(authPaths.refresh);
  return response.data.data;
}

export async function logout(): Promise<void> {
  await httpClient.post(authPaths.logout);
}

export async function forgotPassword(email: string): Promise<string> {
  const response = await httpClient.post<ApiSuccess<{ message: string }>>(authPaths.forgotPassword, { email });
  return response.data.data.message;
}

export async function resetPassword(token: string, password: string): Promise<string> {
  const response = await httpClient.post<ApiSuccess<{ message: string }>>(authPaths.resetPassword, {
    token,
    password,
  });
  return response.data.data.message;
}
