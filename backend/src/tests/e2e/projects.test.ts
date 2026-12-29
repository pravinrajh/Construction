import assert from 'node:assert/strict';
import test from 'node:test';
import { localToday } from '../../shared/utils/people.js';
import { api, listen, type ApiResult } from '../support/http.js';
import { MemoryStore } from '../support/memory-store.js';

const password = 'Valid-pass-1';
const year = localToday().slice(0, 4);
type Json = Record<string, any>;
const data = (result: ApiResult) => result.body?.data as Json;

test('projects phase 2: WIN to active project', async (t) => {
  const store = new MemoryStore();
  const server = await listen(store);
  t.after(() => server.close());

  const registered = await api(server.base, '/api/v1/auth/register', {
    method: 'POST',
    body: { email: 'md@example.com', password, firstName: 'Meera', lastName: 'Director' },
  });
  const company = await api(server.base, '/api/v1/tenants', {
    method: 'POST',
    token: data(registered).accessToken,
    body: { name: 'MIPL Interiors' },
  });
  const admin = data(company).accessToken as string;
  const tenantId = data(company).tenant.id as string;
  const adminId = data(await api(server.base, '/api/v1/auth/me', { token: admin })).user.id as string;

  const as = (token: string) => (path: string, method = 'GET', body?: unknown) =>
    api(server.base, path, body === undefined ? { method, token } : { method, token, body });
  const call = as(admin);

  async function member(name: string) {
    const email = `${name.toLowerCase()}@example.com`;
    const reg = await api(server.base, '/api/v1/auth/register', {
      method: 'POST',
      body: { email, password, firstName: name, lastName: 'Team' },
    });
    const invite = await call(`/api/v1/tenants/${tenantId}/invitations`, 'POST', { email, roleCode: 'member' });
    const inviteToken = new URL(data(invite).invitePath, 'http://localhost').searchParams.get('token');
    await api(server.base, '/api/v1/invitations/accept', { method: 'POST', token: data(reg).accessToken, body: { token: inviteToken } });
    const switched = await api(server.base, '/api/v1/tenants/switch', {
      method: 'POST',
      token: data(reg).accessToken,
      body: { tenantId },
    });
    const token = data(switched).accessToken as string;
    const id = data(await api(server.base, '/api/v1/auth/me', { token })).user.id as string;
    return { id, token, call: as(token) };
  }

  async function tenderWithOutcome(suffix: string, outcome: 'WIN' | 'LOSS') {
    const lead = data(
      await call('/api/v1/leads', 'POST', {
        title: `Fit-out ${suffix}`,
        source: 'REFERRAL',
        leadDate: localToday(),
        ownerUserId: adminId,
        companyName: `Client ${suffix}`,
        contactPerson: 'Ravi',
        email: `ravi.${suffix}@client.test`,
        projectName: `Office ${suffix}`,
        projectLocation: 'Guindy',
        city: 'Chennai',
        state: 'Tamil Nadu',
        projectType: 'COMMERCIAL',
        interiorScope: 'Workstations and cabins',
        mepScope: 'Lighting and power',
        expectedValue: '1000000.00',
      }),
    ).lead as Json;
    await call(`/api/v1/leads/${lead.id}/status`, 'PATCH', { status: 'QUALIFIED' });
    const opp = data(await call('/api/v1/opportunities', 'POST', { leadId: lead.id })).opportunity as Json;
    const tender = data(
      await call('/api/v1/tenders', 'POST', {
        opportunityId: opp.id,
        title: `Office ${suffix}`,
        receivedDate: localToday(),
        packages: ['INTERIOR', 'MEP'],
      }),
    ).tender as Json;
    const quote = data(
      await call(`/api/v1/tenders/${tender.id}/quotations`, 'POST', {
        isFinal: true,
        quotationDate: localToday(),
        lines: [
          { package: 'INTERIOR', description: 'Workstations', uom: 'nos', quantity: '40', rate: '18500', assumptions: null },
          { package: 'MEP', description: 'Power points', uom: 'nos', quantity: '120', rate: '1450.50', assumptions: null },
        ],
      }),
    ).quotation as Json;
    await call(`/api/v1/tenders/${tender.id}/quotations/${quote.id}/submit`, 'POST');
    const closed = await call(`/api/v1/tenders/${tender.id}/outcome`, 'PATCH', {
      outcome,
      lossReason: outcome === 'LOSS' ? 'Price' : null,
      closureNotes: 'Client decision received',
    });
    assert.equal(closed.status, 200);
    return { tender, lead };
  }

  const head = await member('Harish');
  const manager = await member('Priya');
  const engineer = await member('Senthil');
  const outsider = await member('Olivia');

  const won = await tenderWithOutcome('A', 'WIN');
  const lost = await tenderWithOutcome('B', 'LOSS');

  const createBody = (tenderId: string, overrides: Json = {}) => ({
    tenderId,
    name: 'Office A fit-out',
    siteAddress: 'Plot 12, Guindy Industrial Estate',
    city: 'Chennai',
    state: 'Tamil Nadu',
    startDate: localToday(),
    endDate: `${Number(year) + 1}-03-31`,
    paymentTerms: '30% advance, balance against RA bills',
    advancePercent: '30',
    retentionPercent: '5',
    defectLiabilityMonths: 12,
    projectHeadId: head.id,
    projectManagerId: manager.id,
    siteEngineerIds: [engineer.id],
    ...overrides,
  });

  let projectId = '';

  await t.test('only a WIN tender becomes a project, with a complete and distinct team', async () => {
    const fromLoss = await call('/api/v1/projects', 'POST', createBody(lost.tender.id));
    assert.equal(fromLoss.status, 409);
    assert.equal(fromLoss.body?.error?.code, 'TENDER_NOT_WON');

    const sameLeader = await call('/api/v1/projects', 'POST', createBody(won.tender.id, { projectManagerId: head.id }));
    assert.equal(sameLeader.status, 422);
    const noEngineer = await call('/api/v1/projects', 'POST', createBody(won.tender.id, { siteEngineerIds: [] }));
    assert.equal(noEngineer.status, 422);
    const byMember = await engineer.call('/api/v1/projects', 'POST', createBody(won.tender.id));
    assert.equal(byMember.status, 403);
  });

  await t.test('WIN carries client, contract value and package breakdown from the Final quotation', async () => {
    const created = await call('/api/v1/projects', 'POST', createBody(won.tender.id));
    assert.equal(created.status, 201);
    projectId = data(created).project.id;
    assert.equal(data(created).project.code, `SIPL-PRJ-${year}-0001`);

    const detail = data(await call(`/api/v1/projects/${projectId}`));
    assert.equal(detail.project.status, 'DRAFT');
    assert.equal(detail.project.clientName, 'Client A');
    assert.equal(detail.project.contractValue, '914060.00');
    assert.deepEqual(
      detail.project.packages.map((row: Json) => [row.package, row.contractValue, row.scopeSummary]),
      [
        ['INTERIOR', '740000.00', 'Workstations and cabins'],
        ['MEP', '174060.00', 'Lighting and power'],
      ],
    );
    assert.equal(detail.source.tender.code, won.tender.code);
    assert.equal(detail.source.lead.code, won.lead.code);
    assert.equal(detail.source.finalQuotation.label, 'Final');
    assert.deepEqual(
      detail.team.filter((row: Json) => row.active).map((row: Json) => row.role).sort(),
      ['PROJECT_HEAD', 'PROJECT_MANAGER', 'SITE_ENGINEER'],
    );

    const again = await call('/api/v1/projects', 'POST', createBody(won.tender.id));
    assert.equal(again.status, 409);
    const link = data(await call(`/api/v1/projects/by-tender/${won.tender.id}`));
    assert.equal(link.project.code, `SIPL-PRJ-${year}-0001`);
  });

  await t.test('only the assigned team and company-wide readers can see the project', async () => {
    const mine = data(await engineer.call('/api/v1/projects'));
    assert.equal(mine.total, 1);
    assert.deepEqual(mine.projects[0].myRoles, ['SITE_ENGINEER']);
    const others = data(await outsider.call('/api/v1/projects'));
    assert.equal(others.total, 0);
    assert.equal((await outsider.call(`/api/v1/projects/${projectId}`)).status, 404);
    assert.equal(data(await outsider.call('/api/v1/projects/summary')).total, 0);
    assert.equal(data(await call('/api/v1/projects/summary')).total, 1);
  });

  await t.test('setup approval runs Project Manager then Project Head, with send-back', async () => {
    assert.equal((await engineer.call(`/api/v1/projects/${projectId}/submit`, 'POST')).status, 403);
    const submitted = await call(`/api/v1/projects/${projectId}/submit`, 'POST');
    assert.equal(data(submitted).project.status, 'PENDING_PM_APPROVAL');

    const early = await head.call(`/api/v1/projects/${projectId}/decision`, 'POST', { decision: 'APPROVE' });
    assert.equal(early.status, 403);
    assert.equal(data(await manager.call('/api/v1/projects/approvals')).projects.length, 1);
    assert.equal(data(await head.call('/api/v1/projects/approvals')).projects.length, 0);

    const pm = await manager.call(`/api/v1/projects/${projectId}/decision`, 'POST', { decision: 'APPROVE' });
    assert.equal(data(pm).project.status, 'PENDING_PH_APPROVAL');

    const noRemarks = await head.call(`/api/v1/projects/${projectId}/decision`, 'POST', { decision: 'SEND_BACK' });
    assert.equal(noRemarks.status, 422);
    const back = await head.call(`/api/v1/projects/${projectId}/decision`, 'POST', {
      decision: 'SEND_BACK',
      remarks: 'Retention should be 10%',
    });
    assert.equal(data(back).project.status, 'DRAFT');

    const fixed = await call(`/api/v1/projects/${projectId}`, 'PUT', {
      ...createBody(won.tender.id),
      retentionPercent: '10',
    });
    assert.equal(data(fixed).project.retentionPercent, '10.00');

    await call(`/api/v1/projects/${projectId}/submit`, 'POST');
    await manager.call(`/api/v1/projects/${projectId}/decision`, 'POST', { decision: 'APPROVE' });
    const active = await head.call(`/api/v1/projects/${projectId}/decision`, 'POST', { decision: 'APPROVE', remarks: 'OK' });
    const detail = data(active);
    assert.equal(detail.project.status, 'ACTIVE');
    assert.ok(detail.project.activatedAt);
    assert.deepEqual(
      detail.approvals.map((row: Json) => [row.round, row.stage, row.decision]),
      [
        [1, 'PROJECT_MANAGER', 'APPROVED'],
        [1, 'PROJECT_HEAD', 'SENT_BACK'],
        [2, 'PROJECT_MANAGER', 'APPROVED'],
        [2, 'PROJECT_HEAD', 'APPROVED'],
      ],
    );
  });

  await t.test('milestones roll up into weighted progress; site engineers update progress only', async () => {
    const plan = { plannedStart: localToday(), plannedEnd: `${Number(year) + 1}-01-31` };
    assert.equal((await engineer.call(`/api/v1/projects/${projectId}/milestones`, 'POST', { name: 'Ceiling', ...plan })).status, 403);
    await manager.call(`/api/v1/projects/${projectId}/milestones`, 'POST', { name: 'Civil and ceiling', weight: 3, ...plan });
    const two = data(await manager.call(`/api/v1/projects/${projectId}/milestones`, 'POST', { name: 'Handover', weight: 1, ...plan }));
    const first = two.milestones[0] as Json;
    const progressed = data(
      await engineer.call(`/api/v1/projects/${projectId}/milestones/${first.id}/progress`, 'PATCH', { progress: 50 }),
    );
    assert.equal(progressed.progress, 38);
    const done = data(
      await engineer.call(`/api/v1/projects/${projectId}/milestones/${first.id}/progress`, 'PATCH', { progress: 100 }),
    );
    assert.equal(done.milestones[0].actualEnd, localToday());
    assert.equal(done.progress, 75);
    const remove = await manager.call(`/api/v1/projects/${projectId}/milestones/${first.id}`, 'DELETE');
    assert.equal(remove.status, 409);
  });

  await t.test('the team keeps a risk register', async () => {
    const raised = await engineer.call(`/api/v1/projects/${projectId}/risks`, 'POST', {
      title: 'Late gypsum delivery',
      severity: 'HIGH',
      likelihood: 'MEDIUM',
      mitigation: 'Second supplier on standby',
      ownerUserId: manager.id,
    });
    assert.equal(raised.status, 201);
    assert.equal(data(raised).risks[0].owner.id, manager.id);
    const listed = data(await call('/api/v1/projects'));
    assert.equal(listed.projects[0].openRisks, 1);
    assert.equal(listed.projects[0].projectManager.id, manager.id);
  });

  await t.test('replacing the Project Manager ends the old assignment and moves access', async () => {
    const seat = data(await call(`/api/v1/projects/${projectId}`)).team.find((row: Json) => row.role === 'PROJECT_HEAD');
    const endHead = await call(`/api/v1/projects/${projectId}/team/${seat.id}/end`, 'POST');
    assert.equal(endHead.status, 409);
    assert.equal(endHead.body?.error?.code, 'REPLACE_INSTEAD');

    const byEngineer = await engineer.call(`/api/v1/projects/${projectId}/team`, 'POST', { userId: outsider.id, role: 'PROJECT_MANAGER' });
    assert.equal(byEngineer.status, 403);
    const replaced = await head.call(`/api/v1/projects/${projectId}/team`, 'POST', { userId: outsider.id, role: 'PROJECT_MANAGER' });
    assert.equal(replaced.status, 200);
    const managers = data(replaced).team.filter((row: Json) => row.role === 'PROJECT_MANAGER');
    assert.deepEqual(
      managers.map((row: Json) => [row.person.id, row.active, row.validTo]),
      [
        [manager.id, false, localToday()],
        [outsider.id, true, null],
      ],
    );
    assert.equal((await manager.call(`/api/v1/projects/${projectId}`)).status, 404);
    assert.equal((await outsider.call(`/api/v1/projects/${projectId}`)).status, 200);
  });

  await t.test('lifecycle: hold needs a reason; only the Project Head closes, with notes', async () => {
    const holdNoReason = await outsider.call(`/api/v1/projects/${projectId}/status`, 'PATCH', { status: 'ON_HOLD' });
    assert.equal(holdNoReason.status, 422);
    const held = await outsider.call(`/api/v1/projects/${projectId}/status`, 'PATCH', { status: 'ON_HOLD', remarks: 'Client site access pending' });
    assert.equal(data(held).project.status, 'ON_HOLD');
    const progressOnHold = await engineer.call(
      `/api/v1/projects/${projectId}/milestones/${data(held).milestones[1].id}/progress`,
      'PATCH',
      { progress: 10 },
    );
    assert.equal(progressOnHold.status, 409);
    await outsider.call(`/api/v1/projects/${projectId}/status`, 'PATCH', { status: 'COMPLETED' });
    const byEngineer = await engineer.call(`/api/v1/projects/${projectId}/status`, 'PATCH', { status: 'CLOSED', remarks: 'Done' });
    assert.equal(byEngineer.status, 403);
    const noNotes = await head.call(`/api/v1/projects/${projectId}/status`, 'PATCH', { status: 'CLOSED' });
    assert.equal(noNotes.status, 422);
    const closed = await head.call(`/api/v1/projects/${projectId}/status`, 'PATCH', { status: 'CLOSED', remarks: 'Handed over, DLP started' });
    assert.equal(data(closed).project.status, 'CLOSED');
    assert.equal(data(closed).can.edit, false);
    const edit = await call(`/api/v1/projects/${projectId}`, 'PUT', createBody(won.tender.id));
    assert.equal(edit.status, 403);
  });

  await t.test('a company can switch off setup approval', async () => {
    const setting = await call(`/api/v1/tenants/${tenantId}`, 'PUT', { settings: { project_setup_approval: 'NONE' } });
    assert.equal(setting.status, 200);
    const second = await tenderWithOutcome('C', 'WIN');
    const created = data(await call('/api/v1/projects', 'POST', createBody(second.tender.id, { name: 'Office C' })));
    assert.equal(created.project.code, `SIPL-PRJ-${year}-0002`);
    const submitted = data(await call(`/api/v1/projects/${created.project.id}/submit`, 'POST'));
    assert.equal(submitted.project.status, 'ACTIVE');
    assert.equal(submitted.approvalRoute, 'NONE');
  });
});
