import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { createApp } from '../../app.js';
import { env } from '../../config/env/index.js';
import { MemoryStore } from '../support/memory-store.js';

type ApiResult = {
  status: number;
  body: { data?: Record<string, unknown>; error?: { code: string; message: string } } | null;
  cookie: string | null;
};

async function listen(store: MemoryStore): Promise<{ base: string; close: () => Promise<void> }> {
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

async function api(
  base: string,
  path: string,
  options: { method?: string; body?: unknown; token?: string; cookie?: string | null } = {},
): Promise<ApiResult> {
  const headers = new Headers();
  if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  if (options.token) {
    headers.set('authorization', `Bearer ${options.token}`);
  }
  if (options.cookie) {
    headers.set('cookie', options.cookie);
  }
  const init: RequestInit = {
    method: options.method ?? 'GET',
    headers,
  };
  if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
  }
  const response = await fetch(`${base}${path}`, init);
  const text = await response.text();
  const setCookie = response.headers.getSetCookie().find((value) => value.startsWith('sipl_refresh='));
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as ApiResult['body']) : null,
    cookie: setCookie ? (setCookie.split(';')[0] ?? null) : (options.cookie ?? null),
  };
}

const password = 'Valid-pass-1';

test('authentication and tenant isolation', async (t) => {
  const store = new MemoryStore();
  const server = await listen(store);
  t.after(() => server.close());

  const registered = await api(server.base, '/api/v1/auth/register', {
    method: 'POST',
    body: { email: 'ada@example.com', password, firstName: 'Ada', lastName: 'Lovelace' },
  });
  assert.equal(registered.status, 201);

  await t.test('valid login', async () => {
    const login = await api(server.base, '/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'ada@example.com', password },
    });
    assert.equal(login.status, 200);
    const loginData = login.body?.data as { accessToken: string; user: { email: string } };
    assert.equal(loginData.user.email, 'ada@example.com');
    assert.equal(typeof loginData.accessToken, 'string');
    assert.equal(JSON.stringify(login.body).includes('passwordHash'), false);
    assert.equal(JSON.stringify(login.body).includes('refreshToken'), false);
    assert.ok(login.cookie?.startsWith('sipl_refresh='));
  });

  const login = await api(server.base, '/api/v1/auth/login', {
    method: 'POST',
    body: { email: 'ada@example.com', password },
  });

  await t.test('invalid password', async () => {
    const invalid = await api(server.base, '/api/v1/auth/login', {
    method: 'POST',
    body: { email: 'ada@example.com', password: 'wrong-password-1' },
  });
    assert.equal(invalid.status, 401);
    assert.equal(invalid.body?.error?.code, 'INVALID_CREDENTIALS');
  });

  await t.test('expired access token', async () => {
    const expired = jwt.sign(
    { sub: randomUUID(), sid: randomUUID(), tid: null, exp: Math.floor(Date.now() / 1000) - 60 },
    env.JWT_SECRET,
  );
  const expiredResult = await api(server.base, '/api/v1/auth/me', { token: expired });
    assert.equal(expiredResult.status, 401);
    assert.equal(expiredResult.body?.error?.code, 'TOKEN_EXPIRED');
  });

  await t.test('refresh token rotation', async () => {
    const refreshed = await api(server.base, '/api/v1/auth/refresh', {
    method: 'POST',
    cookie: login.cookie,
  });
  assert.equal(refreshed.status, 200);
  const refreshedAgain = await api(server.base, '/api/v1/auth/refresh', {
    method: 'POST',
    cookie: refreshed.cookie,
  });
  assert.equal(refreshedAgain.status, 200);
  const reused = await api(server.base, '/api/v1/auth/refresh', {
    method: 'POST',
    cookie: login.cookie,
  });
    assert.equal(reused.status, 401);
  });

  await t.test('logout', async () => {
    const freshLogin = await api(server.base, '/api/v1/auth/login', {
    method: 'POST',
    body: { email: 'ada@example.com', password },
  });
  const freshToken = (freshLogin.body?.data as { accessToken: string }).accessToken;
  const logout = await api(server.base, '/api/v1/auth/logout', {
    method: 'POST',
    token: freshToken,
    cookie: freshLogin.cookie,
  });
  assert.equal(logout.status, 204);
  const afterLogout = await api(server.base, '/api/v1/auth/me', { token: freshToken });
  assert.equal(afterLogout.status, 401);
  const refreshAfterLogout = await api(server.base, '/api/v1/auth/refresh', {
    method: 'POST',
    cookie: freshLogin.cookie,
  });
    assert.equal(refreshAfterLogout.status, 401);
  });

  const ownerLogin = await api(server.base, '/api/v1/auth/login', {
    method: 'POST',
    body: { email: 'ada@example.com', password },
  });
  const ownerToken = (ownerLogin.body?.data as { accessToken: string }).accessToken;
  const companyA = await api(server.base, '/api/v1/tenants', {
    method: 'POST',
    token: ownerToken,
    body: {
      name: 'Acme Industries',
      email: 'hello@acme.test',
      phone: '+91-80-4000-1000',
      address: { line1: '1 Industrial Road', city: 'Bengaluru', country: 'India' },
      registrationNumber: 'REG-100',
    },
  });
  assert.equal(companyA.status, 201);
  const companyAData = companyA.body?.data as {
    accessToken: string;
    tenant: { id: string; code: string; name: string; email: string; registrationNumber: string };
    roles: string[];
  };
  await t.test('company registration', () => {
    assert.equal(companyAData.tenant.name, 'Acme Industries');
    assert.equal(companyAData.tenant.email, 'hello@acme.test');
    assert.match(companyAData.tenant.code, /^[A-Z0-9]+-[A-F0-9]+$/);
    assert.ok(companyAData.roles.includes('company_admin'));
  });

  const other = await api(server.base, '/api/v1/auth/register', {
    method: 'POST',
    body: { email: 'grace@example.com', password, firstName: 'Grace', lastName: 'Hopper' },
  });
  const otherToken = (other.body?.data as { accessToken: string }).accessToken;
  const companyB = await api(server.base, '/api/v1/tenants', {
    method: 'POST',
    token: otherToken,
    body: { name: 'Beacon Works', email: 'ops@beacon.test' },
  });
  assert.equal(companyB.status, 201);
  const companyBData = companyB.body?.data as { accessToken: string; tenant: { id: string } };

  await t.test('unauthorized tenant switching', async () => {
    const deniedSwitch = await api(server.base, '/api/v1/tenants/switch', {
      method: 'POST',
      token: companyAData.accessToken,
      body: { tenantId: companyBData.tenant.id },
    });
    assert.equal(deniedSwitch.status, 403);
    assert.equal(deniedSwitch.body?.error?.code, 'TENANT_SWITCH_DENIED');
  });

  await t.test('company A cannot access company B', async () => {
    const crossTenant = await api(server.base, `/api/v1/tenants/${companyBData.tenant.id}`, {
      token: companyAData.accessToken,
    });
    assert.equal(crossTenant.status, 403);
    assert.equal(crossTenant.body?.error?.code, 'CROSS_TENANT');
  });

  await t.test('user belonging to multiple companies', async () => {
  const invitation = await api(server.base, `/api/v1/tenants/${companyBData.tenant.id}/invitations`, {
    method: 'POST',
    token: companyBData.accessToken,
    body: { email: 'ada@example.com', roleCode: 'member' },
  });
  assert.equal(invitation.status, 201);
  const invitePath = (invitation.body?.data as { invitePath: string }).invitePath;
  const inviteToken = new URL(`http://localhost${invitePath}`).searchParams.get('token');
  assert.ok(inviteToken);
  const accepted = await api(server.base, '/api/v1/invitations/accept', {
    method: 'POST',
    token: companyAData.accessToken,
    body: { token: inviteToken },
  });
  assert.equal(accepted.status, 200);
  const companies = await api(server.base, '/api/v1/tenants/my-companies', {
    token: companyAData.accessToken,
  });
  const memberships = (companies.body?.data as { companies: { name: string; roles: string[] }[] }).companies;
  assert.equal(memberships.length, 2);
  assert.deepEqual(
    memberships.map((company) => company.roles[0]).sort(),
    ['company_admin', 'member'],
  );
  });

  await t.test('company admin cannot access SaaS admin', async () => {
  const saasDenied = await api(server.base, '/api/v1/saas-admin/tenants', {
    token: companyAData.accessToken,
  });
  assert.equal(saasDenied.status, 403);
  assert.equal(saasDenied.body?.error?.code, 'PLATFORM_FORBIDDEN');
  });

  const me = await api(server.base, '/api/v1/auth/me', { token: companyAData.accessToken });
  store.grantSuperAdmin((me.body?.data as { user: { id: string } }).user.id);
  const saasAllowed = await api(server.base, '/api/v1/saas-admin/tenants', {
    token: companyAData.accessToken,
  });
  assert.equal(saasAllowed.status, 200);
  assert.ok(((saasAllowed.body?.data as { total: number }).total) >= 2);
});
