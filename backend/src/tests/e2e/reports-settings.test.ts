import assert from 'node:assert/strict';
import test from 'node:test';
import { demoCaller, populateDemo, type DemoUser } from '../../scripts/demo-data.js';
import { DEFAULT_SLA, workingHours } from '../../shared/utils/company-settings.js';
import { addDays, localToday } from '../../shared/utils/people.js';
import { api, listen, type ApiResult } from '../support/http.js';
import { MemoryStore } from '../support/memory-store.js';

type Json = Record<string, any>;
const password = 'Valid-pass-1';
const data = (result: ApiResult) => result.body?.data as Json;

async function company() {
  const store = new MemoryStore();
  const server = await listen(store);
  const call = (path: string, token: string, method = 'GET', body?: Json) => api(server.base, `/api/v1${path}`, { method, token, ...(body ? { body } : {}) });
  const registered = await api(server.base, '/api/v1/auth/register', { method: 'POST', body: { email: 'admin@reports.test', password, firstName: 'Anu', lastName: 'Admin' } });
  const created = await call('/tenants', data(registered).accessToken, 'POST', { name: 'Reports Co' });
  const admin = data(created).accessToken as string;
  const tenantId = data(created).tenant.id as string;
  async function member(name: string, roleCode = 'member') {
    const email = `${name.toLowerCase()}@reports.test`;
    const own = data(await api(server.base, '/api/v1/auth/register', { method: 'POST', body: { email, password, firstName: name, lastName: 'Test' } })).accessToken as string;
    const invite = data(await call(`/tenants/${tenantId}/invitations`, admin, 'POST', { email, roleCode }));
    await call('/invitations/accept', own, 'POST', { token: new URL(invite.invitePath, 'http://localhost').searchParams.get('token') });
    return data(await call('/tenants/switch', own, 'POST', { tenantId })).accessToken as string;
  }
  return { store, server, call, admin, tenantId, member };
}

test('SLA clock runs only in working hours', () => {
  const at = (text: string) => new Date(text);
  // Friday 17:00 to Monday 10:00: one hour on Friday and one on Monday.
  assert.equal(workingHours(at('2026-12-04T17:00:00'), at('2026-12-07T10:00:00'), DEFAULT_SLA, new Set()), 2);
  assert.equal(workingHours(at('2026-12-04T17:00:00'), at('2026-12-07T10:00:00'), DEFAULT_SLA, new Set(['2026-12-07'])), 1);
  assert.equal(workingHours(at('2026-12-07T20:00:00'), at('2026-12-07T22:00:00'), DEFAULT_SLA, new Set()), 0);
});

test('company rules are validated, applied and audited', async (t) => {
  const { server, call, admin, member } = await company();
  t.after(() => server.close());
  const rules = data(await call('/settings/rules', admin));
  assert.deepEqual(rules.groups.map((group: Json) => group.key), ['approvals', 'accounts', 'payroll', 'sla', 'numbering', 'accounting']);
  const put = (values: Json, token = admin) => call('/settings/rules', token, 'PUT', { values });

  assert.equal((await put({ po_approver_limit: '3000000' })).status, 422, 'Director limit below approver limit');
  assert.equal((await put({ indent_variance_threshold: 'abc' })).status, 422);
  assert.equal((await put({ nope: '1' })).status, 422);
  assert.equal((await put({ sla_work_start: '19:00' })).status, 422);
  const saved = await put({ indent_variance_threshold: '3', document_prefix: 'MIPL', document_digits: '5' });
  assert.equal(saved.status, 200);
  assert.match(data(saved).sampleCode, /^MIPL-PO-\d{4}-00001$/);

  const me = data(await call('/auth/me', admin)).user.id as string;
  const lead = await call('/leads', admin, 'POST', {
    title: 'Numbering', source: 'REFERRAL', leadDate: localToday(), ownerUserId: me, companyName: 'Client', contactPerson: 'Person', email: 'p@client.example.com', mobile: null, projectName: 'Numbering', projectType: 'COMMERCIAL',
  });
  assert.match(data(lead).lead.code, /^MIPL-LEAD-\d{4}-00001$/);

  const audit = data(await call('/settings/audit?entityType=settings', admin));
  assert.equal(audit.total, 1);
  assert.equal(audit.entries[0].metadata.indent_variance_threshold, '5 → 3');

  const user = await member('Mani');
  assert.equal((await put({ document_digits: '4' }, user)).status, 403);
  assert.equal((await call('/settings/audit', user)).status, 403);
  assert.equal((await call('/settings/members', user)).status, 403);
});

