import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import test from 'node:test';
import { createApp } from '../../app.js';
import { MemoryStore } from '../support/memory-store.js';

type ApiResult = {
  status: number;
  body: {
    data?: Record<string, unknown>;
    error?: { code: string; message: string };
  } | null;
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
  options: { method?: string; body?: unknown; token?: string } = {},
): Promise<ApiResult> {
  const headers = new Headers();
  if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  if (options.token) {
    headers.set('authorization', `Bearer ${options.token}`);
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
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as ApiResult['body']) : null,
  };
}

const password = 'Valid-pass-1';

function leadBody(suffix: string, overrides: Record<string, unknown> = {}) {
  return {
    title: `Fit-out enquiry ${suffix}`,
    source: 'REFERRAL',
    leadDate: '2026-06-01',
    ownerUserId: overrides.ownerUserId,
    companyName: `Acme ${suffix}`,
    contactPerson: 'Asha Rao',
    designation: 'Project Director',
    email: `asha.${suffix}@client.test`,
    mobile: `980000${suffix.padStart(4, '0').slice(0, 4)}`,
    alternateNumber: null,
    projectName: `Tower ${suffix}`,
    projectLocation: 'Whitefield',
    city: 'Bengaluru',
    state: 'Karnataka',
    projectType: 'COMMERCIAL',
    interiorScope: 'Workstations and meeting rooms',
    mepScope: 'Electrical and plumbing',
    hvacScope: 'VRF system',
    expectedValue: '2500000.50',
    scopeDescription: 'Full interior and services package',
    expectedClosureDate: '2026-12-15',
    nextFollowUpDate: '2026-06-10',
    remarks: 'First meeting completed',
    ...overrides,
  };
}

