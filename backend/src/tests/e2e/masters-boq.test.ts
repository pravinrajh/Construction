import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, localToday } from '../../shared/utils/people.js';
import { api, listen, type ApiResult } from '../support/http.js';
import { MemoryStore } from '../support/memory-store.js';

const password = 'Valid-pass-1';
type Json = Record<string, any>;
const data = (result: ApiResult) => result.body?.data as Json;
const today = localToday();

test('phase 3: materials, vendors and project BOQ', async (t) => {
  const store = new MemoryStore();
  const server = await listen(store);
  t.after(() => server.close());

  const registered = await api(server.base, '/api/v1/auth/register', {
    method: 'POST',
    body: { email: 'admin@example.com', password, firstName: 'Anita', lastName: 'Admin' },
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

  // Members may approve vendors (but not see bank details or edit vendors).
  store.grantPermission(tenantId, 'member', 'vendors.read');
  store.grantPermission(tenantId, 'member', 'vendors.approve');
  const head = await member('Harish');
  const manager = await member('Priya');
  const engineer = await member('Senthil');

  // ---------- materials ----------
  let ceiling = '';
  let lights = '';
  let acoustic = '';
  let civil = '';
  let categoryId = '';

  await t.test('categories are created once per name', async () => {
    const first = data(await call('/api/v1/materials/categories', 'POST', { name: 'False Ceiling' }));
    const again = data(await call('/api/v1/materials/categories', 'POST', { name: '  false   ceiling ' }));
    assert.equal(again.existed, true);
    assert.equal(again.category.id, first.category.id);
    categoryId = first.category.id;
    assert.equal((await engineer.call('/api/v1/materials/categories', 'POST', { name: 'Paint' })).status, 403);
  });

  await t.test('materials get codes, block exact duplicates and warn on similar ones', async () => {
    const created = data(
      await call('/api/v1/materials', 'POST', {
        description: 'Gypsum board ceiling',
        specification: '12.5 mm, grid system',
        uom: 'sqm',
        categoryId,
        hsnCode: '6809',
        gstRate: '18',
        aliases: ['POP ceiling', 'drywall ceiling'],
      }),
    );
    assert.equal(created.material.code, 'MAT-00001');
    assert.equal(created.material.uom, 'SQM');
    ceiling = created.material.id;

    const duplicate = await call('/api/v1/materials', 'POST', {
      description: 'GYPSUM  Board Ceiling',
      specification: '12.5 MM, grid system',
      uom: 'SQM',
      categoryId,
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body?.error?.code, 'MATERIAL_DUPLICATE');
    assert.match(duplicate.body?.error?.message ?? '', /MAT-00001/);

    const variant = data(
      await call('/api/v1/materials', 'POST', { description: 'Gypsum board ceiling', specification: '15 mm moisture resistant', uom: 'SQM', categoryId }),
    );
    assert.equal(variant.material.code, 'MAT-00002');
    assert.deepEqual(variant.similar.map((row: Json) => row.code), ['MAT-00001']);

    lights = data(await call('/api/v1/materials', 'POST', { description: 'LED panel light 2x2', uom: 'nos', categoryId })).material.id;
    acoustic = data(await call('/api/v1/materials', 'POST', { description: 'Acoustic wall panel', uom: 'sqm', categoryId })).material.id;
    civil = data(await call('/api/v1/materials', 'POST', { description: 'Old civil item', uom: 'cum', categoryId })).material.id;

    const badHsn = await call('/api/v1/materials', 'POST', { description: 'Paint', uom: 'ltr', categoryId, hsnCode: '12' });
    assert.equal(badHsn.status, 422);
  });

  await t.test('every member can search the catalogue, including aliases; only managers edit it', async () => {
    const found = data(await engineer.call('/api/v1/materials?q=drywall'));
    assert.equal(found.total, 1);
    assert.equal(found.materials[0].code, 'MAT-00001');
    assert.equal((await engineer.call('/api/v1/materials', 'POST', { description: 'X item', uom: 'nos', categoryId })).status, 403);
    const inactive = await call(`/api/v1/materials/${civil}`, 'PUT', { description: 'Old civil item', uom: 'cum', categoryId, status: 'INACTIVE' });
    assert.equal(data(inactive).material.status, 'INACTIVE');
    assert.equal(data(await call('/api/v1/materials?status=ACTIVE')).total, 4);
  });

  // ---------- vendors ----------
  const vendorBody = (overrides: Json = {}) => ({
    legalName: 'Shree Interiors Supply Pvt Ltd',
    gstin: '33AABCS1234F1Z5',
    pan: 'AABCS1234F',
    contactPerson: 'Kumar',
    phone: '9840012345',
    city: 'Chennai',
    state: 'Tamil Nadu',
    postalCode: '600032',
    paymentTerms: '30 days from invoice',
    creditDays: 30,
    categoryIds: [categoryId],
    bankName: 'HDFC Bank',
    bankAccountName: 'Shree Interiors Supply',
    bankAccountNumber: '50200012341234',
    bankIfsc: 'HDFC0001234',
    ...overrides,
  });
  let vendorId = '';

  await t.test('vendors validate GSTIN, refuse duplicates, and need complete details to submit', async () => {
    const invalid = await call('/api/v1/vendors', 'POST', vendorBody({ gstin: '33ABC' }));
    assert.equal(invalid.status, 422);
    const created = data(await call('/api/v1/vendors', 'POST', vendorBody({ categoryIds: [] })));
    vendorId = created.vendor.id;
    assert.equal(created.vendor.code, 'VEN-0001');
    assert.equal(created.vendor.status, 'DRAFT');
    assert.equal(created.vendor.bank.accountNumber, '50200012341234');
    const twin = await call('/api/v1/vendors', 'POST', vendorBody({ legalName: 'Another name' }));
    assert.equal(twin.status, 409);
    assert.equal(twin.body?.error?.code, 'VENDOR_GSTIN_EXISTS');

    const incomplete = await call(`/api/v1/vendors/${vendorId}/submit`, 'POST');
    assert.equal(incomplete.status, 422);
    await call(`/api/v1/vendors/${vendorId}`, 'PUT', vendorBody());
    const submitted = data(await call(`/api/v1/vendors/${vendorId}/submit`, 'POST'));
    assert.equal(submitted.vendor.status, 'PENDING_APPROVAL');
  });

  await t.test('maker-checker: the submitter cannot approve; another approver can, without seeing bank details', async () => {
    const own = await call(`/api/v1/vendors/${vendorId}/decision`, 'POST', { decision: 'APPROVE' });
    assert.equal(own.status, 403);
    assert.equal(own.body?.error?.code, 'SAME_PERSON');

    const viewed = data(await head.call(`/api/v1/vendors/${vendorId}`));
    assert.equal(viewed.vendor.bank.visible, false);
    assert.equal(viewed.vendor.bank.accountNumber, '••••••••1234');
    assert.equal(viewed.can.decide, true);
    assert.equal(viewed.can.edit, false);

    const approved = data(await head.call(`/api/v1/vendors/${vendorId}/decision`, 'POST', { decision: 'APPROVE', remarks: 'KYC verified' }));
    assert.equal(approved.vendor.status, 'APPROVED');
    const selectable = data(await call('/api/v1/vendors?selectable=true'));
    assert.deepEqual(selectable.vendors.map((row: Json) => row.code), ['VEN-0001']);
    assert.equal((await head.call(`/api/v1/vendors/${vendorId}`, 'PUT', vendorBody())).status, 403);
  });

  await t.test('changing bank details on an approved vendor sends it back for approval', async () => {
    const minor = data(await call(`/api/v1/vendors/${vendorId}`, 'PUT', vendorBody({ phone: '9840099999' })));
    assert.equal(minor.reapprovalRequired, false);
    assert.equal(minor.vendor.status, 'APPROVED');

    const changed = data(await call(`/api/v1/vendors/${vendorId}`, 'PUT', vendorBody({ bankAccountNumber: '50200099998888' })));
    assert.equal(changed.reapprovalRequired, true);
    assert.equal(changed.vendor.status, 'PENDING_APPROVAL');
    assert.equal(changed.history.at(-1).action, 'CHANGE_SUBMITTED');
    assert.equal(data(await call('/api/v1/vendors?selectable=true')).total, 0);
    await head.call(`/api/v1/vendors/${vendorId}/decision`, 'POST', { decision: 'APPROVE' });
  });

  await t.test('document expiry is tracked', async () => {
    await call(`/api/v1/vendors/${vendorId}/documents`, 'POST', { docType: 'GST_CERTIFICATE', docNumber: '33AABCS1234F1Z5' });
    await call(`/api/v1/vendors/${vendorId}/documents`, 'POST', { docType: 'INSURANCE', validTo: addDays(today, -1) });
    const detail = data(await call(`/api/v1/vendors/${vendorId}/documents`, 'POST', { docType: 'ISO_CERTIFICATE', validTo: addDays(today, 10) }));
    assert.deepEqual(detail.documents.map((row: Json) => row.state), ['NO_EXPIRY', 'EXPIRED', 'EXPIRING']);
    assert.deepEqual(detail.vendor.documentAlerts, { expired: 1, expiring: 1 });
    const summary = data(await call('/api/v1/vendors/summary'));
    assert.equal(summary.documents.expired, 1);
  });

  await t.test('blocking needs a reason and removes the vendor from selection', async () => {
    assert.equal((await head.call(`/api/v1/vendors/${vendorId}/block`, 'POST', {})).status, 422);
    const blocked = data(await head.call(`/api/v1/vendors/${vendorId}/block`, 'POST', { reason: 'Quality complaints on last two deliveries' }));
    assert.equal(blocked.vendor.status, 'BLOCKED');
    assert.equal(data(await call('/api/v1/vendors?selectable=true')).total, 0);
    const unblocked = data(await head.call(`/api/v1/vendors/${vendorId}/unblock`, 'POST', { reason: 'Corrective action accepted' }));
    assert.equal(unblocked.vendor.status, 'APPROVED');
  });

  await t.test('a company can allow the submitter to approve', async () => {
    await call(`/api/v1/tenants/${tenantId}`, 'PUT', { settings: { vendor_approval_separation: 'OFF' } });
    const second = data(await call('/api/v1/vendors', 'POST', vendorBody({ legalName: 'Second Vendor', gstin: null, pan: 'AAACP9999Q', bankAccountNumber: null })));
    await call(`/api/v1/vendors/${second.vendor.id}/submit`, 'POST');
    const approved = await call(`/api/v1/vendors/${second.vendor.id}/decision`, 'POST', { decision: 'APPROVE' });
    assert.equal(data(approved).vendor.status, 'APPROVED');
  });

  // ---------- project with BOQ ----------
  await call(`/api/v1/tenants/${tenantId}`, 'PUT', { settings: { project_setup_approval: 'NONE' } });
  const lead = data(
    await call('/api/v1/leads', 'POST', {
      title: 'Office',
      source: 'REFERRAL',
      leadDate: today,
      ownerUserId: adminId,
      companyName: 'Client',
      contactPerson: 'Ravi',
      email: 'ravi@client.test',
      projectName: 'Office',
      projectType: 'COMMERCIAL',
    }),
  ).lead as Json;
  await call(`/api/v1/leads/${lead.id}/status`, 'PATCH', { status: 'QUALIFIED' });
  const opp = data(await call('/api/v1/opportunities', 'POST', { leadId: lead.id })).opportunity as Json;
  const tender = data(await call('/api/v1/tenders', 'POST', { opportunityId: opp.id, title: 'Office', receivedDate: today, packages: ['INTERIOR', 'MEP'] })).tender as Json;
  const quote = data(
    await call(`/api/v1/tenders/${tender.id}/quotations`, 'POST', {
      isFinal: true,
      quotationDate: today,
      lines: [{ package: 'INTERIOR', description: 'Ceiling', uom: 'sqm', quantity: '850', rate: '1450', assumptions: null }],
    }),
  ).quotation as Json;
  await call(`/api/v1/tenders/${tender.id}/quotations/${quote.id}/submit`, 'POST');
  await call(`/api/v1/tenders/${tender.id}/outcome`, 'PATCH', { outcome: 'WIN', closureNotes: 'Won' });
  const project = data(
    await call('/api/v1/projects', 'POST', {
      tenderId: tender.id,
      name: 'Office fit-out',
      siteAddress: 'Guindy, Chennai',
      startDate: today,
      endDate: addDays(today, 120),
      projectHeadId: head.id,
      projectManagerId: manager.id,
      siteEngineerIds: [engineer.id],
    }),
  ).project as Json;
  await call(`/api/v1/projects/${project.id}/submit`, 'POST');
  const boqPath = `/api/v1/projects/${project.id}/boq`;
  let baselineId = '';
  let baselineItems: string[] = [];

  await t.test('the Final quotation is offered as a starting point', async () => {
    const source = data(await manager.call(`${boqPath}/source-lines`));
    assert.equal(source.quotation.label, 'Final');
    assert.equal(source.lines[0].description, 'Ceiling');
  });

  await t.test('baseline: prepared by the Project Manager from catalogue materials only', async () => {
    assert.equal((await engineer.call(`${boqPath}/versions`, 'POST', { lines: [] })).status, 403);
    const inactiveMaterial = await manager.call(`${boqPath}/versions`, 'POST', {
      lines: [{ package: 'INTERIOR', materialId: civil, quantity: '10', rate: '100' }],
    });
    assert.equal(inactiveMaterial.status, 409);
    assert.equal(inactiveMaterial.body?.error?.code, 'MATERIAL_INACTIVE');
    const zero = await manager.call(`${boqPath}/versions`, 'POST', { lines: [{ package: 'INTERIOR', materialId: ceiling, quantity: '0', rate: '100' }] });
    assert.equal(zero.status, 422);

    const created = data(
      await manager.call(`${boqPath}/versions`, 'POST', {
        lines: [
          { package: 'INTERIOR', materialId: ceiling, quantity: '850', rate: '1450' },
          { package: 'MEP', materialId: lights, quantity: '120', rate: '2100' },
        ],
      }),
    );
    baselineId = created.version.id;
    assert.equal(created.version.label, 'Baseline');
    assert.equal(created.version.totalValue, '1484500.00');
    assert.equal(created.lines[0].uom, 'SQM');
    assert.equal(created.lines[0].description, 'Gypsum board ceiling');
    baselineItems = created.lines.map((row: Json) => row.itemId);

    const extra = data(await manager.call(`${boqPath}/versions/${baselineId}/lines`, 'POST', { package: 'INTERIOR', materialId: acoustic, quantity: '5', rate: '10' }));
    assert.equal(extra.lines.length, 3);
    const removed = data(await manager.call(`${boqPath}/versions/${baselineId}/lines/${extra.lines[2].itemId}`, 'DELETE'));
    assert.equal(removed.lines.length, 2);
    assert.equal(removed.version.totalValue, '1484500.00');
  });

  await t.test('baseline approval: Project Head only, with send-back', async () => {
    await manager.call(`${boqPath}/versions/${baselineId}/submit`, 'POST');
    const byManager = await manager.call(`${boqPath}/versions/${baselineId}/decision`, 'POST', { decision: 'APPROVE' });
    assert.equal(byManager.status, 403);
    const locked = await manager.call(`${boqPath}/versions/${baselineId}/lines/${baselineItems[0]}`, 'PUT', {
      description: 'Changed while pending',
      quantity: '1',
      rate: '1',
    });
    assert.equal(locked.status, 409);
    const back = data(await head.call(`${boqPath}/versions/${baselineId}/decision`, 'POST', { decision: 'SEND_BACK', remarks: 'Check LED rate' }));
    assert.equal(back.version.status, 'DRAFT');
    assert.equal(back.version.reviewRemarks, 'Check LED rate');
    await manager.call(`${boqPath}/versions/${baselineId}/submit`, 'POST');
    const approved = data(await head.call(`${boqPath}/versions/${baselineId}/decision`, 'POST', { decision: 'APPROVE' }));
    assert.equal(approved.version.status, 'APPROVED');
  });

  let revisionId = '';
  await t.test('revision copies approved lines, keeps item identity, and never deletes approved items', async () => {
    const noReason = await manager.call(`${boqPath}/versions`, 'POST', {});
    assert.equal(noReason.status, 422);
    const rev = data(await manager.call(`${boqPath}/versions`, 'POST', { reason: 'Client added acoustic treatment', effectiveDate: today }));
    revisionId = rev.version.id;
    assert.equal(rev.version.label, 'Rev 1');
    assert.deepEqual(rev.lines.map((row: Json) => row.itemId), baselineItems);
    assert.equal(rev.lines.every((row: Json) => row.removable === false), true);

    const remove = await manager.call(`${boqPath}/versions/${revisionId}/lines/${baselineItems[1]}`, 'DELETE');
    assert.equal(remove.status, 409);
    assert.equal(remove.body?.error?.code, 'BOQ_ITEM_APPROVED');

    await manager.call(`${boqPath}/versions/${revisionId}/lines/${baselineItems[0]}`, 'PUT', { description: 'Gypsum board ceiling', quantity: '900', rate: '1450' });
    await manager.call(`${boqPath}/versions/${revisionId}/lines/${baselineItems[1]}`, 'PUT', { description: 'LED panel light 2x2', quantity: '0', rate: '2100' });
    const updated = data(await manager.call(`${boqPath}/versions/${revisionId}/lines`, 'POST', { package: 'INTERIOR', materialId: acoustic, quantity: '50', rate: '3200' }));
    assert.equal(updated.version.totalValue, '1465000.00');
    assert.deepEqual(updated.variance.fromBaseline, { value: '-19500.00', percent: -1.3 });
    const ceilingRow = updated.lines.find((row: Json) => row.itemId === baselineItems[0]);
    assert.deepEqual(ceilingRow.previous, { quantity: '850.000', rate: '1450.00', amount: '1232500.00' });
    assert.equal(ceilingRow.changed, true);
    assert.equal(updated.lines.find((row: Json) => row.material.id === acoustic).isNew, true);
  });

  await t.test('approving a revision supersedes the previous version but leaves the baseline intact', async () => {
    await manager.call(`${boqPath}/versions/${revisionId}/submit`, 'POST');
    await head.call(`${boqPath}/versions/${revisionId}/decision`, 'POST', { decision: 'APPROVE' });
    const overview = data(await engineer.call(boqPath));
    assert.deepEqual(overview.versions.map((row: Json) => [row.label, row.status]), [
      ['Baseline', 'SUPERSEDED'],
      ['Rev 1', 'APPROVED'],
    ]);
    assert.equal(overview.currentVersionId, revisionId);
    assert.deepEqual(overview.versions[1].changeFromBaseline, { value: '-19500.00', percent: -1.3 });
    const baseline = data(await engineer.call(`${boqPath}/versions/${baselineId}`));
    assert.equal(baseline.version.totalValue, '1484500.00');
    assert.deepEqual(baseline.lines.map((row: Json) => row.quantity), ['850.000', '120.000']);
    assert.equal(overview.can.createRevision, false);
  });

  await t.test('the Project Head cannot approve a revision they submitted', async () => {
    const rev2 = data(await head.call(`${boqPath}/versions`, 'POST', { reason: 'Rate correction', effectiveDate: today }));
    await head.call(`${boqPath}/versions/${rev2.version.id}/submit`, 'POST');
    const own = await head.call(`${boqPath}/versions/${rev2.version.id}/decision`, 'POST', { decision: 'APPROVE' });
    assert.equal(own.status, 403);
    assert.equal(own.body?.error?.code, 'SAME_PERSON');
    assert.equal(data(await head.call(`${boqPath}/versions/${rev2.version.id}`)).waitingForOtherApprover, true);
  });
});