test('roles and members: no privilege escalation and an admin always remains', async (t) => {
  const { server, call, admin, tenantId, member } = await company();
  t.after(() => server.close());
  const role = async (name: string, permissions: string[]) => {
    const result = await call('/settings/roles', admin, 'POST', { name, permissions });
    assert.equal(result.status, 201);
    return data(result).roles.find((item: Json) => item.name === name) as Json;
  };
  const buyer = await role('Buyer', ['procurement.manage']);
  const lead = await role('Access Manager', ['company.read', 'members.read', 'members.invite', 'roles.manage']);
  assert.equal((await call('/settings/roles', admin, 'POST', { name: 'buyer', permissions: [] })).status, 409);
  assert.equal((await call('/settings/roles', admin, 'POST', { name: 'Bad', permissions: ['no.such'] })).status, 422);

  const manager = await member('Meera', lead.code);
  const user = await member('Uma');
  const members = data(await call('/settings/members', admin)).members as Json[];
  const idOf = (name: string) => members.find((item) => item.user.name.startsWith(name))!.membershipId as string;
  const adminRole = data(await call('/settings/roles', admin)).roles.find((item: Json) => item.code === 'company_admin') as Json;
  const setRoles = (token: string, name: string, roleIds: string[]) => call(`/settings/members/${idOf(name)}/roles`, token, 'PUT', { roleIds });

  // The access manager cannot hand out what they do not hold, by any route.
  assert.equal((await setRoles(manager, 'Meera', [adminRole.id])).status, 403);
  assert.equal((await setRoles(manager, 'Uma', [buyer.id])).status, 403);
  assert.equal((await call(`/settings/roles/${lead.id}`, manager, 'PUT', { name: 'Access Manager', permissions: [...lead.permissions, 'payments.approve'] })).status, 403);
  assert.equal((await call(`/tenants/${tenantId}/invitations`, manager, 'POST', { email: 'x@reports.test', roleCode: 'company_admin' })).status, 403);
  assert.equal((await call(`/settings/members/${idOf('Anu')}/status`, manager, 'PUT', { status: 'SUSPENDED' })).status, 403);

  // The last admin stays an admin; the admin role is locked.
  assert.equal((await setRoles(admin, 'Anu', [buyer.id])).status, 409);
  assert.equal((await call(`/settings/members/${idOf('Anu')}/status`, admin, 'PUT', { status: 'SUSPENDED' })).status, 409);
  assert.equal((await call(`/settings/roles/${adminRole.id}`, admin, 'PUT', { name: 'Company Admin', permissions: [] })).status, 409);

  // A role change takes effect at once, and a role in use cannot be deleted.
  assert.equal((await call('/procurement/summary', user)).status, 403);
  assert.equal((await setRoles(admin, 'Uma', [buyer.id])).status, 200);
  assert.equal((await call('/procurement/summary', user)).status, 200);
  assert.equal((await call(`/settings/roles/${buyer.id}`, admin, 'DELETE')).status, 409);
  assert.equal((await call(`/settings/members/${idOf('Uma')}/status`, admin, 'PUT', { status: 'SUSPENDED' })).status, 200);
  assert.equal((await call('/procurement/summary', user)).status, 403);
  assert.equal((await call(`/settings/members/${idOf('Uma')}/status`, admin, 'PUT', { status: 'ACTIVE' })).status, 200);
  assert.equal((await call('/procurement/summary', user)).status, 200);
  assert.ok((data(await call('/settings/audit?entityType=member', admin)).entries as Json[]).some((entry) => entry.action === 'member.suspended'));
});

