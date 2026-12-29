import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createServer as createSocketServer } from 'node:net';
import test from 'node:test';
import { demoCaller, populateDemo, type DemoUser } from '../../scripts/demo-data.js';
import { remindTenant } from '../../modules/notifications/services/reminder.service.js';
import { sendPendingEmails, useEmailSender } from '../../modules/notifications/services/email.service.js';
import { useTallyUrl } from '../../services/accounting-adapter/index.js';
import { readReply } from '../../services/accounting-adapter/tally-prime.js';
import { smtpSender, type EmailMessage } from '../../services/notification/smtp.js';
import { addDays, localToday } from '../../shared/utils/people.js';
import { api, listen, type ApiResult } from '../support/http.js';
import { MemoryStore } from '../support/memory-store.js';

type Json = Record<string, any>;
const password = 'Valid-pass-1';
const data = (result: ApiResult) => result.body?.data as Json;
const code = (result: ApiResult) => result.body?.error?.code as string | undefined;
const today = localToday();
const lastMonth = (() => {
  const [year, month] = today.split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 2, 1)).toISOString().slice(0, 7);
})();

async function setup() {
  const store = new MemoryStore();
  const server = await listen(store);
  const call = (path: string, token: string, method = 'GET', body?: Json) => api(server.base, `/api/v1${path}`, { method, token, ...(body ? { body } : {}) });
  const registered = await api(server.base, '/api/v1/auth/register', { method: 'POST', body: { email: 'admin@gaps.test', password, firstName: 'Anu', lastName: 'Admin' } });
  const created = await call('/tenants', data(registered).accessToken, 'POST', { name: 'Gaps & Co' });
  const admin = data(created).accessToken as string;
  const tenantId = data(created).tenant.id as string;
  async function member(name: string) {
    const email = `${name.toLowerCase()}@gaps.test`;
    const own = data(await api(server.base, '/api/v1/auth/register', { method: 'POST', body: { email, password, firstName: name, lastName: 'Test' } })).accessToken as string;
    const invite = data(await call(`/tenants/${tenantId}/invitations`, admin, 'POST', { email, roleCode: 'member' }));
    await call('/invitations/accept', own, 'POST', { token: new URL(invite.invitePath, 'http://localhost').searchParams.get('token') });
    return data(await call('/tenants/switch', own, 'POST', { tenantId })).accessToken as string;
  }
  const idOf = async (token: string) => data(await call('/auth/me', token)).user.id as string;
  const upload = (path: string, token: string, category: string, name: string, type: string, bytes: string) => {
    const form = new FormData();
    form.set('category', category);
    form.set('file', new Blob([bytes], { type }), name);
    return fetch(`${server.base}/api/v1${path}`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
  };
  return { store, server, call, admin, tenantId, member, idOf, upload };
}

test('payroll: salary to approved payslip, with reviews, separation of duties and privacy', async (t) => {
  const { store, server, call, admin, tenantId, member, idOf, upload } = await setup();
  t.after(() => server.close());
  const payer = await member('Priya');
  const worker = await member('Senthil');
  await call('/hr/rules', admin, 'PUT', { outOfRadius: 'EXCEPTION', shiftStart: '09:00', shiftEnd: '18:00', lateGraceMinutes: 10, weeklyOffs: [0], defaultRadiusM: 200 });
  const joiningDate = `${lastMonth}-01`;
  const employee = async (firstName: string, userId: string | null) => data(await call('/hr/employees', admin, 'POST', { firstName, ...(userId ? { userId } : {}), employmentType: 'PERMANENT', joiningDate })).employee as Json;
  const boss = await employee('Anu', await idOf(admin));
  const senthil = await employee('Senthil', await idOf(worker));

  assert.equal((await call('/payroll/runs', worker)).status, 403);
  const components = async (body: Json) => data(await call('/payroll/components', admin, 'POST', body)).components as Json[];
  await components({ code: 'BASIC', name: 'Basic', kind: 'EARNING', method: 'FIXED' });
  const basic = (await components({ code: 'BONUS', name: 'Site allowance', kind: 'EARNING', method: 'FIXED', proRata: false })).find((item) => item.code === 'BASIC')!;
  const list = await components({ code: 'PF', name: 'Provident fund', kind: 'DEDUCTION', method: 'PERCENT_OF_COMPONENT', baseComponentId: basic.id, defaultValue: '12', maxAmount: '1800' });
  const id = (value: string) => list.find((item) => item.code === value)!.id as string;
  const lines = [{ componentId: id('BASIC'), value: '30000' }, { componentId: id('BONUS'), value: '2000' }, { componentId: id('PF'), value: '12' }];
  assert.equal((await call(`/payroll/salaries/${boss.id}`, admin, 'PUT', { month: lastMonth, lines })).status, 403, 'not their own salary');
  assert.equal(code(await call(`/payroll/salaries/${senthil.id}`, admin, 'PUT', { month: lastMonth, lines: [lines[2]!] })), 'BASE_MISSING');
  assert.equal((await call(`/payroll/salaries/${senthil.id}`, admin, 'PUT', { month: lastMonth, lines })).status, 200);

  const run = data(await call('/payroll/runs', admin, 'POST', { month: lastMonth }));
  const runId = run.run.id as string;
  assert.equal(run.run.employeeCount, 1);
  const slip = run.payslips[0] as Json;
  // No punches: every working day is absent and unpaid, weekly offs are paid.
  assert.ok(Number(slip.days.paidDays) < Number(slip.days.totalDays));
  const share = Number(slip.days.paidDays) / Number(slip.days.totalDays);
  assert.ok(Math.abs(Number(slip.gross) - (30000 * share + 2000)) < 0.02, `gross ${slip.gross}`);
  assert.equal((Number(slip.gross) - Number(slip.deductions)).toFixed(2), slip.net);
  await call('/settings/rules', admin, 'PUT', { values: { payroll_absent_unpaid: 'false' } });
  const full = data(await call(`/payroll/runs/${runId}/recalculate`, admin, 'POST'));
  assert.equal(full.run.gross, '32000.00');
  assert.equal(full.run.deductions, '1800.00', 'capped at the maximum');
  const adjusted = data(await call(`/payroll/payslips/${slip.id}/adjustments`, admin, 'PUT', { adjustments: [{ kind: 'DEDUCTION', label: 'Advance recovered', amount: '1000' }] }));
  assert.equal(adjusted.run.net, '29200.00');

  // HR review comes first.
  const type = data(await call('/hr/leave-types', admin, 'POST', { code: 'CL', name: 'Casual leave', annualDays: 12, paid: true, allowHalfDay: true }));
  const leave = data(await call(`/hr/leave-requests`, admin, 'POST', { employeeId: senthil.id, leaveTypeId: type.id, fromDate: `${lastMonth}-05`, toDate: `${lastMonth}-05`, halfDay: false, reason: 'Family function' }));
  assert.equal(leave.status, 'PENDING', JSON.stringify(leave));
  assert.equal((await call(`/payroll/runs/${runId}/submit`, admin, 'POST')).status, 409);
  await call(`/hr/leave-requests/${leave.id}/decision`, admin, 'POST', { decision: 'APPROVE' });
  assert.equal(data(await call(`/payroll/runs/${runId}/submit`, admin, 'POST')).run.status, 'SUBMITTED');
  assert.equal(code(await call(`/payroll/runs/${runId}/decision`, admin, 'POST', { decision: 'APPROVE' })), 'SAME_PERSON');
  assert.equal(data(await call('/payroll/my-payslips', worker)).payslips.length, 0, 'not visible before approval');
  assert.equal((await call(`/payroll/payslips/${slip.id}`, worker)).status, 404);
  store.grantPermission(tenantId, 'member', 'payroll.approve');
  assert.equal(data(await call(`/payroll/runs/${runId}/decision`, payer, 'POST', { decision: 'APPROVE' })).run.status, 'APPROVED');
  const mine = data(await call('/payroll/my-payslips', worker)).payslips as Json[];
  assert.equal(mine[0]!.net, '29200.00');
  assert.ok((data(await call('/notifications', worker)).notifications as Json[]).some((item) => item.event === 'payslip' && item.link === `payslip:${slip.id}`));
  const audit = JSON.stringify(data(await call('/settings/audit', admin)).entries);
  assert.ok(!audit.includes('30000'), 'pay is not in the audit log');

  // Employee papers: HR and the employee only.
  const path = `/documents/EMPLOYEE/${senthil.id}`;
  assert.equal((await upload(path, worker, 'ID_PROOF', 'id.pdf', 'application/pdf', '%PDF-1.4 id')).status, 403);
  assert.equal((await upload(path, admin, 'ID_PROOF', 'id.exe', 'application/x-msdownload', 'MZ')).status, 422);
  assert.equal((await upload(path, admin, 'ID_PROOF', 'id.pdf', 'application/pdf', '%PDF-1.4 id')).status, 201);
  const own = data(await call(path, worker));
  assert.deepEqual([own.documents.length, own.can.upload, own.can.remove], [1, false, false]);
  assert.equal((await call(path, payer)).status, 404);
  assert.equal((await call(`/documents/file/${own.documents[0].id}`, payer)).status, 404);
  const file = await fetch(`${server.base}/api/v1/documents/file/${own.documents[0].id}`, { headers: { authorization: `Bearer ${worker}` } });
  assert.equal(await file.text(), '%PDF-1.4 id');
  assert.equal((await call(`/documents/file/${own.documents[0].id}`, admin, 'DELETE')).status, 200);
});

test('full project flow: notifications, PO charges, TallyPrime export and dashboards', async (t) => {
  const { store, server, call, admin: adminToken, tenantId, member, idOf, upload } = await setup();
  t.after(() => server.close());
  t.after(() => { useEmailSender(null); useTallyUrl(undefined); });
  const managerToken = await member('Priya');
  const engineerToken = await member('Senthil');
  const outsider = await member('Omar');
  const user = async (token: string): Promise<DemoUser> => ({ id: await idOf(token), call: demoCaller(server.base, token) });
  const [admin, manager, engineer] = [await user(adminToken), await user(managerToken), await user(engineerToken)];
  for (const permission of ['po.approve', 'po.approve_director', 'po.approve_md', 'grn.manage', 'grn.approve', 'payments.approve', 'invoices.approve_exception', 'vendors.approve']) store.grantPermission(tenantId, 'member', permission);
  const demo = await populateDemo({ admin, manager, engineer }, () => undefined);
  const inbox = async (token: string) => data(await call('/notifications', token)) as Json;

  await t.test('the right people hear about approvals and decisions, once, and can mark them read', async () => {
    const managers = await inbox(managerToken);
    assert.ok((managers.notifications as Json[]).some((item) => item.event === 'approval_needed' && String(item.link).startsWith('indent:')));
    assert.ok(((await inbox(engineerToken)).notifications as Json[]).some((item) => item.event === 'decision' && String(item.link).startsWith('indent:')));
    const approvals = (managers.notifications as Json[]).filter((item) => item.event === 'approval_needed');
    assert.ok(approvals.some((item) => item.read) && approvals.some((item) => !item.read), 'a notice clears itself once the step is decided');
    const first = managers.notifications.find((item: Json) => !item.read) as Json;
    const unread = managers.unread as number;
    await call(`/notifications/${first.id}/read`, outsider, 'POST');
    assert.equal((await inbox(managerToken)).unread, unread, 'someone else cannot mark it');
    await call(`/notifications/${first.id}/read`, managerToken, 'POST');
    assert.equal((await inbox(managerToken)).unread, unread - 1);
    await call('/notifications/read-all', managerToken, 'POST');
    assert.equal((await inbox(managerToken)).unread, 0);
  });

  await t.test('material more than 30% over the project BOQ is escalated and the rejection reason reaches the requester', async () => {
    const options = await engineer.call(`/indents/options?projectId=${demo.projectId}`);
    const item = options.items[0] as Json;
    const boqQty = Number(item.boqQuantity);
    const raised = await engineer.call('/indents', 'POST', {
      projectId: demo.projectId, requiredBy: addDays(today, 10), deliveryLocation: 'Site', purpose: 'Large extra area',
      lines: [{ boqItemId: item.boqItemId, quantity: String(Math.ceil(boqQty * 20)), justification: 'Client added a floor' }],
    });
    const indentId = raised.indent.id as string;
    await engineer.call(`/indents/${indentId}/submit`, 'POST');
    assert.ok(((await inbox(adminToken)).notifications as Json[]).some((entry) => entry.event === 'major_exception' && entry.link === `indent:${indentId}`), 'management is told');
    await manager.call(`/indents/${indentId}/decision`, 'POST', { decision: 'REJECT', remarks: 'Get the client change order first' });
    const decision = ((await inbox(engineerToken)).notifications as Json[]).find((entry) => entry.link === `indent:${indentId}` && entry.event === 'decision')!;
    assert.match(decision.body, /change order first/);
  });

  await t.test('reminders are written once, routing and email follow the settings', async () => {
    const later = new Date(Date.now() + 14 * 86_400_000);
    assert.ok((await remindTenant(store, tenantId, later)) > 0);
    assert.equal(await remindTenant(store, tenantId, later), 0, 'the same reminder is not repeated');
    assert.equal((await call('/notifications/settings', managerToken, 'PUT', { email: true, events: [] })).status, 403);
    const settings = data(await call('/notifications/settings', adminToken));
    assert.equal(settings.email.configured, false);
    const events = settings.events.map((event: Json) => ({ key: event.key, enabled: event.key !== 'progress', email: true, roleIds: [] }));
    assert.equal((await call('/notifications/settings', adminToken, 'PUT', { email: true, events })).status, 200);
    const sent: EmailMessage[] = [];
    useEmailSender(async (message) => { sent.push(message); });
    const lead = data(await call('/leads', adminToken, 'POST', {
      title: 'Email', source: 'REFERRAL', leadDate: today, ownerUserId: manager.id, companyName: 'Mail Client', contactPerson: 'Person', email: 'mail@client.example.com', mobile: null, projectName: 'Email', projectType: 'COMMERCIAL',
    })).lead as Json;
    await sendPendingEmails(store, tenantId);
    assert.equal(sent.length, 1);
    assert.equal(sent[0]!.to, 'priya@gaps.test');
    assert.match(sent[0]!.subject, new RegExp(lead.code));
    assert.equal(await sendPendingEmails(store, tenantId), 0);
  });

  await t.test('the SMTP client talks to a mail server', async () => {
    let received = '';
    const mail = createSocketServer((socket) => {
      let body = false;
      socket.write('220 test\r\n');
      socket.on('data', (chunk) => {
        const text = chunk.toString();
        received += text;
        if (body) {
          if (text.endsWith('\r\n.\r\n')) { body = false; socket.write('250 ok\r\n'); }
        } else if (text.startsWith('DATA')) { body = true; socket.write('354 go\r\n'); }
        else if (text.startsWith('QUIT')) socket.end('221 bye\r\n');
        else socket.write('250 ok\r\n');
      });
      socket.on('error', () => undefined);
    });
    await new Promise<void>((resolve) => mail.listen(0, '127.0.0.1', resolve));
    const { port } = mail.address() as { port: number };
    await smtpSender({ host: '127.0.0.1', port, from: 'Workflow <no-reply@gaps.test>' })({ to: 'a@gaps.test', subject: 'Hello\r\nBcc: x@evil.test', text: 'Line one\n.hidden' });
    mail.close();
    assert.match(received, /RCPT TO:<a@gaps\.test>/);
    assert.ok(!/^Bcc:/m.test(received), 'a subject cannot add headers');
  });

  await t.test('PO charges are itemised, need a description when "other", and add up', async () => {
    const orders = (await admin.call('/procurement/purchase-orders?page=1&pageSize=50')).purchaseOrders as Json[];
    const po = await admin.call(`/procurement/purchase-orders/${orders.find((row) => row.status === 'RELEASED')!.id}/revise`, 'POST', { reason: 'Add charges' });
    const body = (charges: Json[]) => ({
      deliveryLocation: po.po.deliveryLocation, deliveryDate: addDays(today, 10), paymentTerms: po.po.paymentTerms, otherTerms: null, freight: '0', otherCharges: '0', charges,
      lines: po.lines.map((line: Json) => ({ id: line.id, quantity: line.quantity, rate: line.rate, taxPercent: line.taxPercent })),
    });
    const path = `/procurement/purchase-orders/${po.po.id}`;
    assert.equal((await call(path, adminToken, 'PUT', body([{ type: 'OTHER', description: null, amount: '10' }]))).status, 422);
    const result = await call(path, adminToken, 'PUT', body([{ type: 'TRANSPORT', description: 'Lorry', amount: '1500' }, { type: 'LOADING_UNLOADING', description: null, amount: '250.50' }]));
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const saved = data(result);
    assert.equal(saved.po.freight, '1500.00');
    assert.equal(saved.po.otherCharges, '250.50');
    assert.equal(saved.charges.length, 2);
  });

  await t.test('GRN and invoice documents follow the access of the record', async () => {
    const grn = ((await admin.call('/stores/grns?page=1&pageSize=5')).grns as Json[])[0]!;
    assert.equal((await upload(`/documents/GRN/${grn.id}`, engineerToken, 'DELIVERY_CHALLAN', 'dc.pdf', 'application/pdf', '%PDF-1.4 dc')).status, 201);
    const invoice = ((await admin.call('/accounts/invoices?page=1&pageSize=5')).invoices as Json[])[0]!;
    assert.equal((await upload(`/documents/INVOICE/${invoice.id}`, adminToken, 'INVOICE', 'bill.pdf', 'application/pdf', '%PDF-1.4 bill')).status, 201);
    const stored = data(await call(`/documents/INVOICE/${invoice.id}`, adminToken));
    assert.equal(stored.can.remove, false, 'kept once the invoice has left draft');
  });

  await t.test('verified invoices and payments go to TallyPrime once, balanced, and failures can be retried', async () => {
    assert.equal((await call('/accounting', outsider)).status, 403);
    assert.equal((await call('/settings/rules', adminToken, 'PUT', { values: { tally_state_code: 'TN' } })).status, 422);
    await call('/settings/rules', adminToken, 'PUT', { values: { tally_company: 'Gaps & Co', tally_state_code: '33' } });
    const before = data(await call('/accounting', adminToken));
    assert.ok(before.waiting.invoices > 0 && before.waiting.payments > 0 && before.waiting.vendors > 0, JSON.stringify(before.waiting));
    assert.equal(code(await call('/accounting/exports', adminToken, 'POST', { mode: 'POST' })), 'NOT_CONNECTED');
    const exported = data(await call('/accounting/exports', adminToken, 'POST', { mode: 'FILE' }));
    assert.equal(exported.waiting.invoices, 0);
    assert.equal(exported.batches[0].invoices, before.waiting.invoices);
    assert.equal(code(await call('/accounting/exports', adminToken, 'POST', { mode: 'FILE' })), 'NOTHING_TO_EXPORT');
    const file = await fetch(`${server.base}/api/v1/accounting/exports/${exported.batchId}/file`, { headers: { authorization: `Bearer ${adminToken}` } });
    const xml = await file.text();
    assert.match(xml, /<SVCURRENTCOMPANY>Gaps &amp; Co<\/SVCURRENTCOMPANY>/);
    const vouchers = xml.split('<VOUCHER ').slice(1);
    assert.equal(vouchers.length, before.waiting.invoices + before.waiting.payments);
    for (const voucher of vouchers) {
      const entries = [...voucher.matchAll(/<ALLLEDGERENTRIES\.LIST>.*?<AMOUNT>(-?[\d.]+)<\/AMOUNT>/g)].map((match) => Math.round(Number(match[1]) * 100));
      assert.ok(entries.length >= 2);
      assert.equal(entries.reduce((sum, value) => sum + value, 0), 0, 'debits equal credits');
    }

    // The same records again, to a server that refuses the first purchase voucher.
    for (const entry of await store.office.accountingEntries.list(tenantId)) await store.office.accountingEntries.remove(tenantId, entry.id);
    let refuse = true;
    const tally = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => { body += String(chunk); });
      request.on('end', () => {
        const bad = refuse && body.includes('VCHTYPE="Purchase"');
        response.end(bad ? '<RESPONSE><CREATED>0</CREATED><ERRORS>1</ERRORS><LINEERROR>Ledger Purchases does not exist!</LINEERROR></RESPONSE>' : '<RESPONSE><CREATED>1</CREATED><ALTERED>0</ALTERED><ERRORS>0</ERRORS></RESPONSE>');
      });
    });
    await new Promise<void>((resolve) => tally.listen(0, '127.0.0.1', resolve));
    useTallyUrl(`http://127.0.0.1:${(tally.address() as { port: number }).port}`);
    const posted = data(await call('/accounting/exports', adminToken, 'POST', { mode: 'POST' }));
    assert.equal(posted.failed, before.waiting.invoices);
    assert.equal(posted.waiting.payments, 0);
    assert.match(posted.invoices[0].error, /does not exist/);
    refuse = false;
    const retried = data(await call('/accounting/exports', adminToken, 'POST', { mode: 'POST' }));
    assert.deepEqual([retried.failed, retried.waiting.invoices], [0, 0]);
    tally.closeAllConnections();
    tally.close();
    assert.equal(readReply('<html>not tally</html>').ok, false);
  });

  await t.test('each dashboard loads, agrees with its report, and respects access', async () => {
    const overview = data(await call('/dashboard', adminToken));
    assert.deepEqual(overview.sections.map((item: Json) => item.key), ['management', 'bd', 'tenders', 'projects', 'procurement', 'stores', 'accounts', 'hr', 'me']);
    const sections: Record<string, Json> = {};
    for (const { key } of overview.sections as Json[]) {
      const result = await call(`/dashboard/${key}`, adminToken);
      assert.equal(result.status, 200, `${key}: ${JSON.stringify(result.body)}`);
      sections[key] = data(result);
      for (const table of data(result).tables as Json[]) for (const row of table.rows as Json[]) for (const column of table.columns as Json[]) assert.ok(column.key in row, `${key}/${table.title}.${column.key}`);
    }
    const tile = (key: string, label: string) => (sections[key]!.tiles as Json[]).find((item) => item.label === label)!.value;
    const outstanding = data(await call('/reports/vendor-outstanding', adminToken)).kpis[0].value;
    assert.equal(tile('management', 'Vendor outstanding'), outstanding);
    const { totals } = data(await call('/accounts/project-costs', adminToken));
    assert.deepEqual(sections.management!.flow.map((step: Json) => step.value), [totals.committed, totals.received, totals.invoiced, totals.paid]);
    assert.equal(data(await call('/dashboard/projects', outsider)).flow, null, 'no purchase money for site users');
    const own = data(await call('/dashboard', outsider));
    assert.ok(!own.sections.some((item: Json) => ['management', 'bd', 'tenders', 'hr'].includes(item.key)));
    assert.equal((await call('/dashboard/management', outsider)).status, 403);
    assert.equal((await call('/dashboard/hr', outsider)).status, 403);
    assert.equal((await call('/dashboard/nope', adminToken)).status, 404);
    assert.equal((sections.projects!.tables[0].rows as Json[]).length > 0, true);
    assert.equal(data(await call('/dashboard/projects', outsider)).tables[0].rows.length, 0, 'not on any team');
    const queue = data(await call('/dashboard', managerToken)).approvals;
    assert.ok(queue.total > 0 && queue.items.every((item: Json) => item.link));
  });
});
