import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, localToday } from '../../shared/utils/people.js';
import { api, listen, type ApiResult } from '../support/http.js';
import { MemoryStore } from '../support/memory-store.js';

const password = 'Valid-pass-1';
type Json = Record<string, any>;
const data = (result: ApiResult) => result.body?.data as Json;
const code = (result: ApiResult) => result.body?.error?.code as string | undefined;
const today = localToday();
const yesterday = addDays(today, -1);
const HO = { latitude: 13.0067, longitude: 80.2206 };
/** About 55 m north of the head office pin. */
const near = { latitude: 13.0072, longitude: 80.2206 };
/** About 1.1 km away. */
const far = { latitude: 13.0167, longitude: 80.2206 };

test('phase 7: employees, site access, geofenced attendance, regularisation and leave', async (t) => {
  const store = new MemoryStore();
  const server = await listen(store);
  t.after(() => server.close());

  const registered = await api(server.base, '/api/v1/auth/register', {
    method: 'POST',
    body: { email: 'hr@example.com', password, firstName: 'Hema', lastName: 'HR' },
  });
  const company = await api(server.base, '/api/v1/tenants', { method: 'POST', token: data(registered).accessToken, body: { name: 'MIPL' } });
  const admin = data(company).accessToken as string;
  const tenantId = data(company).tenant.id as string;
  const as = (token: string) => (path: string, method = 'GET', body?: unknown) =>
    api(server.base, path, body === undefined ? { method, token } : { method, token, body });
  const call = as(admin);
  async function member(name: string) {
    const email = `${name.toLowerCase()}@example.com`;
    const reg = await api(server.base, '/api/v1/auth/register', { method: 'POST', body: { email, password, firstName: name, lastName: 'T' } });
    const invite = await call(`/api/v1/tenants/${tenantId}/invitations`, 'POST', { email, roleCode: 'member' });
    const inviteToken = new URL(data(invite).invitePath, 'http://localhost').searchParams.get('token');
    await api(server.base, '/api/v1/invitations/accept', { method: 'POST', token: data(reg).accessToken, body: { token: inviteToken } });
    const switched = await api(server.base, '/api/v1/tenants/switch', { method: 'POST', token: data(reg).accessToken, body: { tenantId } });
    const token = data(switched).accessToken as string;
    const id = data(await api(server.base, '/api/v1/auth/me', { token })).user.id as string;
    return { id, token, call: as(token) };
  }
  const priya = await member('Priya');
  const senthil = await member('Senthil');
  const harish = await member('Harish');
  const rules = (extra: Json = {}) =>
    call('/api/v1/hr/rules', 'PUT', { outOfRadius: 'EXCEPTION', shiftStart: '09:00', shiftEnd: '18:00', lateGraceMinutes: 10, weeklyOffs: [], defaultRadiusM: 200, ...extra });

  // ---------- masters ----------
  assert.equal((await rules()).status, 200);
  const projects = data(await call('/api/v1/hr/masters', 'POST', { kind: 'DEPARTMENT', name: 'Projects' }));
  const engineerRole = data(await call('/api/v1/hr/masters', 'POST', { kind: 'DESIGNATION', name: 'Site Engineer' }));
  const seniorRole = data(await call('/api/v1/hr/masters', 'POST', { kind: 'DESIGNATION', name: 'Senior Site Engineer' }));
  assert.equal(code(await call('/api/v1/hr/masters', 'POST', { kind: 'DEPARTMENT', name: ' projects ' })), 'DUPLICATE');
  const ho = data(await call('/api/v1/hr/sites', 'POST', { code: 'ho', name: 'Head office', radiusM: 200, ...HO }));
  assert.equal(ho.code, 'HO');
  assert.equal(code(await call('/api/v1/hr/sites', 'POST', { code: 'X', name: 'Half', radiusM: 200, latitude: 13 })), 'VALIDATION_ERROR');
  const cl = data(await call('/api/v1/hr/leave-types', 'POST', { code: 'cl', name: 'Casual leave', annualDays: 12, paid: true, allowHalfDay: true }));
  data(await call('/api/v1/hr/leave-types', 'POST', { code: 'LOP', name: 'Loss of pay', annualDays: 0, paid: false, allowHalfDay: true }));
  await call('/api/v1/hr/holidays', 'POST', { date: addDays(today, 10), name: 'Founders day' });

  // ---------- employees ----------
  const joiningDate = addDays(today, -30);
  const employee = (body: Json) =>
    call('/api/v1/hr/employees', 'POST', { employmentType: 'PERMANENT', joiningDate, departmentId: projects.id, designationId: engineerRole.id, ...body });
  const priyaEmp = data(await employee({ firstName: 'Priya', userId: priya.id })).employee as Json;
  assert.equal(priyaEmp.code, 'EMP-0001');
  const senthilEmp = data(await employee({ firstName: 'Senthil', userId: senthil.id, managerId: priyaEmp.id })).employee as Json;
  assert.equal(senthilEmp.manager.name, 'Priya');
  const labour = data(await employee({ firstName: 'Ravi', lastName: 'Kumar', employmentType: 'CONTRACT' })).employee as Json;
  assert.equal(labour.hasLogin, false);
  assert.equal(code(await employee({ firstName: 'Dup', userId: senthil.id })), 'USER_ALREADY_LINKED');
  assert.equal((await harish.call('/api/v1/hr/employees')).status, 403, 'members need hr.read');
  const linkable = data(await call('/api/v1/hr/linkable-users')) as unknown as Json[];
  assert.ok(linkable.some((user) => user.id === harish.id) && !linkable.some((user) => user.id === senthil.id));
  assert.equal(code(await call(`/api/v1/hr/employees/${priyaEmp.id}/change`, 'POST', {
    departmentId: projects.id, designationId: engineerRole.id, managerId: senthilEmp.id, effectiveDate: today,
  })), 'MANAGER_CYCLE');

  // ---------- site access ----------
  assert.equal(data(await harish.call('/api/v1/hr/me')).employee, null, 'no profile linked');
  const noSite = await senthil.call('/api/v1/hr/me/punch', 'POST', { siteId: ho.id, type: 'IN', ...near });
  assert.equal(code(noSite), 'SITE_NOT_ASSIGNED');
  const request = data(await senthil.call('/api/v1/hr/me/site-requests', 'POST', { siteId: ho.id, validFrom: today, reason: 'Weekly review at HO' }));
  assert.equal(request.status, 'REQUESTED');
  assert.equal(code(await senthil.call('/api/v1/hr/me/site-requests', 'POST', { siteId: ho.id, validFrom: today, reason: 'Again' })), 'ASSIGNMENT_OVERLAP');
  assert.equal((await senthil.call(`/api/v1/hr/site-requests/${request.id}/decision`, 'POST', { decision: 'APPROVE' })).status, 403);
  assert.equal(data(await call(`/api/v1/hr/site-requests/${request.id}/decision`, 'POST', { decision: 'APPROVE' })).status, 'ACTIVE');
  await call('/api/v1/hr/assignments', 'POST', { employeeId: priyaEmp.id, siteId: ho.id, validFrom: joiningDate });

  // ---------- punching and geofence ----------
  assert.equal(code(await senthil.call('/api/v1/hr/me/punch', 'POST', { siteId: ho.id, type: 'IN' })), 'LOCATION_REQUIRED');
  assert.equal(code(await senthil.call('/api/v1/hr/me/punch', 'POST', { siteId: ho.id, type: 'OUT', ...near })), 'NOT_IN');
  const punchIn = data(await senthil.call('/api/v1/hr/me/punch', 'POST', { siteId: ho.id, type: 'IN', ...near, accuracyM: 12 }));
  assert.equal(punchIn.punch.status, 'VALID');
  assert.ok(punchIn.punch.distanceM > 40 && punchIn.punch.distanceM < 70, `distance ${punchIn.punch.distanceM}`);
  assert.equal(punchIn.me.today.punchedIn, true);
  assert.equal(code(await senthil.call('/api/v1/hr/me/punch', 'POST', { siteId: ho.id, type: 'IN', ...near })), 'ALREADY_IN');
  const punchOut = data(await senthil.call('/api/v1/hr/me/punch', 'POST', { siteId: ho.id, type: 'OUT', ...far, note: 'Left from the client meeting' }));
  assert.equal(punchOut.punch.status, 'EXCEPTION');
  assert.match(punchOut.punch.exceptionReason, /allowed 200 m/);
  assert.equal(punchOut.me.today.status, 'IN_PROGRESS', 'an exception does not count until approved');
  assert.equal(punchOut.me.today.pendingExceptions, 1);

  const exceptions = data(await call('/api/v1/hr/exceptions'));
  assert.equal(exceptions.punches.length, 1);
  assert.equal((await senthil.call(`/api/v1/hr/punches/${punchOut.punch.id}/decision`, 'POST', { decision: 'APPROVE' })).status, 403);
  assert.equal(code(await call(`/api/v1/hr/punches/${punchOut.punch.id}/decision`, 'POST', { decision: 'REJECT' })), 'VALIDATION_ERROR');
  await call(`/api/v1/hr/punches/${punchOut.punch.id}/decision`, 'POST', { decision: 'APPROVE', remarks: 'Verified with PM' });
  const me = data(await senthil.call('/api/v1/hr/me'));
  assert.equal(me.today.status, 'PRESENT');
  assert.equal(me.punchSites.length, 1);

  await rules({ outOfRadius: 'BLOCK' });
  assert.equal(code(await priya.call('/api/v1/hr/me/punch', 'POST', { siteId: ho.id, type: 'IN', ...far })), 'OUT_OF_GEOFENCE');
  assert.equal(data(await priya.call('/api/v1/hr/me/punch', 'POST', { siteId: ho.id, type: 'IN', ...HO })).punch.status, 'VALID');
  await rules();

  // ---------- regularisation ----------
  assert.equal(code(await senthil.call('/api/v1/hr/me/regularisations', 'POST', { workDate: yesterday, siteId: ho.id, inTime: '09:05', outTime: '18:10', reason: 'Not yet on HO' })), 'SITE_NOT_ASSIGNED');
  const reg = data(await senthil.call('/api/v1/hr/me/regularisations', 'POST', { workDate: yesterday, inTime: '09:05', outTime: '18:10', reason: 'Phone battery died' }));
  assert.equal(reg.status, 'PENDING');
  assert.equal(code(await senthil.call('/api/v1/hr/me/regularisations', 'POST', { workDate: yesterday, inTime: '09:00', outTime: '18:00', reason: 'Again' })), 'ALREADY_REQUESTED');
  assert.equal(code(await senthil.call('/api/v1/hr/me/regularisations', 'POST', { workDate: addDays(today, 1), inTime: '09:00', outTime: '18:00', reason: 'Future' })), 'FUTURE_DATE');
  await call(`/api/v1/hr/regularisations/${reg.id}/decision`, 'POST', { decision: 'APPROVE' });
  const month = data(await senthil.call(`/api/v1/hr/me/attendance?month=${yesterday.slice(0, 7)}`));
  const day = month.days.find((item: Json) => item.date === yesterday);
  assert.equal(day.status, 'PRESENT');
  assert.equal(day.regularised, true);
  assert.equal(day.hours, 9.08);
  const absentDay = month.days.find((item: Json) => item.date === addDays(joiningDate, 1) && item.date < yesterday);
  if (absentDay) assert.equal(absentDay.status, 'ABSENT');

  const register = data(await call(`/api/v1/hr/attendance?date=${today}`));
  assert.equal(register.rows.length, 3);
  assert.equal(register.rows.find((row: Json) => row.employee.id === senthilEmp.id).status, 'PRESENT');
  assert.equal(register.rows.find((row: Json) => row.employee.id === labour.id).status, 'NOT_MARKED');

  // ---------- leave ----------
  const from = addDays(today, 9);
  const to = addDays(today, 11);
  const leave = data(await senthil.call('/api/v1/hr/me/leave-requests', 'POST', { leaveTypeId: cl.id, fromDate: from, toDate: to, reason: 'Family function' }));
  assert.equal(leave.days, 2, 'the holiday in between is not counted');
  assert.match(leave.code, /^SIPL-LV-\d{4}-0001$/);
  assert.equal(code(await senthil.call('/api/v1/hr/me/leave-requests', 'POST', { leaveTypeId: cl.id, fromDate: to, toDate: to, reason: 'Overlap' })), 'LEAVE_OVERLAP');
  assert.equal(code(await senthil.call('/api/v1/hr/me/leave-requests', 'POST', { leaveTypeId: cl.id, fromDate: addDays(today, 20), toDate: addDays(today, 21), halfDay: true, reason: 'Half' })), 'INVALID_HALF_DAY');
  assert.equal(code(await senthil.call('/api/v1/hr/me/leave-requests', 'POST', { leaveTypeId: cl.id, fromDate: addDays(today, 10), toDate: addDays(today, 10), reason: 'Holiday' })), 'NO_WORKING_DAYS');
  if (addDays(today, 40).slice(0, 4) === addDays(today, 52).slice(0, 4)) {
    assert.equal(code(await senthil.call('/api/v1/hr/me/leave-requests', 'POST', { leaveTypeId: cl.id, fromDate: addDays(today, 40), toDate: addDays(today, 52), reason: 'Long trip' })), 'INSUFFICIENT_BALANCE');
  }
  assert.equal(code(await senthil.call(`/api/v1/hr/leave-requests/${leave.id}/decision`, 'POST', { decision: 'APPROVE' })), 'SAME_PERSON');
  assert.equal((await harish.call(`/api/v1/hr/leave-requests/${leave.id}/decision`, 'POST', { decision: 'APPROVE' })).status, 403, 'not the manager');
  const team = data(await priya.call('/api/v1/hr/me')).team;
  assert.equal(team.pendingLeave.length, 1);
  assert.equal(team.pendingLeave[0].can.decide, true);
  assert.equal(data(await priya.call(`/api/v1/hr/leave-requests/${leave.id}/decision`, 'POST', { decision: 'APPROVE' })).status, 'APPROVED', 'manager approves');
  const balance = data(await senthil.call('/api/v1/hr/me')).leaveBalances.find((item: Json) => item.leaveType.code === 'CL');
  if (from.slice(0, 4) === today.slice(0, 4)) {
    assert.deepEqual([balance.entitlement, balance.taken, balance.pending, balance.available], [12, 2, 0, 10]);
  }
  const onBehalf = data(await call('/api/v1/hr/leave-requests', 'POST', { employeeId: labour.id, leaveTypeId: cl.id, fromDate: today, toDate: today, halfDay: true, reason: 'Medical' }));
  assert.equal(onBehalf.days, 0.5);
  await call(`/api/v1/hr/leave-requests/${onBehalf.id}/decision`, 'POST', { decision: 'APPROVE' });
  const labourToday = data(await call(`/api/v1/hr/attendance?date=${today}`)).rows.find((row: Json) => row.employee.id === labour.id);
  assert.equal(labourToday.status, 'ON_LEAVE');

  // ---------- lifecycle ----------
  const promoted = data(await call(`/api/v1/hr/employees/${senthilEmp.id}/change`, 'POST', {
    departmentId: projects.id, designationId: seniorRole.id, managerId: priyaEmp.id, effectiveDate: today, remarks: 'Annual review',
  }));
  assert.equal(promoted.employee.designation.name, 'Senior Site Engineer');
  assert.equal(promoted.events[0].type, 'ROLE_CHANGED');
  const separated = data(await call(`/api/v1/hr/employees/${senthilEmp.id}/separate`, 'POST', { separationDate: addDays(today, 5), reason: 'Resigned for higher studies' }));
  assert.equal(separated.employee.status, 'ON_NOTICE');
  assert.equal(separated.assignments[0].validTo, addDays(today, 5));
  const cancelledLeave = data(await call(`/api/v1/hr/leave-requests?employeeId=${senthilEmp.id}`)).requests[0];
  assert.equal(cancelledLeave.status, 'CANCELLED', 'leave after the last day is cancelled');
  const rejoined = data(await call(`/api/v1/hr/employees/${senthilEmp.id}/rejoin`, 'POST', { rejoinDate: today, remarks: 'Withdrew resignation' }));
  assert.equal(rejoined.employee.status, 'ACTIVE');
  assert.deepEqual(rejoined.events.map((event: Json) => event.type).slice(0, 3), ['REJOINED', 'SEPARATED', 'ROLE_CHANGED']);

  const summary = data(await call('/api/v1/hr/summary'));
  assert.equal(summary.headcount.active, 3);
  assert.equal(summary.headcount.noLogin, 1);
  assert.equal(summary.queues.punchExceptions, 0);
  assert.equal(summary.today.present, 2);
  assert.equal(summary.today.onLeave, 1);
});
