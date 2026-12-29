import assert from 'node:assert/strict';
import test from 'node:test';
import { demoCaller, loginDemoUser } from '../../scripts/demo-data.js';
import { populateMipl } from '../../scripts/demo-mipl.js';
import { api, listen } from '../support/http.js';
import { MemoryStore } from '../support/memory-store.js';

type Json = Record<string, any>;

test('MIPL is added as a separate company with full demo data', async (t) => {
  const server = await listen(new MemoryStore());
  t.after(() => server.close());
  const password = 'Valid-pass-1';
  const registered = (await api(server.base, '/api/v1/auth/register', { method: 'POST', body: { email: 'owner@demo.test', password, firstName: 'Anu', lastName: 'Admin' } })).body?.data as Json;
  const first = (await api(server.base, '/api/v1/tenants', { method: 'POST', token: registered.accessToken, body: { name: 'SIPL' } })).body?.data as Json;
  const owner = { id: registered.user.id as string, call: demoCaller(server.base, first.accessToken as string) };
  const options = { base: server.base, staffPassword: password };

  const result = await populateMipl(owner, options, () => undefined);
  assert.deepEqual(result.warnings, []);
  const own = (await api(server.base, '/api/v1/auth/login', { method: 'POST', body: { email: 'owner@demo.test', password } })).body?.data as Json;
  const codeOf = (tenantId: string) => (own.companies as Json[]).find((company) => company.tenantId === tenantId)!.code as string;
  const open = (tenantId: string) => loginDemoUser(server.base, 'owner@demo.test', password, codeOf(tenantId));
  const mipl = (await open(result.tenantId)).call;
  const projects = (await mipl('/reports/project-status')).rows as Json[];
  assert.equal(projects.length, 4);
  assert.ok(projects.every((row) => String(row.code).startsWith('MIPL-PRJ-')));
  const done = projects.find((row) => row.status === 'Completed')!;
  assert.equal(done.committed, done.paid);
  assert.equal((await mipl('/reports/attendance')).rows.length > 6, true);
  assert.equal(result.payroll.status, 'APPROVED');
  assert.equal(result.payroll.employees, 7);

  // The first company is untouched, and a second run adds nothing.
  const sipl = await open(first.tenant.id);
  assert.equal((await sipl.call('/reports/project-status')).rows.length, 0);
  assert.deepEqual((await populateMipl(sipl, options, () => undefined)).created, []);
});