test('lead management', async (t) => {
  const store = new MemoryStore();
  const server = await listen(store);
  t.after(() => server.close());

  const registered = await api(server.base, '/api/v1/auth/register', {
    method: 'POST',
    body: { email: 'ada@example.com', password, firstName: 'Ada', lastName: 'Lovelace' },
  });
  assert.equal(registered.status, 201);
  const adminToken = (registered.body?.data as { accessToken: string }).accessToken;
  const company = await api(server.base, '/api/v1/tenants', {
    method: 'POST',
    token: adminToken,
    body: { name: 'Acme Industries' },
  });
  assert.equal(company.status, 201);
  const companyData = company.body?.data as { accessToken: string; tenant: { id: string } };
  const token = companyData.accessToken;
  const tenantId = companyData.tenant.id;
  const me = await api(server.base, '/api/v1/auth/me', { token });
  const ownerId = (me.body?.data as { user: { id: string } }).user.id;

  await t.test('unauthenticated request is rejected', async () => {
    const denied = await api(server.base, '/api/v1/leads');
    assert.equal(denied.status, 401);
    assert.equal(denied.body?.error?.code, 'UNAUTHENTICATED');
  });

  const firstBodies = [leadBody('0001', { ownerUserId: ownerId }), leadBody('0002', { ownerUserId: ownerId })];
  const createdPair = await Promise.all(
    firstBodies.map((body) => api(server.base, '/api/v1/leads', { method: 'POST', token, body })),
  );
  assert.equal(createdPair[0]?.status, 201);
  assert.equal(createdPair[1]?.status, 201);
  const codes = createdPair
    .map((result) => (result.body?.data as { lead: { code: string } }).lead.code)
    .sort();
  await t.test('concurrent creates receive unique lead codes', () => {
    assert.deepEqual(codes, ['SIPL-LEAD-2026-0001', 'SIPL-LEAD-2026-0002']);
  });

  const lead = (createdPair[0]?.body?.data as { lead: { id: string; code: string; status: string } }).lead;

  await t.test('duplicate warning does not merge the new lead', async () => {
    const duplicate = await api(server.base, '/api/v1/leads', {
      method: 'POST',
      token,
      body: leadBody('0003', {
        ownerUserId: ownerId,
        companyName: 'Acme 0001',
        email: 'different.0003@client.test',
        mobile: '9811110003',
        projectName: 'Different tower',
      }),
    });
    assert.equal(duplicate.status, 201);
    const warnings = (duplicate.body?.data as { duplicateWarnings: { code: string; matchedOn: string[] }[] }).duplicateWarnings;
    assert.equal(warnings.length, 1);
    assert.ok(warnings[0] && codes.includes(warnings[0].code));
    assert.deepEqual(warnings[0]?.matchedOn, ['companyName']);
    const list = await api(server.base, '/api/v1/leads?pageSize=10', { token });
    assert.equal((list.body?.data as { total: number }).total, 3);
  });

  const third = await api(server.base, '/api/v1/leads?q=Different%20tower', { token });
  const duplicateLead = ((third.body?.data as { leads: { id: string; code: string }[] }).leads)[0];
  assert.ok(duplicateLead);

  await t.test('editing keeps the original lead code', async () => {
    const updated = await api(server.base, `/api/v1/leads/${lead.id}`, {
      method: 'PUT',
      token,
      body: leadBody('0001', { ownerUserId: ownerId, title: 'Updated fit-out enquiry' }),
    });
    assert.equal(updated.status, 200);
    const updatedLead = (updated.body?.data as { lead: { code: string; title: string } }).lead;
    assert.equal(updatedLead.code, lead.code);
    assert.equal(updatedLead.title, 'Updated fit-out enquiry');
  });

  await t.test('search, filter, sort, and pagination are applied on the server', async () => {
    const searched = await api(server.base, '/api/v1/leads?q=Updated%20fit-out', { token });
    assert.equal(searched.status, 200);
    const searchedRows = (searched.body?.data as { leads: { id: string }[]; total: number }).leads;
    assert.equal((searched.body?.data as { total: number }).total, 1);
    assert.equal(searchedRows[0]?.id, lead.id);

    const page = await api(server.base, '/api/v1/leads?page=2&pageSize=1&sortBy=code&sortDir=asc', { token });
    const pageData = page.body?.data as { leads: { code: string }[]; page: number; total: number };
    assert.equal(pageData.total, 3);
    assert.equal(pageData.leads.length, 1);
    assert.equal(pageData.page, 2);
    assert.equal(pageData.leads[0]?.code, 'SIPL-LEAD-2026-0002');

    const filtered = await api(server.base, '/api/v1/leads?status=NEW&source=REFERRAL', { token });
    assert.equal((filtered.body?.data as { total: number }).total, 3);

    const dueOn = await api(server.base, '/api/v1/leads?followUpDate=2026-06-10', { token });
    assert.equal(dueOn.status, 200);
    assert.equal((dueOn.body?.data as { total: number }).total, 3);
    const dueNever = await api(server.base, '/api/v1/leads?followUpDate=2026-06-11', { token });
    assert.equal((dueNever.body?.data as { total: number }).total, 0);
  });

  await t.test('status change is recorded and an unchanged status is rejected', async () => {
    const changed = await api(server.base, `/api/v1/leads/${lead.id}/status`, {
      method: 'PATCH',
      token,
      body: { status: 'QUALIFIED', remarks: 'Budget confirmed' },
    });
    assert.equal(changed.status, 200);
    assert.equal((changed.body?.data as { lead: { status: string } }).lead.status, 'QUALIFIED');
    const same = await api(server.base, `/api/v1/leads/${lead.id}/status`, {
      method: 'PATCH',
      token,
      body: { status: 'QUALIFIED' },
    });
    assert.equal(same.status, 409);
    const history = await api(server.base, `/api/v1/leads/${lead.id}/history`, { token });
    const historyData = history.body?.data as {
      statusHistory: { fromStatus: string | null; toStatus: string; remarks: string | null }[];
      activity: { action: string }[];
    };
    assert.deepEqual(
      historyData.statusHistory.map((event) => event.toStatus),
      ['NEW', 'QUALIFIED'],
    );
    assert.equal(historyData.statusHistory[1]?.remarks, 'Budget confirmed');
    assert.ok(historyData.activity.some((event) => event.action === 'lead.created'));
    assert.ok(historyData.activity.some((event) => event.action === 'lead.status_changed'));
    const qualified = await api(server.base, '/api/v1/leads?status=QUALIFIED', { token });
    assert.equal((qualified.body?.data as { total: number }).total, 1);
    const summary = await api(server.base, '/api/v1/leads/summary', { token });
    const summaryData = summary.body?.data as Record<string, unknown>;
    assert.deepEqual(
      { total: summaryData.total, new: summaryData.new, active: summaryData.active, qualified: summaryData.qualified },
      { total: 3, new: 2, active: 1, qualified: 1 },
    );
    assert.deepEqual(summaryData.byStatus, { NEW: 2, QUALIFIED: 1 });
    assert.equal(summaryData.won, 0);
    assert.equal(typeof summaryData.followUpsToday, 'number');
  });

  await t.test('an owner from another company is rejected', async () => {
    const invalid = await api(server.base, '/api/v1/leads', {
      method: 'POST',
      token,
      body: leadBody('0004', { ownerUserId: '11111111-1111-4111-8111-111111111111' }),
    });
    assert.equal(invalid.status, 422);
    assert.equal(invalid.body?.error?.code, 'LEAD_OWNER_INVALID');
  });

  await t.test('another company starts its own lead sequence and cannot read this lead', async () => {
    const other = await api(server.base, '/api/v1/auth/register', {
      method: 'POST',
      body: { email: 'grace@example.com', password, firstName: 'Grace', lastName: 'Hopper' },
    });
    const otherToken = (other.body?.data as { accessToken: string }).accessToken;
    const otherCompany = await api(server.base, '/api/v1/tenants', {
      method: 'POST',
      token: otherToken,
      body: { name: 'Beacon Works' },
    });
    const beacon = otherCompany.body?.data as { accessToken: string };
    const beaconMe = await api(server.base, '/api/v1/auth/me', { token: beacon.accessToken });
    const beaconOwner = (beaconMe.body?.data as { user: { id: string } }).user.id;
    const beaconLead = await api(server.base, '/api/v1/leads', {
      method: 'POST',
      token: beacon.accessToken,
      body: leadBody('9001', { ownerUserId: beaconOwner, companyName: 'Beacon Client', email: 'beacon@client.test' }),
    });
    assert.equal((beaconLead.body?.data as { lead: { code: string } }).lead.code, 'SIPL-LEAD-2026-0001');
    const hidden = await api(server.base, `/api/v1/leads/${lead.id}`, { token: beacon.accessToken });
    assert.equal(hidden.status, 404);
  });

  await t.test('a member without lead permission cannot list or change status', async () => {
    const member = await api(server.base, '/api/v1/auth/register', {
      method: 'POST',
      body: { email: 'member@example.com', password, firstName: 'Mia', lastName: 'Member' },
    });
    const memberToken = (member.body?.data as { accessToken: string }).accessToken;
    const invitation = await api(server.base, `/api/v1/tenants/${tenantId}/invitations`, {
      method: 'POST',
      token,
      body: { email: 'member@example.com', roleCode: 'member' },
    });
    assert.equal(invitation.status, 201);
    const invitePath = (invitation.body?.data as { invitePath: string }).invitePath;
    const inviteToken = new URL(invitePath, 'http://localhost').searchParams.get('token');
    const accepted = await api(server.base, '/api/v1/invitations/accept', {
      method: 'POST',
      token: memberToken,
      body: { token: inviteToken },
    });
    assert.equal(accepted.status, 200);
    const switched = await api(server.base, '/api/v1/tenants/switch', {
      method: 'POST',
      token: memberToken,
      body: { tenantId },
    });
    assert.equal(switched.status, 200);
    const memberAccess = (switched.body?.data as { accessToken: string }).accessToken;
    const list = await api(server.base, '/api/v1/leads', { token: memberAccess });
    assert.equal(list.status, 403);
    assert.equal(list.body?.error?.code, 'PERMISSION_DENIED');
    const statusChange = await api(server.base, `/api/v1/leads/${lead.id}/status`, {
      method: 'PATCH',
      token: memberAccess,
      body: { status: 'LOST' },
    });
    assert.equal(statusChange.status, 403);
  });

  await t.test('archive hides the lead and blocks later edits', async () => {
    const uploaded = new FormData();
    uploaded.append('file', new File([Buffer.from('%PDF-1.4\n')], 'scope.pdf', { type: 'application/pdf' }));
    const uploadResponse = await fetch(`${server.base}/api/v1/leads/${duplicateLead?.id}/documents`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: uploaded,
    });
    assert.equal(uploadResponse.status, 201);
    const archived = await api(server.base, `/api/v1/leads/${duplicateLead?.id}/archive`, { method: 'PATCH', token });
    assert.equal(archived.status, 200);
    assert.equal((archived.body?.data as { lead: { code: string } }).lead.code, duplicateLead?.code);
    const visible = await api(server.base, '/api/v1/leads?pageSize=50', { token });
    const visibleIds = (visible.body?.data as { leads: { id: string }[] }).leads.map((row) => row.id);
    assert.equal(visibleIds.includes(duplicateLead?.id ?? ''), false);
    const withArchived = await api(server.base, '/api/v1/leads?includeArchived=true&pageSize=50', { token });
    const archivedIds = (withArchived.body?.data as { leads: { id: string }[] }).leads.map((row) => row.id);
    assert.equal(archivedIds.includes(duplicateLead?.id ?? ''), true);
    const edit = await api(server.base, `/api/v1/leads/${duplicateLead?.id}`, {
      method: 'PUT',
      token,
      body: leadBody('0003', { ownerUserId: ownerId, title: 'Should not save' }),
    });
    assert.equal(edit.status, 409);
    assert.equal(edit.body?.error?.code, 'LEAD_ARCHIVED');
    const detail = await api(server.base, `/api/v1/leads/${duplicateLead?.id}`, { token });
    const documents = (detail.body?.data as { documents: { id: string; fileName: string }[] }).documents;
    assert.equal(documents[0]?.fileName, 'scope.pdf');
    const history = await api(server.base, `/api/v1/leads/${duplicateLead?.id}/history`, { token });
    const actions = (history.body?.data as { activity: { action: string }[] }).activity.map((event) => event.action);
    assert.ok(actions.includes('lead.document_uploaded'));
    assert.ok(actions.includes('lead.archived'));
  });
});
