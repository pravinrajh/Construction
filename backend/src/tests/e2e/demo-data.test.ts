import assert from 'node:assert/strict';
import test from 'node:test';
import { demoCaller, populateDemo, type DemoUser } from '../../scripts/demo-data.js';
import { populateDemoProjects } from '../../scripts/demo-projects.js';
import { addDays, localToday } from '../../shared/utils/people.js';
import { api, listen, type ApiResult } from '../support/http.js';
import { MemoryStore } from '../support/memory-store.js';

type Json = Record<string, any>;
const password = 'Valid-pass-1';
const data = (result: ApiResult) => result.body?.data as Json;

test('demo data script fills every module end to end and is safe to re-run', async (t) => {
  const store = new MemoryStore();
  const server = await listen(store);
  t.after(() => server.close());
  const today = localToday();

  // A company shaped like the seed: admin, a PM/approver and a site engineer, with HR masters and linked employees.
  const registered = await api(server.base, '/api/v1/auth/register', { method: 'POST', body: { email: 'admin@demo.test', password, firstName: 'Anu', lastName: 'Admin' } });
  const company = await api(server.base, '/api/v1/tenants', { method: 'POST', token: data(registered).accessToken, body: { name: 'SIPL Demo' } });
  const adminToken = data(company).accessToken as string;
  const tenantId = data(company).tenant.id as string;
  const userOf = async (token: string): Promise<DemoUser> => ({
    id: data(await api(server.base, '/api/v1/auth/me', { token })).user.id as string,
    call: demoCaller(server.base, token),
  });
  const admin = await userOf(adminToken);
  async function member(name: string) {
    const email = `${name.toLowerCase()}@demo.test`;
    const reg = await api(server.base, '/api/v1/auth/register', { method: 'POST', body: { email, password, firstName: name, lastName: 'Demo' } });
    const invite = await admin.call(`/tenants/${tenantId}/invitations`, 'POST', { email, roleCode: 'member' });
    const inviteToken = new URL(invite.invitePath, 'http://localhost').searchParams.get('token');
    await api(server.base, '/api/v1/invitations/accept', { method: 'POST', token: data(reg).accessToken, body: { token: inviteToken } });
    const switched = await api(server.base, '/api/v1/tenants/switch', { method: 'POST', token: data(reg).accessToken, body: { tenantId } });
    return userOf(data(switched).accessToken as string);
  }
  const manager = await member('Priya');
  const engineer = await member('Senthil');
  for (const permission of ['po.approve', 'po.approve_director', 'po.approve_md', 'grn.manage', 'grn.approve', 'payments.approve', 'invoices.approve_exception', 'vendors.approve']) {
    store.grantPermission(tenantId, 'member', permission);
  }

  await admin.call('/hr/rules', 'PUT', { outOfRadius: 'EXCEPTION', shiftStart: '09:00', shiftEnd: '18:00', lateGraceMinutes: 10, weeklyOffs: [0], defaultRadiusM: 200 });
  const dept = await admin.call('/hr/masters', 'POST', { kind: 'DEPARTMENT', name: 'Projects' });
  const role = await admin.call('/hr/masters', 'POST', { kind: 'DESIGNATION', name: 'Site Engineer' });
  const ho = await admin.call('/hr/sites', 'POST', { code: 'HO', name: 'Head office', radiusM: 200, latitude: 13.0067, longitude: 80.2206 });
  const site = await admin.call('/hr/sites', 'POST', { code: 'PRJ-0001', name: 'Project site', radiusM: 300, latitude: 13.0827, longitude: 80.2707 });
  await admin.call('/hr/leave-types', 'POST', { code: 'CL', name: 'Casual leave', annualDays: 12, paid: true, allowHalfDay: true });
  await admin.call('/hr/leave-types', 'POST', { code: 'SL', name: 'Sick leave', annualDays: 12, paid: true, allowHalfDay: true });
  const joiningDate = addDays(today, -90);
  const employee = (body: Json) => admin.call('/hr/employees', 'POST', { employmentType: 'PERMANENT', joiningDate, departmentId: dept.id, designationId: role.id, ...body });
  const boss = (await employee({ firstName: 'Anu', userId: admin.id })).employee as Json;
  const pm = (await employee({ firstName: 'Priya', userId: manager.id, managerId: boss.id })).employee as Json;
  const eng = (await employee({ firstName: 'Senthil', userId: engineer.id, managerId: pm.id })).employee as Json;
  await employee({ firstName: 'Ravi', lastName: 'Kumar', employmentType: 'CONTRACT', managerId: pm.id });
  await admin.call('/hr/assignments', 'POST', { employeeId: eng.id, siteId: site.id, validFrom: joiningDate });
  await admin.call('/hr/assignments', 'POST', { employeeId: pm.id, siteId: ho.id, validFrom: joiningDate });

  const lines: string[] = [];
  const summary = await populateDemo({ admin, manager, engineer }, (line) => lines.push(line));
  assert.deepEqual(summary.warnings, [], `optional steps failed:\n${(summary.warnings as string[]).join('\n')}`);
  assert.equal(summary.purchaseOrders, 2);
  assert.equal(summary.invoices.length, 2);
  assert.ok(summary.invoices[1], 'the rate-difference invoice was raised');
  assert.equal(summary.hr.regularisedDays, 6);

  // The data is visible where a user would look for it.
  const project = (await admin.call(`/projects/${summary.projectId}`)).project as Json;
  assert.equal(project.status, 'ACTIVE');
  const accounts = await admin.call('/accounts/summary');
  assert.ok(accounts, 'accounts summary loads');
  const hr = await admin.call('/hr/summary');
  assert.ok(hr, 'hr summary loads');
  const engineerMonth = await engineer.call(`/hr/me/attendance?month=${today.slice(0, 7)}`);
  assert.ok((engineerMonth.punches as Json[]).length > 0 || (engineerMonth.days as Json[]).some((day) => day.regularised));

  // Re-running changes nothing.
  assert.equal((await populateDemo({ admin, manager, engineer }, () => undefined)).skipped, true);

  // Four more projects, open leads, staff, a month of attendance.
  store.grantPermission(tenantId, 'member', 'hr.attendance');
  const options = { base: server.base, staffPassword: password };
  const more = await populateDemoProjects({ admin, manager, engineer }, options, () => undefined);
  assert.deepEqual(more.warnings, [], `steps failed:\n${(more.warnings as string[]).join('\n')}`);
  const report = (key: string) => admin.call(`/reports/${key}`);
  const projects = (await report('project-status')).rows as Json[];
  assert.equal(projects.length, 5);
  const kovai = projects.find((row) => String(row.name).startsWith('Kovai'))!;
  assert.equal(kovai.status, 'Completed');
  assert.equal(kovai.committed, kovai.paid, 'the finished project is fully paid');
  const waiting = new Set(((await report('pending-approvals')).rows as Json[]).map((row) => row.type));
  for (const type of ['Indent', 'Purchase order', 'Project setup', 'GRN', 'Invoice exception']) assert.ok(waiting.has(type), `${type} is waiting for approval`);
  assert.ok(((await report('vendor-outstanding')).rows as Json[]).some((row) => Number(row['1 to 30 days']) > 0), 'an overdue bill');
  assert.deepEqual((await populateDemoProjects({ admin, manager, engineer }, options, () => undefined)).created, []);
});
