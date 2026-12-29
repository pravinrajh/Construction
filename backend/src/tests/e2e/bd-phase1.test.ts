import assert from 'node:assert/strict';
import test from 'node:test';
import { localToday } from '../../shared/utils/people.js';
import { api, type ApiResult } from '../support/http.js';
import { listen } from '../support/http.js';
import { MemoryStore } from '../support/memory-store.js';

const password = 'Valid-pass-1';
const year = localToday().slice(0, 4);

type Json = Record<string, any>;
const data = (result: ApiResult) => result.body?.data as Json;

function leadBody(suffix: string, ownerUserId: string) {
  return {
    title: `Fit-out ${suffix}`,
    source: 'REFERRAL',
    leadDate: localToday(),
    ownerUserId,
    companyName: `Client ${suffix}`,
    contactPerson: 'Ravi Kumar',
    designation: null,
    email: `ravi.${suffix}@client.test`,
    mobile: null,
    alternateNumber: null,
    projectName: `Office ${suffix}`,
    projectLocation: 'Guindy',
    city: 'Chennai',
    state: 'Tamil Nadu',
    projectType: 'COMMERCIAL',
    interiorScope: 'Workstations',
    mepScope: 'Electrical',
    hvacScope: null,
    expectedValue: '5000000.00',
    scopeDescription: null,
    expectedClosureDate: null,
    nextFollowUpDate: null,
    remarks: null,
  };
}

const q1Lines = [
  { package: 'INTERIOR', description: 'Gypsum ceiling', uom: 'sqm', quantity: '10', rate: '1250.50', assumptions: null },
  { package: 'MEP', description: 'Light points', uom: 'nos', quantity: '3.5', rate: '999.99', assumptions: 'Excludes fixtures' },
];

