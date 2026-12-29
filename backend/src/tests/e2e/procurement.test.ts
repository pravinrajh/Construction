import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, localToday } from '../../shared/utils/people.js';
import { api, listen, type ApiResult } from '../support/http.js';
import { MemoryStore } from '../support/memory-store.js';

const password = 'Valid-pass-1';
type Json = Record<string, any>;
const data = (result: ApiResult) => result.body?.data as Json;
const today = localToday();
const year = today.slice(0, 4);

test('phase 5: procurement review, RFQ comparison, award and purchase orders by DOA', async (t) => {
  const store = new MemoryStore();
  const server = await listen(store);
  t.after(() => server.close());

  const registered = await api(server.base, '/api/v1/auth/register', {
    method: 'POST',
    body: { email: 'buyer@example.com', password, firstName: 'Bala', lastName: 'Buyer' },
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

  // ---------- project, BOQ and approved indents ----------
  await call(`/api/v1/tenants/${tenantId}`, 'PUT', { settings: { project_setup_approval: 'NONE', vendor_approval_separation: 'OFF' } });
  const categoryId = data(await call('/api/v1/materials/categories', 'POST', { name: 'Ceiling' })).category.id;
  const ceiling = data(await call('/api/v1/materials', 'POST', { description: 'Gypsum ceiling', uom: 'SQM', categoryId })).material.id;
  const lights = data(await call('/api/v1/materials', 'POST', { description: 'LED panel', uom: 'NOS', categoryId })).material.id;
  const lead = data(
    await call('/api/v1/leads', 'POST', {
      title: 'Office', source: 'REFERRAL', leadDate: today, ownerUserId: adminId, companyName: 'Client', contactPerson: 'Ravi',
      email: 'ravi@client.test', projectName: 'Office', projectType: 'COMMERCIAL',
    }),
  ).lead as Json;
  await call(`/api/v1/leads/${lead.id}/status`, 'PATCH', { status: 'QUALIFIED' });
  const opp = data(await call('/api/v1/opportunities', 'POST', { leadId: lead.id })).opportunity as Json;
  const tender = data(await call('/api/v1/tenders', 'POST', { opportunityId: opp.id, title: 'Office', receivedDate: today, packages: ['INTERIOR', 'MEP'] })).tender as Json;
  const quotation = data(
    await call(`/api/v1/tenders/${tender.id}/quotations`, 'POST', {
      isFinal: true, quotationDate: today,
      lines: [{ package: 'INTERIOR', description: 'Ceiling', uom: 'sqm', quantity: '850', rate: '1450', assumptions: null }],
    }),
  ).quotation as Json;
  await call(`/api/v1/tenders/${tender.id}/quotations/${quotation.id}/submit`, 'POST');
  await call(`/api/v1/tenders/${tender.id}/outcome`, 'PATCH', { outcome: 'WIN', closureNotes: 'Won' });
  const project = data(
    await call('/api/v1/projects', 'POST', {
      tenderId: tender.id, name: 'Office fit-out', siteAddress: 'Guindy', startDate: today, endDate: addDays(today, 120),
      projectHeadId: head.id, projectManagerId: manager.id, siteEngineerIds: [engineer.id],
    }),
  ).project as Json;
  await call(`/api/v1/projects/${project.id}/submit`, 'POST');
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

  async function approvedIndent(lines: Json[]) {
    const draft = data(
      await engineer.call('/api/v1/indents', 'POST', {
        projectId: project.id, requiredBy: addDays(today, 14), deliveryLocation: 'Site store, ground floor', purpose: 'Ceiling and lighting works', lines,
      }),
    );
    await engineer.call(`/api/v1/indents/${draft.indent.id}/submit`, 'POST');
    await manager.call(`/api/v1/indents/${draft.indent.id}/decision`, 'POST', { decision: 'APPROVE' });
    return data(await head.call(`/api/v1/indents/${draft.indent.id}/decision`, 'POST', { decision: 'APPROVE' }));
  }
  const indentA = await approvedIndent([{ boqItemId: ceilingItem, quantity: '300' }, { boqItemId: lightsItem, quantity: '100' }]);
  const indentB = await approvedIndent([{ boqItemId: ceilingItem, quantity: '50' }]);

  // ---------- vendors ----------
  const vendor = async (legalName: string, pan: string, submit = true) => {
    const created = data(
      await call('/api/v1/vendors', 'POST', {
        legalName, gstin: null, pan, contactPerson: 'Kumar', phone: '9840012345', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600032',
        paymentTerms: '30 days from invoice', creditDays: 30, categoryIds: [categoryId], bankName: null, bankAccountName: null, bankAccountNumber: null, bankIfsc: null,
      }),
    ).vendor as Json;
    if (submit) {
      await call(`/api/v1/vendors/${created.id}/submit`, 'POST');
      await call(`/api/v1/vendors/${created.id}/decision`, 'POST', { decision: 'APPROVE' });
    }
    return created.id as string;
  };
  const shree = await vendor('Shree Interiors Supply', 'AABCS1234F');
  const lumen = await vendor('Lumen Lighting Co', 'AAACL5678K');
  const pendingVendor = await vendor('Unverified Traders', 'AAACU1111Z', false);

  await t.test('an approved indent lands in the purchase review queue', async () => {
    assert.equal(indentA.indent.procurementStatus, 'PENDING');
    assert.equal((await engineer.call('/api/v1/procurement/review')).status, 403);
    const queue = data(await call('/api/v1/procurement/review'));
    assert.deepEqual(queue.indents.map((row: Json) => row.code).sort(), [indentA.indent.code, indentB.indent.code].sort());
    assert.equal(queue.indents.find((row: Json) => row.id === indentA.indent.id).lineCount, 2);
  });

  await t.test('purchase accepts one indent and sends the other back to the project team', async () => {
    const accepted = data(await call(`/api/v1/procurement/review/${indentA.indent.id}`, 'POST', { decision: 'ACCEPT' }));
    assert.equal(accepted.procurementStatus, 'ACCEPTED');
    assert.equal((await call(`/api/v1/procurement/review/${indentA.indent.id}`, 'POST', { decision: 'ACCEPT' })).body?.error?.code, 'INDENT_NOT_IN_REVIEW');
    assert.equal((await call(`/api/v1/procurement/review/${indentB.indent.id}`, 'POST', { decision: 'SEND_BACK' })).status, 422);
    await call(`/api/v1/procurement/review/${indentB.indent.id}`, 'POST', { decision: 'SEND_BACK', remarks: 'Specify the board thickness' });
    const back = data(await engineer.call(`/api/v1/indents/${indentB.indent.id}`));
    assert.equal(back.indent.status, 'DRAFT');
    assert.equal(back.indent.procurementStatus, 'SENT_BACK');
    assert.match(back.indent.closingRemarks, /board thickness/);
    assert.equal(data(await call('/api/v1/procurement/review')).indents.length, 0);
  });

  const lineFor = (lines: Json[], description: string) => lines.find((row: Json) => row.description === description) as Json;
  let rfqId = '';
  let ceilingLine = '';
  let lightsLine = '';
  let shreeRow = '';
  let lumenRow = '';

  await t.test('an RFQ goes to approved vendors only, for open lines of accepted indents', async () => {
    const open = data(await call(`/api/v1/procurement/open-lines?projectId=${project.id}`)).lines as Json[];
    assert.equal(open.length, 2);
    assert.equal(lineFor(open, 'Gypsum ceiling').balance, '300.000');
    const body = {
      projectId: project.id, title: 'Ceiling and LED panels', dueDate: addDays(today, 5), notes: null,
      indentLineIds: open.map((row) => row.indentLineId), vendorIds: [shree, lumen],
    };
    assert.equal((await call('/api/v1/procurement/rfqs', 'POST', { ...body, vendorIds: [shree, pendingVendor] })).body?.error?.code, 'VENDOR_NOT_APPROVED');
    assert.equal((await call('/api/v1/procurement/rfqs', 'POST', { ...body, dueDate: addDays(today, -1) })).status, 422);
    const created = data(await call('/api/v1/procurement/rfqs', 'POST', body));
    rfqId = created.rfq.id;
    assert.equal(created.rfq.code, `SIPL-RFQ-${year}-0001`);
    assert.equal(created.rfq.status, 'ISSUED');
    assert.equal(created.lines.length, 2);
    ceilingLine = lineFor(created.lines, 'Gypsum ceiling').id;
    lightsLine = lineFor(created.lines, 'LED panel').id;
    shreeRow = created.vendors.find((row: Json) => row.vendor.id === shree).id;
    lumenRow = created.vendors.find((row: Json) => row.vendor.id === lumen).id;
    assert.equal((await call('/api/v1/procurement/rfqs', 'POST', body)).body?.error?.code, 'LINE_ON_RFQ');
    const after = data(await call(`/api/v1/procurement/open-lines?projectId=${project.id}`)).lines as Json[];
    assert.equal(after[0].onRfq.code, created.rfq.code);
  });

  await t.test('quotes are compared line by line and overall, with L1 marked', async () => {
    const path = (row: string) => `/api/v1/procurement/rfqs/${rfqId}/vendors/${row}/quote`;
    assert.equal((await call(path(shreeRow), 'PUT', { lines: [{ rfqLineId: shreeRow, rate: '10', taxPercent: '18' }] })).status, 422);
    await call(path(shreeRow), 'PUT', {
      quoteRef: 'SIS/Q/118', quoteDate: today, freight: '5000', otherCharges: '0', deliveryDays: 10, paymentTerms: '30 days', validityDays: 30,
      lines: [
        { rfqLineId: ceilingLine, rate: '1400', taxPercent: '18' },
        { rfqLineId: lightsLine, rate: '2300', taxPercent: '18' },
      ],
    });
    const detail = data(
      await call(path(lumenRow), 'PUT', {
        quoteRef: 'LL-55', quoteDate: today, freight: '0', otherCharges: '0', deliveryDays: 7, paymentTerms: '45 days', validityDays: 15,
        lines: [
          { rfqLineId: ceilingLine, rate: '1500', taxPercent: '18' },
          { rfqLineId: lightsLine, rate: '2000', taxPercent: '18' },
        ],
      }),
    );
    const shreeEval = detail.vendors.find((row: Json) => row.id === shreeRow);
    const lumenEval = detail.vendors.find((row: Json) => row.id === lumenRow);
    assert.equal(shreeEval.evaluation.total, '772000.00');
    assert.equal(lumenEval.evaluation.total, '767000.00');
    assert.equal(lumenEval.isL1, true);
    const ceilingRow = detail.lines.find((row: Json) => row.id === ceilingLine);
    assert.equal(ceilingRow.l1RfqVendorId, shreeRow);
    assert.equal(ceilingRow.quotes.find((quote: Json) => quote.rfqVendorId === shreeRow).total, '495600.00');
    assert.equal(detail.lines.find((row: Json) => row.id === lightsLine).l1RfqVendorId, lumenRow);
  });

  let shreePo = '';
  let lumenPo = '';

  await t.test('awarding away from L1 needs a justification; one PO is raised per vendor', async () => {
    const award = (awards: Json[]) => call(`/api/v1/procurement/rfqs/${rfqId}/award`, 'POST', { awards });
    const missing = await award([{ rfqLineId: ceilingLine, rfqVendorId: lumenRow }]);
    assert.equal(missing.body?.error?.code, 'JUSTIFICATION_REQUIRED');
    const result = data(
      await award([
        { rfqLineId: ceilingLine, rfqVendorId: shreeRow },
        { rfqLineId: lightsLine, rfqVendorId: lumenRow },
      ]),
    );
    assert.equal(result.rfq.status, 'AWARDED');
    assert.deepEqual(result.created.map((po: Json) => po.code).sort(), [`SIPL-PO-${year}-0001`, `SIPL-PO-${year}-0002`]);
    assert.equal(result.purchaseOrders.length, 2);
    shreePo = result.purchaseOrders.find((po: Json) => po.vendor.id === shree).id;
    lumenPo = result.purchaseOrders.find((po: Json) => po.vendor.id === lumen).id;
    const po = data(await call(`/api/v1/procurement/purchase-orders/${shreePo}`));
    assert.equal(po.po.status, 'DRAFT');
    assert.equal(po.po.total, '500600.00');
    assert.equal(po.po.deliveryDate, addDays(today, 14));
    assert.deepEqual(po.check.route.map((row: Json) => row.stage), ['PURCHASE_APPROVER', 'DIRECTOR']);
  });

  await t.test('a draft PO can be edited within the indent quantity; a rate above BOQ adds the Director', async () => {
    const po = data(await call(`/api/v1/procurement/purchase-orders/${lumenPo}`));
    assert.deepEqual(po.check.route.map((row: Json) => row.stage), ['PURCHASE_APPROVER']);
    const edit = (quantity: string, rate: string, lineId = po.lines[0].id) =>
      call(`/api/v1/procurement/purchase-orders/${lumenPo}`, 'PUT', {
        deliveryLocation: 'Site store', deliveryDate: addDays(today, 10), paymentTerms: '45 days', otherTerms: null, freight: '0', otherCharges: '0',
        lines: [{ id: lineId, quantity, rate, taxPercent: '18' }],
      });
    assert.equal((await edit('150', '2000')).body?.error?.code, 'QUANTITY_EXCEEDS_INDENT');
    const above = data(await edit('100', '2300'));
    assert.equal(above.lines[0].rateVariancePct, 9.52);
    assert.equal(above.lines[0].aboveBoq, true);
    assert.deepEqual(above.check.route.map((row: Json) => row.stage), ['PURCHASE_APPROVER', 'DIRECTOR']);
    assert.match(above.check.route[1].reason, /rate above BOQ/);
    const back = data(await edit('100', '2000', above.lines[0].id));
    assert.equal(back.po.total, '236000.00');
  });

  await t.test('PO approval: creator cannot approve, approver approves, then purchase releases', async () => {
    const submitted = data(await call(`/api/v1/procurement/purchase-orders/${lumenPo}/submit`, 'POST'));
    assert.equal(submitted.po.status, 'PENDING_APPROVAL');
    assert.equal((await call(`/api/v1/procurement/purchase-orders/${lumenPo}/decision`, 'POST', { decision: 'APPROVE' })).body?.error?.code, 'SAME_PERSON');
    assert.equal((await manager.call(`/api/v1/procurement/purchase-orders/${lumenPo}/decision`, 'POST', { decision: 'APPROVE' })).status, 403);
    assert.equal((await call(`/api/v1/procurement/purchase-orders/${lumenPo}/release`, 'POST')).body?.error?.code, 'PO_NOT_APPROVED');
    store.grantPermission(tenantId, 'member', 'po.approve');
    assert.equal(data(await manager.call('/api/v1/procurement/purchase-orders/approvals')).purchaseOrders.length, 1);
    const approved = data(await manager.call(`/api/v1/procurement/purchase-orders/${lumenPo}/decision`, 'POST', { decision: 'APPROVE', remarks: 'L1 vendor' }));
    assert.equal(approved.po.status, 'APPROVED');
    assert.equal((await manager.call(`/api/v1/procurement/purchase-orders/${lumenPo}/release`, 'POST')).status, 403);
    const released = data(await call(`/api/v1/procurement/purchase-orders/${lumenPo}/release`, 'POST'));
    assert.equal(released.po.status, 'RELEASED');
    assert.equal(released.po.releasedBy.id, adminId);
  });

  await t.test('higher values route to the Director and, above the MD limit, the MD', async () => {
    await call(`/api/v1/tenants/${tenantId}`, 'PUT', { settings: { po_md_limit: '500500' } });
    const submitted = data(await call(`/api/v1/procurement/purchase-orders/${shreePo}/submit`, 'POST'));
    assert.deepEqual(submitted.approvals.map((row: Json) => row.stage), ['PURCHASE_APPROVER', 'DIRECTOR', 'MD']);
    await manager.call(`/api/v1/procurement/purchase-orders/${shreePo}/decision`, 'POST', { decision: 'APPROVE' });
    assert.equal((await manager.call(`/api/v1/procurement/purchase-orders/${shreePo}/decision`, 'POST', { decision: 'APPROVE' })).status, 403);
    store.grantPermission(tenantId, 'member', 'po.approve_director');
    store.grantPermission(tenantId, 'member', 'po.approve_md');
    await head.call(`/api/v1/procurement/purchase-orders/${shreePo}/decision`, 'POST', { decision: 'APPROVE' });
    const done = data(await head.call(`/api/v1/procurement/purchase-orders/${shreePo}/decision`, 'POST', { decision: 'APPROVE' }));
    assert.equal(done.po.status, 'APPROVED');
    assert.equal(data(await call(`/api/v1/procurement/open-lines?projectId=${project.id}`)).lines.length, 0);
  });

  await t.test('revising a released PO keeps a snapshot and goes through approval again', async () => {
    assert.equal((await call(`/api/v1/procurement/purchase-orders/${lumenPo}/revise`, 'POST', {})).status, 422);
    const revised = data(await call(`/api/v1/procurement/purchase-orders/${lumenPo}/revise`, 'POST', { reason: 'Client reduced the panel count' }));
    assert.equal(revised.po.status, 'DRAFT');
    assert.equal(revised.po.displayCode, `SIPL-PO-${year}-0002 R1`);
    assert.equal(revised.revisions.length, 1);
    assert.equal(revised.revisions[0].total, '236000.00');
    const edited = data(
      await call(`/api/v1/procurement/purchase-orders/${lumenPo}`, 'PUT', {
        deliveryLocation: 'Site store', deliveryDate: addDays(today, 10), paymentTerms: '45 days', otherTerms: null, freight: '0', otherCharges: '0',
        lines: [{ id: revised.lines[0].id, quantity: '80', rate: '2000', taxPercent: '18' }],
      }),
    );
    assert.equal(edited.po.total, '188800.00');
    await call(`/api/v1/procurement/purchase-orders/${lumenPo}/submit`, 'POST');
    const approved = data(await manager.call(`/api/v1/procurement/purchase-orders/${lumenPo}/decision`, 'POST', { decision: 'APPROVE' }));
    assert.equal(approved.po.status, 'APPROVED');
    assert.equal(approved.po.round, 2);
    const open = data(await call(`/api/v1/procurement/open-lines?projectId=${project.id}`)).lines as Json[];
    assert.equal(open.length, 1);
    assert.equal(open[0].balance, '20.000');
  });

  await t.test('cancelling a PO frees its quantity; an expired quote cannot be awarded', async () => {
    const cancelled = data(await call(`/api/v1/procurement/purchase-orders/${shreePo}/cancel`, 'POST', { reason: 'Vendor cannot meet the date' }));
    assert.equal(cancelled.po.status, 'CANCELLED');
    const open = data(await call(`/api/v1/procurement/open-lines?projectId=${project.id}`)).lines as Json[];
    assert.equal(lineFor(open, 'Gypsum ceiling').balance, '300.000');
    const rfq = data(
      await call('/api/v1/procurement/rfqs', 'POST', {
        projectId: project.id, title: 'Ceiling re-quote', dueDate: today, notes: null,
        indentLineIds: [lineFor(open, 'Gypsum ceiling').indentLineId], vendorIds: [shree],
      }),
    );
    const row = rfq.vendors[0].id;
    await call(`/api/v1/procurement/rfqs/${rfq.rfq.id}/vendors/${row}/quote`, 'PUT', {
      quoteDate: addDays(today, -30), validityDays: 10, lines: [{ rfqLineId: rfq.lines[0].id, rate: '1420', taxPercent: '18' }],
    });
    const expired = await call(`/api/v1/procurement/rfqs/${rfq.rfq.id}/award`, 'POST', { awards: [{ rfqLineId: rfq.lines[0].id, rfqVendorId: row }] });
    assert.equal(expired.body?.error?.code, 'QUOTE_EXPIRED');
  });

  await t.test('the summary counts work in each stage', async () => {
    const summary = data(await call('/api/v1/procurement/summary'));
    assert.equal(summary.purchaseOrders.APPROVED, 1);
    assert.equal(summary.purchaseOrders.CANCELLED, 1);
    assert.equal(summary.rfqs.AWARDED, 1);
    assert.equal(summary.rfqs.ISSUED, 1);
    assert.equal(summary.rules.mdLimit, 500500);
  });

  await t.test('a PO can be raised without an RFQ, from a template, under the same controls', async () => {
    const path = '/api/v1/procurement';
    const template = {
      name: 'Ceiling repeat order', description: 'Rate contract', vendorId: shree, deliveryLocation: 'Site store', deliveryDays: 7, paymentTerms: '30 days', otherTerms: 'Unloading by vendor', taxPercent: '18',
      charges: [{ type: 'TRANSPORT', description: null, amount: '2500' }],
    };
    const saved = data(await call(`${path}/po-templates`, 'POST', template));
    assert.equal(saved.templates[0].charges[0].amount, '2500');
    assert.equal(saved.templates[0].vendor.id, shree);
    assert.equal((await call(`${path}/po-templates`, 'POST', { ...template, name: 'CEILING repeat order' })).body?.error?.code, 'TEMPLATE_EXISTS');
    assert.equal((await call(`${path}/po-templates`, 'POST', { ...template, name: 'Other', vendorId: pendingVendor })).body?.error?.code, 'VENDOR_NOT_APPROVED');
    assert.equal((await engineer.call(`${path}/po-templates`, 'POST', { ...template, name: 'Mine' })).status, 403);

    const line = lineFor(data(await call(`${path}/open-lines?projectId=${project.id}`)).lines as Json[], 'Gypsum ceiling');
    const order = (extra: Json = {}, quantity = '120') => ({
      vendorId: shree, reason: 'Repeat order on the approved rate contract', deliveryLocation: 'Site store', deliveryDate: addDays(today, 7), paymentTerms: '30 days', otherTerms: null, charges: template.charges,
      lines: [{ indentLineId: line.indentLineId, quantity, rate: '1400', taxPercent: '18' }], ...extra,
    });
    const create = (body: Json) => call(`${path}/purchase-orders`, 'POST', body);
    assert.equal((await create(order())).body?.error?.code, 'LINE_ON_RFQ');
    await call(`${path}/rfqs/${line.onRfq.id}/cancel`, 'POST', { reason: 'Using the rate contract' });
    assert.equal((await create(order({}, '301'))).body?.error?.code, 'QUANTITY_EXCEEDS_INDENT');
    assert.equal((await create(order({ vendorId: pendingVendor }))).body?.error?.code, 'VENDOR_NOT_APPROVED');
    assert.equal((await create(order({ reason: '' }))).status, 422);
    assert.equal((await engineer.call(`${path}/purchase-orders`, 'POST', order())).status, 403);

    await call('/api/v1/settings/rules', 'PUT', { values: { po_direct_allowed: 'false' } });
    assert.equal((await create(order())).body?.error?.code, 'DIRECT_PO_OFF');
    await call('/api/v1/settings/rules', 'PUT', { values: { po_direct_allowed: 'true' } });

    const po = data(await create(order()));
    assert.equal(po.po.status, 'DRAFT');
    assert.equal(po.rfq, null);
    assert.equal(po.po.directReason, 'Repeat order on the approved rate contract');
    assert.equal(po.po.total, '200740.00'); // 120 x 1400 + 18% + 2500
    assert.equal(po.charges[0].type, 'TRANSPORT');
    assert.equal(lineFor(data(await call(`${path}/open-lines?projectId=${project.id}`)).lines as Json[], 'Gypsum ceiling').balance, '180.000');
    const submitted = data(await call(`${path}/purchase-orders/${po.po.id}/submit`, 'POST'));
    assert.equal(submitted.po.status, 'PENDING_APPROVAL');
    assert.equal(submitted.currentStage.stage, 'PURCHASE_APPROVER');
    assert.equal((await call(`${path}/purchase-orders/${po.po.id}/decision`, 'POST', { decision: 'APPROVE' })).status, 403, 'the creator cannot approve');

    assert.equal(data(await call(`${path}/po-templates/${saved.templates[0].id}`, 'DELETE')).templates.length, 0);
  });
});
