import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, localToday } from '../../shared/utils/people.js';
import { api, listen, type ApiResult } from '../support/http.js';
import { MemoryStore } from '../support/memory-store.js';

const password = 'Valid-pass-1';
type Json = Record<string, any>;
const data = (result: ApiResult) => result.body?.data as Json;
const today = localToday();
const stages = (detail: Json) => detail.check.route.map((row: Json) => row.stage);

test('phase 4: indents validated against the BOQ with configurable approval routes', async (t) => {
  const store = new MemoryStore();
  const server = await listen(store);
  t.after(() => server.close());

  const registered = await api(server.base, '/api/v1/auth/register', {
    method: 'POST',
    body: { email: 'md@example.com', password, firstName: 'Meera', lastName: 'Director' },
  });
  const company = await api(server.base, '/api/v1/tenants', { method: 'POST', token: data(registered).accessToken, body: { name: 'MIPL' } });
  const admin = data(company).accessToken as string;
  const tenantId = data(company).tenant.id as string;
  const adminId = data(await api(server.base, '/api/v1/auth/me', { token: admin })).user.id as string;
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
  const head = await member('Harish');
  const manager = await member('Priya');
  const engineer = await member('Senthil');
  const outsider = await member('Olivia');

  // Catalogue, won tender, active project and approved BOQ: ceiling 850 SQM @ 1450, lights 120 NOS @ 2100. Total 14,84,500.
  const categoryId = data(await call('/api/v1/materials/categories', 'POST', { name: 'Ceiling' })).category.id;
  const ceiling = data(await call('/api/v1/materials', 'POST', { description: 'Gypsum ceiling', uom: 'SQM', categoryId })).material.id;
  const lights = data(await call('/api/v1/materials', 'POST', { description: 'LED panel', uom: 'NOS', categoryId })).material.id;
  const acoustic = data(await call('/api/v1/materials', 'POST', { description: 'Acoustic panel', uom: 'SQM', categoryId })).material.id;
  await call(`/api/v1/tenants/${tenantId}`, 'PUT', { settings: { project_setup_approval: 'NONE' } });
  const lead = data(
    await call('/api/v1/leads', 'POST', {
      title: 'Office', source: 'REFERRAL', leadDate: today, ownerUserId: adminId, companyName: 'Client', contactPerson: 'Ravi',
      email: 'ravi@client.test', projectName: 'Office', projectType: 'COMMERCIAL',
    }),
  ).lead as Json;
  await call(`/api/v1/leads/${lead.id}/status`, 'PATCH', { status: 'QUALIFIED' });
  const opp = data(await call('/api/v1/opportunities', 'POST', { leadId: lead.id })).opportunity as Json;
  const tender = data(await call('/api/v1/tenders', 'POST', { opportunityId: opp.id, title: 'Office', receivedDate: today, packages: ['INTERIOR', 'MEP'] })).tender as Json;
  const quote = data(
    await call(`/api/v1/tenders/${tender.id}/quotations`, 'POST', {
      isFinal: true, quotationDate: today,
      lines: [{ package: 'INTERIOR', description: 'Ceiling', uom: 'sqm', quantity: '850', rate: '1450', assumptions: null }],
    }),
  ).quotation as Json;
  await call(`/api/v1/tenders/${tender.id}/quotations/${quote.id}/submit`, 'POST');
  await call(`/api/v1/tenders/${tender.id}/outcome`, 'PATCH', { outcome: 'WIN', closureNotes: 'Won' });
  const project = data(
    await call('/api/v1/projects', 'POST', {
      tenderId: tender.id, name: 'Office fit-out', siteAddress: 'Guindy', startDate: today, endDate: addDays(today, 120),
      projectHeadId: head.id, projectManagerId: manager.id, siteEngineerIds: [engineer.id],
    }),
  ).project as Json;
  await call(`/api/v1/projects/${project.id}/submit`, 'POST');

  const body = (lines: Json[]) => ({ projectId: project.id, requiredBy: addDays(today, 7), deliveryLocation: 'Site store, ground floor', purpose: 'Banquet hall ceiling works', lines });

  await t.test('no indent before the BOQ is approved', async () => {
    const early = await engineer.call('/api/v1/indents', 'POST', body([{ materialId: ceiling, rate: '1450', quantity: '1' }]));
    assert.equal(early.status, 409);
    assert.equal(early.body?.error?.code, 'BOQ_NOT_APPROVED');
  });

  const boqPath = `/api/v1/projects/${project.id}/boq`;
  const baseline = data(
    await manager.call(`${boqPath}/versions`, 'POST', {
      lines: [
        { package: 'INTERIOR', materialId: ceiling, quantity: '850', rate: '1450' },
        { package: 'MEP', materialId: lights, quantity: '120', rate: '2100' },
      ],
    }),
  ).version as Json;
  await manager.call(`${boqPath}/versions/${baseline.id}/submit`, 'POST');
  await head.call(`${boqPath}/versions/${baseline.id}/decision`, 'POST', { decision: 'APPROVE' });
  const options = data(await engineer.call(`/api/v1/indents/options?projectId=${project.id}`));
  const ceilingItem = options.items.find((row: Json) => row.material.id === ceiling).boqItemId as string;
  const lightsItem = options.items.find((row: Json) => row.material.id === lights).boqItemId as string;

  let second = '';
  await t.test('a within-BOQ indent goes Project Manager → Project Head', async () => {
    const draft = data(await engineer.call('/api/v1/indents', 'POST', body([{ boqItemId: ceilingItem, quantity: '300' }])));
    assert.equal(draft.indent.code, `SIPL-IND-${today.slice(0, 4)}-0001`);
    assert.equal(draft.lines[0].classification, 'WITHIN_BOQ');
    assert.equal(draft.lines[0].rate, '1450.00');
    assert.equal(draft.indent.estimatedValue, '435000.00');
    assert.deepEqual(stages(draft), ['PROJECT_MANAGER', 'PROJECT_HEAD']);

    const submitted = data(await engineer.call(`/api/v1/indents/${draft.indent.id}/submit`, 'POST'));
    assert.equal(submitted.indent.status, 'PENDING_APPROVAL');
    assert.equal(submitted.currentStage.stage, 'PROJECT_MANAGER');
    assert.equal((await engineer.call(`/api/v1/indents/${draft.indent.id}/decision`, 'POST', { decision: 'APPROVE' })).body?.error?.code, 'SAME_PERSON');
    assert.equal((await head.call(`/api/v1/indents/${draft.indent.id}/decision`, 'POST', { decision: 'APPROVE' })).status, 403);
    assert.equal(data(await manager.call('/api/v1/indents/approvals')).indents.length, 1);

    await manager.call(`/api/v1/indents/${draft.indent.id}/decision`, 'POST', { decision: 'APPROVE' });
    assert.equal(data(await head.call('/api/v1/indents/approvals')).indents[0].stage, 'PROJECT_HEAD');
    const approved = data(await head.call(`/api/v1/indents/${draft.indent.id}/decision`, 'POST', { decision: 'APPROVE', remarks: 'OK' }));
    assert.equal(approved.indent.status, 'APPROVED');
    assert.deepEqual(approved.approvals.map((row: Json) => [row.stage, row.status]), [['PROJECT_MANAGER', 'APPROVED'], ['PROJECT_HEAD', 'APPROVED']]);

    const after = data(await engineer.call(`/api/v1/indents/options?projectId=${project.id}`));
    const row = after.items.find((item: Json) => item.boqItemId === ceilingItem);
    assert.equal(row.approvedQuantity, '300.000');
    assert.equal(row.balance, '550.000');
  });

  await t.test('a small excess within the tolerance keeps the normal route', async () => {
    const draft = data(await engineer.call('/api/v1/indents', 'POST', body([{ boqItemId: ceilingItem, quantity: '580' }])));
    second = draft.indent.id;
    const line = draft.lines[0];
    assert.equal(line.classification, 'EXCESS_QUANTITY');
    assert.equal(line.priorQuantity, '300.000');
    assert.equal(line.excessQuantity, '30.000');
    assert.equal(line.excessPercent, '3.53');
    assert.equal(draft.indent.varianceFlag, 'NONE');
    assert.deepEqual(stages(draft), ['PROJECT_MANAGER', 'PROJECT_HEAD']);
    await engineer.call(`/api/v1/indents/${second}/submit`, 'POST');
  });

  await t.test('above the threshold adds Director then MD, in order', async () => {
    const draft = data(await engineer.call('/api/v1/indents', 'POST', body([{ boqItemId: lightsItem, quantity: '140' }])));
    assert.equal(draft.lines[0].excessPercent, '16.67');
    assert.equal(draft.indent.varianceFlag, 'ABOVE_THRESHOLD');
    assert.deepEqual(stages(draft), ['PROJECT_MANAGER', 'PROJECT_HEAD', 'DIRECTOR', 'MD']);
    await engineer.call(`/api/v1/indents/${draft.indent.id}/submit`, 'POST');
    await manager.call(`/api/v1/indents/${draft.indent.id}/decision`, 'POST', { decision: 'APPROVE' });
    await head.call(`/api/v1/indents/${draft.indent.id}/decision`, 'POST', { decision: 'APPROVE' });
    assert.equal((await head.call(`/api/v1/indents/${draft.indent.id}/decision`, 'POST', { decision: 'APPROVE' })).status, 403);
    const director = data(await call(`/api/v1/indents/${draft.indent.id}/decision`, 'POST', { decision: 'APPROVE', remarks: 'Client variation expected' }));
    assert.equal(director.currentStage.stage, 'MD');
    const md = data(await call(`/api/v1/indents/${draft.indent.id}/decision`, 'POST', { decision: 'APPROVE' }));
    assert.equal(md.indent.status, 'APPROVED');
  });

  await t.test('send back returns to draft; resubmitting starts a new round', async () => {
    assert.equal((await manager.call(`/api/v1/indents/${second}/decision`, 'POST', { decision: 'SEND_BACK' })).status, 422);
    const back = data(await manager.call(`/api/v1/indents/${second}/decision`, 'POST', { decision: 'SEND_BACK', remarks: 'Reduce to what is needed this month' }));
    assert.equal(back.indent.status, 'DRAFT');
    const edited = data(
      await engineer.call(`/api/v1/indents/${second}`, 'PUT', {
        requiredBy: addDays(today, 10), deliveryLocation: 'Site store', purpose: 'Ceiling, phase 2', lines: [{ boqItemId: ceilingItem, quantity: '500' }],
      }),
    );
    assert.equal(edited.lines[0].classification, 'WITHIN_BOQ');
    const resubmitted = data(await engineer.call(`/api/v1/indents/${second}/submit`, 'POST'));
    assert.equal(resubmitted.indent.round, 2);
    assert.deepEqual(resubmitted.approvals.map((row: Json) => [row.round, row.stage, row.status]), [
      [1, 'PROJECT_MANAGER', 'SENT_BACK'],
      [1, 'PROJECT_HEAD', 'CANCELLED'],
      [2, 'PROJECT_MANAGER', 'PENDING'],
      [2, 'PROJECT_HEAD', 'WAITING'],
    ]);
    await manager.call(`/api/v1/indents/${second}/decision`, 'POST', { decision: 'APPROVE' });
    await head.call(`/api/v1/indents/${second}/decision`, 'POST', { decision: 'APPROVE' });
  });

  await t.test('non-BOQ items need management approval and can be rejected', async () => {
    const draft = data(await engineer.call('/api/v1/indents', 'POST', body([{ materialId: acoustic, rate: '3200', quantity: '10' }])));
    assert.equal(draft.lines[0].classification, 'NON_BOQ');
    assert.deepEqual(stages(draft), ['PROJECT_MANAGER', 'PROJECT_HEAD', 'DIRECTOR', 'MD']);
    await engineer.call(`/api/v1/indents/${draft.indent.id}/submit`, 'POST');
    const rejected = data(await manager.call(`/api/v1/indents/${draft.indent.id}/decision`, 'POST', { decision: 'REJECT', remarks: 'Not in client scope' }));
    assert.equal(rejected.indent.status, 'REJECTED');
    assert.deepEqual(rejected.approvals.map((row: Json) => row.status), ['REJECTED', 'CANCELLED', 'CANCELLED', 'CANCELLED']);
  });

  await t.test('an overall increase above 30% is a major exception', async () => {
    // Approved so far: 300 + 500 ceiling (11,60,000) and 140 lights (2,94,000) = 14,54,000 against 14,84,500.
    const draft = data(await engineer.call('/api/v1/indents', 'POST', body([{ boqItemId: ceilingItem, quantity: '400' }])));
    assert.equal(draft.indent.varianceFlag, 'MAJOR');
    assert.equal(draft.indent.projectVariancePct, '37.02');
    assert.match(draft.check.route[1].reason, /Major exception/);
    const submitted = data(await engineer.call(`/api/v1/indents/${draft.indent.id}/submit`, 'POST'));
    assert.deepEqual(submitted.approvals.map((row: Json) => row.stage), ['PROJECT_MANAGER', 'PROJECT_HEAD', 'DIRECTOR', 'MD']);
    const cancelled = data(await engineer.call(`/api/v1/indents/${draft.indent.id}/cancel`, 'POST', { reason: 'Raised by mistake' }));
    assert.equal(cancelled.indent.status, 'CANCELLED');
    assert.equal(cancelled.approvals.every((row: Json) => row.status === 'CANCELLED'), true);
  });

  await t.test('rules are company settings: project basis, Project Head only on exceptions, either Director or MD', async () => {
    await call(`/api/v1/tenants/${tenantId}`, 'PUT', {
      settings: { indent_variance_basis: 'PROJECT', indent_ph_approval: 'EXCEPTION_ONLY', indent_management_order: 'EITHER' },
    });
    // Lights are already over their line, but the project total stays within 5%.
    const lineOver = data(await engineer.call('/api/v1/indents', 'POST', body([{ boqItemId: lightsItem, quantity: '20' }])));
    assert.equal(lineOver.lines[0].classification, 'EXCESS_QUANTITY');
    assert.equal(lineOver.indent.varianceFlag, 'NONE');
    assert.deepEqual(stages(lineOver), ['PROJECT_MANAGER']);

    const nonBoq = data(await engineer.call('/api/v1/indents', 'POST', body([{ materialId: acoustic, rate: '100', quantity: '1' }])));
    assert.deepEqual(stages(nonBoq), ['PROJECT_MANAGER', 'PROJECT_HEAD', 'DIRECTOR']);
    assert.match(nonBoq.check.route[2].reason, /Director or MD/);
  });

  await t.test('only the project team and company-wide readers see indents', async () => {
    assert.equal(data(await outsider.call('/api/v1/indents')).total, 0);
    assert.equal((await outsider.call(`/api/v1/indents/${second}`)).status, 404);
    assert.equal((await outsider.call('/api/v1/indents', 'POST', body([{ boqItemId: ceilingItem, quantity: '1' }]))).status, 404);
    assert.ok(data(await call('/api/v1/indents')).total >= 6);
  });
});