test('business development phase 1: lead to WIN/LOSS', async (t) => {
  const store = new MemoryStore();
  const server = await listen(store);
  t.after(() => server.close());

  const registered = await api(server.base, '/api/v1/auth/register', {
    method: 'POST',
    body: { email: 'bd@example.com', password, firstName: 'Rajesh', lastName: 'Kumar' },
  });
  const company = await api(server.base, '/api/v1/tenants', {
    method: 'POST',
    token: data(registered).accessToken,
    body: { name: 'MIPL Interiors' },
  });
  const token = data(company).accessToken as string;
  const tenantId = data(company).tenant.id as string;
  const me = await api(server.base, '/api/v1/auth/me', { token });
  const ownerId = data(me).user.id as string;

  const call = (path: string, method = 'GET', body?: unknown) =>
    api(server.base, path, body === undefined ? { method, token } : { method, token, body });

  async function newLead(suffix: string) {
    const created = await call('/api/v1/leads', 'POST', leadBody(suffix, ownerId));
    assert.equal(created.status, 201);
    return data(created).lead as Json;
  }

  async function qualified(suffix: string) {
    const lead = await newLead(suffix);
    const changed = await call(`/api/v1/leads/${lead.id}/status`, 'PATCH', { status: 'QUALIFIED' });
    assert.equal(changed.status, 200);
    return lead;
  }

  const lead = await newLead('A');

  await t.test('only a qualified lead converts to an opportunity', async () => {
    const refused = await call('/api/v1/opportunities', 'POST', { leadId: lead.id });
    assert.equal(refused.status, 409);
    assert.equal(refused.body?.error?.code, 'LEAD_NOT_QUALIFIED');
  });

  await t.test('a follow-up sets the next date, moves a new lead to contacted, and feeds the reminder queue', async () => {
    const today = localToday();
    const backwards = await call(`/api/v1/leads/${lead.id}/follow-ups`, 'POST', {
      followUpAt: `${today}T10:00:00.000Z`,
      method: 'CALL',
      summary: 'Discussed scope',
      nextFollowUpDate: '2000-01-01',
    });
    assert.equal(backwards.status, 422);

    const logged = await call(`/api/v1/leads/${lead.id}/follow-ups`, 'POST', {
      followUpAt: `${today}T10:00:00.000Z`,
      method: 'MEETING',
      summary: 'Site walk-through with facilities head',
      nextAction: 'Share mood board',
      nextFollowUpDate: today,
    });
    assert.equal(logged.status, 201);
    assert.equal(data(logged).followUp.owner.id, ownerId);

    const detail = await call(`/api/v1/leads/${lead.id}`);
    assert.equal(data(detail).lead.status, 'CONTACTED');
    assert.equal(data(detail).lead.nextFollowUpDate, today);

    const history = await call(`/api/v1/leads/${lead.id}/follow-ups`);
    assert.equal(data(history).followUps.length, 1);

    const queue = await call('/api/v1/follow-ups?scope=today');
    assert.equal(data(queue).counts.today, 1);
    assert.equal(data(queue).items[0].leadCode, lead.code);
  });

  let opportunity: Json = {};
  await t.test('converting keeps the lead code, defaults from the lead, and marks the lead converted', async () => {
    await call(`/api/v1/leads/${lead.id}/status`, 'PATCH', { status: 'QUALIFIED' });
    const created = await call('/api/v1/opportunities', 'POST', { leadId: lead.id, probability: 40, competition: 'Two local firms' });
    assert.equal(created.status, 201);
    opportunity = data(created).opportunity;
    assert.equal(opportunity.code, `SIPL-OPP-${year}-0001`);
    assert.equal(opportunity.lead.code, lead.code);
    assert.equal(opportunity.title, 'Office A');
    assert.equal(opportunity.estimatedValue, '5000000.00');
    assert.equal(opportunity.weightedValue, '2000000.00');
    const leadNow = await call(`/api/v1/leads/${lead.id}`);
    assert.equal(data(leadNow).lead.status, 'CONVERTED');
  });

  await t.test('WIN cannot be set directly on an opportunity', async () => {
    const refused = await call(`/api/v1/opportunities/${opportunity.id}/stage`, 'PATCH', { stage: 'WON' });
    assert.equal(refused.status, 409);
    assert.equal(refused.body?.error?.code, 'WIN_REQUIRES_TENDER');
  });

  let tender: Json = {};
  await t.test('a tender is linked to the opportunity and moves it to proposal', async () => {
    const created = await call('/api/v1/tenders', 'POST', {
      opportunityId: opportunity.id,
      title: 'Office A fit-out',
      receivedDate: localToday(),
      packages: ['INTERIOR', 'MEP'],
      validityDays: 30,
    });
    assert.equal(created.status, 201);
    tender = data(created).tender;
    assert.equal(tender.code, `SIPL-TND-${year}-0001`);
    assert.deepEqual(tender.packages, ['INTERIOR', 'MEP']);
    assert.equal(tender.lead.code, lead.code);
    const opp = await call(`/api/v1/opportunities/${opportunity.id}`);
    assert.equal(data(opp).opportunity.stage, 'PROPOSAL');
    assert.equal(data(opp).tenders.length, 1);
  });

  let q1: Json = {};
  await t.test('Q1 computes line, package, tax and grand totals exactly', async () => {
    const hvac = await call(`/api/v1/tenders/${tender.id}/quotations`, 'POST', {
      quotationDate: localToday(),
      lines: [{ ...q1Lines[0], package: 'HVAC' }],
    });
    assert.equal(hvac.status, 422);
    assert.equal(hvac.body?.error?.code, 'PACKAGE_NOT_IN_TENDER');

    const created = await call(`/api/v1/tenders/${tender.id}/quotations`, 'POST', {
      quotationDate: localToday(),
      taxPercent: '18',
      lines: q1Lines,
    });
    assert.equal(created.status, 201);
    q1 = data(created).quotation;
    assert.equal(q1.label, 'Q1');
    assert.deepEqual(
      q1.lines.map((line: Json) => line.amount),
      ['12505.00', '3499.97'],
    );
    assert.equal(q1.subtotal, '16004.97');
    assert.equal(q1.taxAmount, '2880.89');
    assert.equal(q1.total, '18885.86');
    assert.deepEqual(
      q1.packageTotals.map((row: Json) => [row.package, row.amount]),
      [
        ['INTERIOR', '12505.00'],
        ['MEP', '3499.97'],
      ],
    );
  });

  await t.test('only one draft at a time; submitted versions are locked', async () => {
    const second = await call(`/api/v1/tenders/${tender.id}/quotations`, 'POST', {
      quotationDate: localToday(),
      changeSummary: 'x',
    });
    assert.equal(second.status, 409);
    assert.equal(second.body?.error?.code, 'QUOTATION_DRAFT_EXISTS');

    const submitted = await call(`/api/v1/tenders/${tender.id}/quotations/${q1.id}/submit`, 'POST');
    assert.equal(submitted.status, 200);
    assert.equal(data(submitted).quotation.status, 'SUBMITTED');
    const tenderNow = await call(`/api/v1/tenders/${tender.id}`);
    assert.equal(data(tenderNow).tender.status, 'SUBMITTED');

    const edit = await call(`/api/v1/tenders/${tender.id}/quotations/${q1.id}`, 'PUT', {
      quotationDate: localToday(),
      lines: q1Lines,
    });
    assert.equal(edit.status, 409);
    assert.equal(edit.body?.error?.code, 'QUOTATION_LOCKED');
  });

  await t.test('WIN needs a submitted Final quotation', async () => {
    const early = await call(`/api/v1/tenders/${tender.id}/outcome`, 'PATCH', { outcome: 'WIN', closureNotes: 'PO received' });
    assert.equal(early.status, 409);
    assert.equal(early.body?.error?.code, 'FINAL_QUOTATION_REQUIRED');
  });

  await t.test('Q2 copies Q1 lines, needs a change summary, and becomes Final', async () => {
    const missing = await call(`/api/v1/tenders/${tender.id}/quotations`, 'POST', { quotationDate: localToday() });
    assert.equal(missing.status, 422);
    assert.equal(missing.body?.error?.code, 'CHANGE_SUMMARY_REQUIRED');

    const q2 = await call(`/api/v1/tenders/${tender.id}/quotations`, 'POST', {
      quotationDate: localToday(),
      changeSummary: 'Client asked for revised ceiling rate',
    });
    assert.equal(q2.status, 201);
    const q2Data = data(q2).quotation;
    assert.equal(q2Data.label, 'Q2');
    assert.equal(q2Data.lines.length, 2);
    assert.deepEqual(q2Data.changeFromPrevious, { previousLabel: 'Q1', totalDelta: '0.00' });

    const final = await call(`/api/v1/tenders/${tender.id}/quotations/${q2Data.id}`, 'PUT', {
      isFinal: true,
      quotationDate: localToday(),
      changeSummary: 'Negotiated ceiling rate',
      lines: [{ ...q1Lines[0], rate: '1200.00' }, q1Lines[1]],
    });
    assert.equal(final.status, 200);
    const finalData = data(final).quotation;
    assert.equal(finalData.label, 'Final');
    assert.equal(finalData.subtotal, '15499.97');
    assert.equal(finalData.changeFromPrevious.totalDelta, '-595.90');

    const submitted = await call(`/api/v1/tenders/${tender.id}/quotations/${finalData.id}/submit`, 'POST');
    assert.equal(submitted.status, 200);

    const more = await call(`/api/v1/tenders/${tender.id}/quotations`, 'POST', {
      quotationDate: localToday(),
      changeSummary: 'one more',
    });
    assert.equal(more.status, 409);
    assert.equal(more.body?.error?.code, 'FINAL_QUOTATION_EXISTS');
  });

  await t.test('WIN closes tender, opportunity and lead together', async () => {
    const noNotes = await call(`/api/v1/tenders/${tender.id}/outcome`, 'PATCH', { outcome: 'WIN' });
    assert.equal(noNotes.status, 422);

    const won = await call(`/api/v1/tenders/${tender.id}/outcome`, 'PATCH', {
      outcome: 'WIN',
      closureNotes: 'LOI received on final value',
    });
    assert.equal(won.status, 200);
    assert.equal(data(won).tender.status, 'WON');
    assert.equal(data(won).eligibleForProject, true);

    const opp = await call(`/api/v1/opportunities/${opportunity.id}`);
    assert.equal(data(opp).opportunity.stage, 'WON');
    assert.equal(data(opp).opportunity.probability, 100);
    assert.equal(data(opp).opportunity.estimatedValue, '15499.97');
    const leadNow = await call(`/api/v1/leads/${lead.id}`);
    assert.equal(data(leadNow).lead.status, 'WON');

    const edit = await call(`/api/v1/tenders/${tender.id}`, 'PUT', {
      title: 'Changed',
      receivedDate: localToday(),
      packages: ['INTERIOR', 'MEP'],
      ownerUserId: ownerId,
      status: 'NEGOTIATION',
    });
    assert.equal(edit.status, 409);
    assert.equal(edit.body?.error?.code, 'TENDER_CLOSED');
  });

  await t.test('LOSS requires a reason and closes the opportunity and lead as lost', async () => {
    const leadB = await qualified('B');
    const opp = data(await call('/api/v1/opportunities', 'POST', { leadId: leadB.id })).opportunity as Json;
    const tenderB = data(
      await call('/api/v1/tenders', 'POST', {
        opportunityId: opp.id,
        title: 'Office B',
        receivedDate: localToday(),
        packages: ['HVAC'],
      }),
    ).tender as Json;

    const noReason = await call(`/api/v1/tenders/${tenderB.id}/outcome`, 'PATCH', {
      outcome: 'LOSS',
      closureNotes: 'Client chose another vendor',
    });
    assert.equal(noReason.status, 422);

    const lost = await call(`/api/v1/tenders/${tenderB.id}/outcome`, 'PATCH', {
      outcome: 'LOSS',
      lossReason: 'Price higher than L1 by 8%',
      closureNotes: 'Client chose another vendor',
    });
    assert.equal(lost.status, 200);
    assert.equal(data(lost).tender.lossReason, 'Price higher than L1 by 8%');
    assert.equal(data(lost).eligibleForProject, false);

    const oppNow = await call(`/api/v1/opportunities/${opp.id}`);
    assert.equal(data(oppNow).opportunity.stage, 'LOST');
    const leadNow = await call(`/api/v1/leads/${leadB.id}`);
    assert.equal(data(leadNow).lead.status, 'LOST');
  });

  await t.test('an opportunity with an open tender cannot be marked lost directly', async () => {
    const leadC = await qualified('C');
    const opp = data(await call('/api/v1/opportunities', 'POST', { leadId: leadC.id })).opportunity as Json;
    await call('/api/v1/tenders', 'POST', {
      opportunityId: opp.id,
      title: 'Office C',
      receivedDate: localToday(),
      packages: ['INTERIOR'],
    });
    const refused = await call(`/api/v1/opportunities/${opp.id}/stage`, 'PATCH', {
      stage: 'LOST',
      lossReason: 'Budget cut',
      closureNotes: 'Project shelved',
    });
    assert.equal(refused.status, 409);
    assert.equal(refused.body?.error?.code, 'OPEN_TENDER_EXISTS');
  });

  await t.test('summaries count pipeline, wins and losses', async () => {
    const opps = data(await call('/api/v1/opportunities/summary'));
    assert.equal(opps.total, 3);
    assert.equal(opps.won, 1);
    assert.equal(opps.lost, 1);
    assert.equal(opps.winRate, 50);
    assert.equal(opps.wonValue, '15499.97');
    const tenders = data(await call('/api/v1/tenders/summary'));
    assert.equal(tenders.won, 1);
    assert.equal(tenders.lost, 1);
    assert.equal(tenders.open, 1);
    const listed = data(await call(`/api/v1/tenders?q=${encodeURIComponent(lead.code)}`));
    assert.equal(listed.total, 1);
    assert.equal(listed.tenders[0].latestQuotation.label, 'Final');
  });

  await t.test('another company cannot see these records', async () => {
    const other = await api(server.base, '/api/v1/auth/register', {
      method: 'POST',
      body: { email: 'other@example.com', password, firstName: 'Olu', lastName: 'Other' },
    });
    const otherCompany = await api(server.base, '/api/v1/tenants', {
      method: 'POST',
      token: data(other).accessToken,
      body: { name: 'Other Interiors' },
    });
    const otherToken = data(otherCompany).accessToken as string;
    assert.equal((await api(server.base, `/api/v1/tenders/${tender.id}`, { token: otherToken })).status, 404);
    assert.equal((await api(server.base, `/api/v1/opportunities/${opportunity.id}`, { token: otherToken })).status, 404);
    const list = data(await api(server.base, '/api/v1/opportunities', { token: otherToken }));
    assert.equal(list.total, 0);
  });

  await t.test('a member without BD permissions is refused', async () => {
    const member = await api(server.base, '/api/v1/auth/register', {
      method: 'POST',
      body: { email: 'site@example.com', password, firstName: 'Sita', lastName: 'Engineer' },
    });
    const invitation = await call(`/api/v1/tenants/${tenantId}/invitations`, 'POST', {
      email: 'site@example.com',
      roleCode: 'member',
    });
    const inviteToken = new URL(data(invitation).invitePath, 'http://localhost').searchParams.get('token');
    await api(server.base, '/api/v1/invitations/accept', {
      method: 'POST',
      token: data(member).accessToken,
      body: { token: inviteToken },
    });
    const switched = await api(server.base, '/api/v1/tenants/switch', {
      method: 'POST',
      token: data(member).accessToken,
      body: { tenantId },
    });
    const memberToken = data(switched).accessToken as string;
    for (const path of ['/api/v1/opportunities', '/api/v1/tenders', '/api/v1/follow-ups']) {
      const denied = await api(server.base, path, { token: memberToken });
      assert.equal(denied.status, 403, path);
    }
    const outcome = await api(server.base, `/api/v1/tenders/${tender.id}/outcome`, {
      method: 'PATCH',
      token: memberToken,
      body: { outcome: 'LOSS', lossReason: 'x', closureNotes: 'xyz' },
    });
    assert.equal(outcome.status, 403);
  });
});