test('every report runs on demo data, adds up, and respects access', async (t) => {
  const { store, server, call, admin: adminToken, tenantId, member } = await company();
  t.after(() => server.close());
  const today = localToday();
  const userOf = async (token: string): Promise<DemoUser> => ({ id: data(await call('/auth/me', token)).user.id as string, call: demoCaller(server.base, token) });
  const admin = await userOf(adminToken);
  const managerToken = await member('Priya');
  const manager = await userOf(managerToken);
  const engineerToken = await member('Senthil');
  const engineer = await userOf(engineerToken);
  const outsider = await member('Omar');
  // Demo data needs approvers other than the admin; the extra access is removed before access is checked.
  for (const permission of ['po.approve', 'po.approve_director', 'po.approve_md', 'grn.manage', 'grn.approve', 'payments.approve', 'invoices.approve_exception', 'vendors.approve']) store.grantPermission(tenantId, 'member', permission);
  await admin.call('/hr/rules', 'PUT', { outOfRadius: 'EXCEPTION', shiftStart: '09:00', shiftEnd: '18:00', lateGraceMinutes: 10, weeklyOffs: [0], defaultRadiusM: 200 });
  const site = await admin.call('/hr/sites', 'POST', { code: 'HO', name: 'Head office', radiusM: 200, latitude: 13.0067, longitude: 80.2206 });
  await admin.call('/hr/leave-types', 'POST', { code: 'CL', name: 'Casual leave', annualDays: 12, paid: true, allowHalfDay: true });
  await admin.call('/hr/leave-types', 'POST', { code: 'SL', name: 'Sick leave', annualDays: 12, paid: true, allowHalfDay: true });
  const joiningDate = addDays(today, -90);
  for (const [firstName, userId] of [['Anu', admin.id], ['Priya', manager.id], ['Senthil', engineer.id], ['Ravi', null]] as const) {
    const created = (await admin.call('/hr/employees', 'POST', { firstName, ...(userId ? { userId } : {}), employmentType: 'PERMANENT', joiningDate })).employee as Json;
    await admin.call('/hr/assignments', 'POST', { employeeId: created.id, siteId: site.id, validFrom: joiningDate });
  }
  const summary = await populateDemo({ admin, manager, engineer }, () => undefined);
  const memberRole = data(await call('/settings/roles', adminToken)).roles.find((item: Json) => item.code === 'member') as Json;
  assert.equal((await call(`/settings/roles/${memberRole.id}`, adminToken, 'PUT', { name: 'Member', permissions: ['company.read'] })).status, 200);

  const report = async (key: string, query = '', token = adminToken) => {
    const result = await call(`/reports/${key}${query}`, token);
    assert.equal(result.status, 200, `${key}: ${JSON.stringify(result.body)}`);
    return data(result);
  };
  const catalog = data(await call('/reports', adminToken));
  assert.equal(catalog.reports.length, 14);
  const results: Record<string, Json> = {};
  for (const item of catalog.reports as Json[]) {
    const result = await report(item.key);
    results[item.key] = result;
    for (const row of result.rows as Json[]) for (const column of result.columns as Json[]) assert.ok(column.key in row, `${item.key}.${column.key} is filled`);
    if (item.key !== 'follow-ups') assert.ok(result.rows.length > 0, `${item.key} has rows`);
  }

  // Reports agree with the module pages.
  const costs = ((await admin.call('/accounts/project-costs')).projects ?? (await admin.call('/accounts/project-costs'))) as Json[];
  const cost = costs.find((row) => (row.project?.id ?? row.id) === summary.projectId)!;
  const project = (results['project-status']!.rows as Json[]).find((row) => row._link === `project:${summary.projectId}`)!;
  assert.equal(project.committed, cost.committed);
  assert.equal(project.invoiced, cost.invoiced);
  assert.equal(project.paid, cost.paid);
  const invoices = results.invoices!;
  assert.equal(Number(invoices.totals.total).toFixed(2), (invoices.rows as Json[]).reduce((sum, row) => sum + Number(row.total), 0).toFixed(2));
  assert.ok((results['pending-approvals']!.rows as Json[]).some((row) => row.type === 'Indent' && row.waitingFor === 'Project manager'));

  // Filters.
  assert.equal((await report('purchase-orders', `?to=${addDays(today, -400)}`)).rows.length, 0);
  assert.equal((await report('invoices', `?projectId=${summary.projectId}`)).rows.length, invoices.rows.length);
  assert.equal((await call(`/reports/invoices?from=${today}&to=${addDays(today, -1)}`, adminToken)).status, 422);
  assert.equal((await call(`/reports/attendance?from=${addDays(today, -200)}`, adminToken)).status, 422);
  assert.equal((await call('/reports/nope', adminToken)).status, 404);

  // A plain member sees project reports for their own projects, without cost figures, and nothing else.
  const own = data(await call('/reports', engineerToken));
  assert.deepEqual(own.reports.map((item: Json) => item.key), ['project-status', 'boq-variance', 'indents']);
  const engineerStatus = await report('project-status', '', engineerToken);
  assert.equal(engineerStatus.rows.length, 1);
  assert.ok(!engineerStatus.columns.some((column: Json) => column.key === 'committed'));
  assert.equal((await call('/reports/invoices', engineerToken)).status, 403);
  assert.equal((await call('/reports/attendance', engineerToken)).status, 403);
  assert.equal((await report('project-status', '', outsider)).rows.length, 0);
  assert.equal((await report('indents', `?projectId=${summary.projectId}`, outsider)).rows.length, 0);
  assert.equal((await report('boq-variance', `?projectId=${summary.projectId}`, outsider)).rows.length, 0);
});
