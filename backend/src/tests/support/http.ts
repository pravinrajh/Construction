import { createServer, type Server } from 'node:http';
import { createApp } from '../../app.js';
import type { MemoryStore } from './memory-store.js';

export type ApiResult = {
  status: number;
  body: {
    data?: Record<string, unknown>;
    error?: { code: string; message: string };
  } | null;
};

export async function listen(store: MemoryStore): Promise<{ base: string; close: () => Promise<void> }> {
  const server: Server = createServer(createApp(store));
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Test server did not bind to a port.');
  }
  return {
    base: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

export async function api(
  base: string,
  path: string,
  options: { method?: string; body?: unknown; token?: string } = {},
): Promise<ApiResult> {
  const headers = new Headers();
  if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  if (options.token) {
    headers.set('authorization', `Bearer ${options.token}`);
  }
  const init: RequestInit = { method: options.method ?? 'GET', headers };
  if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
  }
  const response = await fetch(`${base}${path}`, init);
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as ApiResult['body']) : null,
  };
}
