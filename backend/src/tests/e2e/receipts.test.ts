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
const year = today.slice(0, 4);

test('phase 6: GRN, supplier invoices with three-way match, and payment releases', async (t) => {
  const store = new MemoryStore();
  const server = await listen(store);
  t.after(() => server.close());

  const registered = await api(server.base, '/api/v1/auth/register', {
    method: 'POST',
    body: { email: 'accounts@example.com', password, firstName: 'Anu', lastName: 'Admin' },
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
  const settings = (extra: Record<string, string> = {}) =>
    call(`/api/v1/tenants/${tenantId}`, 'PUT', {
      settings: { project_setup_approval: 'NONE', vendor_approval_separation: 'OFF', po_approver_limit: '1000000', ...extra },
    });

  // ---------- a released purchase order: 300 SQM ceiling @ 1400 and 100 LED panels @ 2000, 18% GST ----------
  await settings();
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
  const indent = data(
    await engineer.call('/api/v1/indents', 'POST', {
      projectId: project.id, requiredBy: addDays(today, 14), deliveryLocation: 'Site store', purpose: 'Ceiling and lighting',
      lines: [{ boqItemId: ceilingItem, quantity: '300' }, { boqItemId: lightsItem, quantity: '100' }],
    }),
  );
  await engineer.call(`/api/v1/indents/${indent.indent.id}/submit`, 'POST');
  await manager.call(`/api/v1/indents/${indent.indent.id}/decision`, 'POST', { decision: 'APPROVE' });
  await head.call(`/api/v1/indents/${indent.indent.id}/decision`, 'POST', { decision: 'APPROVE' });
  await call(`/api/v1/procurement/review/${indent.indent.id}`, 'POST', { decision: 'ACCEPT' });
  const vendor = data(
    await call('/api/v1/vendors', 'POST', {
      legalName: 'Shree Interiors Supply', gstin: '33AABCS1234F1Z5', pan: 'AABCS1234F', contactPerson: 'Kumar', phone: '9840012345', city: 'Chennai',
      state: 'Tamil Nadu', postalCode: '600032', paymentTerms: '30 days', creditDays: 30, categoryIds: [categoryId],
      bankName: null, bankAccountName: null, bankAccountNumber: null, bankIfsc: null,
    }),
  ).vendor as Json;
  await call(`/api/v1/vendors/${vendor.id}/submit`, 'POST');
  await call(`/api/v1/vendors/${vendor.id}/decision`, 'POST', { decision: 'APPROVE' });
  const open = data(await call(`/api/v1/procurement/open-lines?projectId=${project.id}`)).lines as Json[];
  const rfq = data(
    await call('/api/v1/procurement/rfqs', 'POST', {
      projectId: project.id, title: 'Ceiling and lights', dueDate: addDays(today, 3), notes: null,
      indentLineIds: open.map((row) => row.indentLineId), vendorIds: [vendor.id],
    }),
  );
  const rfqLine = (description: string) => rfq.lines.find((row: Json) => row.description === description).id as string;
  await call(`/api/v1/procurement/rfqs/${rfq.rfq.id}/vendors/${rfq.vendors[0].id}/quote`, 'PUT', {
    quoteRef: 'SIS/Q/1', quoteDate: today, freight: '0', otherCharges: '0', deliveryDays: 7, paymentTerms: '30 days', validityDays: 30,
    lines: [
      { rfqLineId: rfqLine('Gypsum ceiling'), rate: '1400', taxPercent: '18' },
      { rfqLineId: rfqLine('LED panel'), rate: '2000', taxPercent: '18' },
    ],
  });
  const award = data(
    await call(`/api/v1/procurement/rfqs/${rfq.rfq.id}/award`, 'POST', {
      awards: [
        { rfqLineId: rfqLine('Gypsum ceiling'), rfqVendorId: rfq.vendors[0].id },
        { rfqLineId: rfqLine('LED panel'), rfqVendorId: rfq.vendors[0].id },
      ],
    }),
  );
  const poId = award.purchaseOrders[0].id as string;
  const poDetail = data(await call(`/api/v1/procurement/purchase-orders/${poId}`));
  assert.equal(poDetail.po.total, '731600.00');
  const ceilingIndentLine = (await poReceiptsLine('Gypsum ceiling')).indentLineId as string;
  const lightsIndentLine = (await poReceiptsLine('LED panel')).indentLineId as string;
  async function poReceiptsLine(description: string) {
    return (data(await call(`/api/v1/stores/purchase-orders/${poId}`)).lines as Json[]).find((row) => row.description === description) as Json;
  }

  const grnBody = (lines: Json[], extra: Json = {}) => ({
    poId, receiptDate: today, deliveryNote: 'DC-101', deliveryNoteDate: today, vehicleNo: 'TN 09 AB 1234', inspectionStatus: 'PASSED', remarks: null, lines, ...extra,
  });

  await t.test('material can be received only against a released PO, by users who record deliveries', async () => {
    const before = await call('/api/v1/stores/grns', 'POST', grnBody([{ indentLineId: ceilingIndentLine, challanQty: '10', receivedQty: '10', acceptedQty: '10' }]));
    assert.equal(code(before), 'PO_NOT_RELEASED');
    await call(`/api/v1/procurement/purchase-orders/${poId}/submit`, 'POST');
    store.grantPermission(tenantId, 'member', 'po.approve');
    await manager.call(`/api/v1/procurement/purchase-orders/${poId}/decision`, 'POST', { decision: 'APPROVE' });
    assert.equal(data(await call(`/api/v1/procurement/purchase-orders/${poId}/release`, 'POST')).po.status, 'RELEASED');
    assert.equal((await engineer.call('/api/v1/stores/grns', 'POST', grnBody([{ indentLineId: ceilingIndentLine, challanQty: '1', receivedQty: '1', acceptedQty: '1' }]))).status, 403);
    store.grantPermission(tenantId, 'member', 'grn.manage');
    const expected = data(await engineer.call('/api/v1/stores/expected-deliveries'));
    assert.equal(expected.deliveries.length, 1);
    assert.equal(expected.deliveries[0].lines.length, 2);
  });

  let cleanGrn = '';
  let flaggedGrn = '';

  await t.test('a clean GRN is accepted on submission and updates the PO balance', async () => {
    const created = data(
      await engineer.call('/api/v1/stores/grns', 'POST', grnBody([{ indentLineId: ceilingIndentLine, challanQty: '100', receivedQty: '100', acceptedQty: '100' }], { submit: true })),
    );
    cleanGrn = created.grn.id;
    assert.equal(created.grn.code, `SIPL-GRN-${year}-0001`);
    assert.equal(created.grn.status, 'APPROVED');
    assert.deepEqual(created.discrepancies, []);
    assert.equal(created.grn.acceptedValue, '165200.00');
    const receipts = data(await call(`/api/v1/stores/purchase-orders/${poId}`));
    assert.equal(receipts.receiptStatus, 'PARTIAL');
    const ceilingRow = receipts.lines.find((row: Json) => row.indentLineId === ceilingIndentLine);
    assert.equal(ceilingRow.acceptedQty, '100.000');
    assert.equal(ceilingRow.balanceQty, '200.000');
    assert.equal(data(await call(`/api/v1/procurement/purchase-orders/${poId}`)).lines.find((row: Json) => row.description === 'Gypsum ceiling').receivedQty, '100.000');
  });

  await t.test('acceptance beyond the PO quantity is blocked unless within the over-receipt tolerance', async () => {
    const tooMuch = await engineer.call('/api/v1/stores/grns', 'POST', grnBody([{ indentLineId: ceilingIndentLine, challanQty: '210', receivedQty: '210', acceptedQty: '210' }]));
    assert.equal(code(tooMuch), 'OVER_RECEIPT');
    assert.match(String(tooMuch.body?.error?.message), /only 200 SQM more/);
    await settings({ grn_over_receipt_tolerance: '5' });
    const draft = data(await engineer.call('/api/v1/stores/grns', 'POST', grnBody([{ indentLineId: ceilingIndentLine, challanQty: '210', receivedQty: '210', acceptedQty: '210' }])));
    assert.equal(draft.grn.status, 'DRAFT');
    assert.equal(draft.discrepanciesArePreview, true);
    assert.match(draft.discrepancies[0], /10 SQM more than ordered/);
    await engineer.call(`/api/v1/stores/grns/${draft.grn.id}/cancel`, 'POST', { reason: 'Entered by mistake' });
    await settings({ grn_over_receipt_tolerance: '0' });
  });

  await t.test('short, rejected and inspection findings wait for an approver who did not record the GRN', async () => {
    const lines = [{ indentLineId: lightsIndentLine, challanQty: '100', receivedQty: '98', acceptedQty: '95' }];
    assert.equal(code(await engineer.call('/api/v1/stores/grns', 'POST', grnBody(lines, { inspectionStatus: 'PARTIAL', submit: true }))), 'REJECTION_REASON_REQUIRED');
    const draft = data(
      await engineer.call('/api/v1/stores/grns', 'POST', grnBody([{ ...lines[0], rejectionReason: 'Cracked diffuser' }], { deliveryNote: 'DC-102', inspectionStatus: 'PENDING' })),
    );
    flaggedGrn = draft.grn.id;
    assert.equal(code(await engineer.call(`/api/v1/stores/grns/${flaggedGrn}/submit`, 'POST')), 'INSPECTION_PENDING');
    const update = {
      receiptDate: today, deliveryNote: 'DC-102', deliveryNoteDate: today, vehicleNo: null, inspectionStatus: 'PARTIAL', remarks: null,
      lines: [{ ...lines[0], rejectionReason: 'Cracked diffuser' }], submit: true,
    };
    const submitted = data(await engineer.call(`/api/v1/stores/grns/${flaggedGrn}`, 'PUT', update));
    assert.equal(submitted.grn.status, 'PENDING_APPROVAL');
    assert.equal(submitted.discrepancies.length, 3);
    assert.match(submitted.discrepancies.join(' '), /short by 2 NOS/);
    assert.match(submitted.discrepancies.join(' '), /3 NOS rejected \(Cracked diffuser\)/);
    assert.equal((await engineer.call(`/api/v1/stores/grns/${flaggedGrn}/decision`, 'POST', { decision: 'APPROVE' })).status, 403);
    store.grantPermission(tenantId, 'member', 'grn.approve');
    assert.equal(code(await engineer.call(`/api/v1/stores/grns/${flaggedGrn}/decision`, 'POST', { decision: 'APPROVE' })), 'SAME_PERSON');
    const receiptsBefore = (data(await call(`/api/v1/stores/purchase-orders/${poId}`)).lines as Json[]).find((row) => row.indentLineId === lightsIndentLine) as Json;
    assert.equal(receiptsBefore.pendingQty, '95.000');
    assert.equal(receiptsBefore.acceptedQty, '0.000');
    const approved = data(await call(`/api/v1/stores/grns/${flaggedGrn}/decision`, 'POST', { decision: 'APPROVE', remarks: 'Vendor to replace 3 units' }));
    assert.equal(approved.grn.status, 'APPROVED');
    assert.equal(approved.grn.returnStatus, 'PENDING');
    const returned = data(await engineer.call(`/api/v1/stores/grns/${flaggedGrn}/return`, 'POST', { returnStatus: 'RETURNED', remarks: 'Sent back with DC-102R' }));
    assert.equal(returned.grn.returnStatus, 'RETURNED');
  });

  await t.test('a PO cannot be cut below what was received, nor cancelled once material arrived', async () => {
    assert.equal(code(await call(`/api/v1/procurement/purchase-orders/${poId}/cancel`, 'POST', { reason: 'Change of plan' })), 'PO_HAS_RECEIPTS');
    const revised = data(await call(`/api/v1/procurement/purchase-orders/${poId}/revise`, 'POST', { reason: 'Reduce lights' }));
    assert.equal(revised.can.cancel, false);
    const edit = (quantity: string) =>
      call(`/api/v1/procurement/purchase-orders/${poId}`, 'PUT', {
        deliveryLocation: 'Site store', deliveryDate: addDays(today, 10), paymentTerms: '30 days', otherTerms: null, freight: '0', otherCharges: '0',
        lines: revised.lines.map((line: Json) => ({ id: line.id, quantity: line.description === 'LED panel' ? quantity : line.quantity, rate: line.rate, taxPercent: '18' })),
      });
    assert.equal(code(await edit('90')), 'QUANTITY_BELOW_RECEIVED');
    assert.equal(data(await edit('100')).po.total, '731600.00');
    assert.equal(code(await engineer.call('/api/v1/stores/grns', 'POST', grnBody([{ indentLineId: ceilingIndentLine, challanQty: '5', receivedQty: '5', acceptedQty: '5' }]))), 'PO_NOT_RELEASED');
    await call(`/api/v1/procurement/purchase-orders/${poId}/submit`, 'POST');
    await manager.call(`/api/v1/procurement/purchase-orders/${poId}/decision`, 'POST', { decision: 'APPROVE' });
    await call(`/api/v1/procurement/purchase-orders/${poId}/release`, 'POST');
  });

  let matchedInvoice = '';
  const grnLineOf = async (grnId: string) => data(await call(`/api/v1/stores/grns/${grnId}`)).lines[0].id as string;
  const invoiceBody = (lines: Json[], extra: Json = {}) => ({ poId, invoiceNo: 'SIS/INV/501', invoiceDate: today, freight: '0', otherCharges: '0', lines, ...extra });

  await t.test('invoices bill accepted quantity only, under the company allocation rules', async () => {
    assert.equal((await engineer.call('/api/v1/accounts/summary')).status, 403);
    assert.equal((await engineer.call('/api/v1/accounts/invoices', 'POST', invoiceBody([{ grnLineId: ceilingIndentLine, quantity: '1', rate: '1', taxPercent: '18' }]))).status, 403);
    const ceilingGrnLine = await grnLineOf(cleanGrn);
    const lightsGrnLine = await grnLineOf(flaggedGrn);
    const billable = data(await call(`/api/v1/accounts/billable?poId=${poId}`));
    assert.equal(billable.lines.length, 2);
    assert.equal(billable.lines.find((row: Json) => row.grnLineId === lightsGrnLine).unbilledQty, '95.000');
    const over = await call('/api/v1/accounts/invoices', 'POST', invoiceBody([{ grnLineId: lightsGrnLine, quantity: '98', rate: '2000', taxPercent: '18' }]));
    assert.equal(code(over), 'QUANTITY_EXCEEDS_ACCEPTED');
    await settings({ invoice_multiple_grns: 'false' });
    const both = await call(
      '/api/v1/accounts/invoices',
      'POST',
      invoiceBody([
        { grnLineId: ceilingGrnLine, quantity: '100', rate: '1400', taxPercent: '18' },
        { grnLineId: lightsGrnLine, quantity: '95', rate: '2000', taxPercent: '18' },
      ]),
    );
    assert.equal(code(both), 'ONE_GRN_PER_INVOICE');
    await settings({ invoice_multiple_grns: 'true' });

    const matched = data(await call('/api/v1/accounts/invoices', 'POST', invoiceBody([{ grnLineId: ceilingGrnLine, quantity: '100', rate: '1400', taxPercent: '18' }], { submit: true })));
    matchedInvoice = matched.invoice.id;
    assert.equal(matched.invoice.code, `SIPL-INV-${year}-0001`);
    assert.equal(matched.invoice.status, 'SUBMITTED');
    assert.equal(matched.invoice.matchStatus, 'MATCHED');
    assert.equal(matched.invoice.total, '165200.00');
    assert.equal(matched.invoice.dueDate, addDays(today, 30));
    assert.equal(matched.invoice.vendorGstin, '33AABCS1234F1Z5');
    const duplicate = await call('/api/v1/accounts/invoices', 'POST', invoiceBody([{ grnLineId: lightsGrnLine, quantity: '95', rate: '2000', taxPercent: '18' }]));
    assert.equal(code(duplicate), 'DUPLICATE_INVOICE');
    const again = await call('/api/v1/accounts/invoices', 'POST', invoiceBody([{ grnLineId: ceilingGrnLine, quantity: '1', rate: '1400', taxPercent: '18' }], { invoiceNo: 'SIS/INV/599' }));
    assert.equal(code(again), 'QUANTITY_EXCEEDS_ACCEPTED');
  });

  await t.test('a mismatch is held for an authorised reviewer and never verified silently', async () => {
    const lightsGrnLine = await grnLineOf(flaggedGrn);
    const held = data(
      await call('/api/v1/accounts/invoices', 'POST', invoiceBody([{ grnLineId: lightsGrnLine, quantity: '95', rate: '2050', taxPercent: '18' }], { invoiceNo: 'SIS/INV/502', submit: true })),
    );
    const heldInvoice = held.invoice.id as string;
    assert.equal(held.invoice.status, 'ON_HOLD');
    assert.equal(held.invoice.matchStatus, 'MISMATCH');
    assert.deepEqual(held.findings.map((row: Json) => row.kind).sort(), ['RATE', 'VALUE']);
    assert.equal(held.invoice.total, '229805.00');
    const path = `/api/v1/accounts/invoices/${heldInvoice}`;
    assert.equal(code(await call(`${path}/verify`, 'POST', { accountCode: '5100-MAT' })), 'INVOICE_NOT_SUBMITTED');
    assert.equal(code(await call(`${path}/release-hold`, 'POST')), 'EXCEPTION_OPEN');
    assert.equal(code(await call(`${path}/exception`, 'POST', { decision: 'APPROVE', remarks: 'ok' })), 'SAME_PERSON');
    assert.equal((await manager.call(`${path}/exception`, 'POST', { decision: 'APPROVE', remarks: 'ok' })).status, 403);
    store.grantPermission(tenantId, 'member', 'invoices.approve_exception');
    assert.equal((await manager.call(`${path}/exception`, 'POST', { decision: 'APPROVE' })).status, 422);
    const cleared = data(await manager.call(`${path}/exception`, 'POST', { decision: 'APPROVE', remarks: 'Rate revision agreed by email on site visit' }));
    assert.equal(cleared.invoice.status, 'SUBMITTED');
    assert.equal(cleared.invoice.exceptionBy.id, manager.id);
    const verified = data(await call(`${path}/verify`, 'POST', { accountCode: '5100-MAT' }));
    assert.equal(verified.invoice.status, 'VERIFIED');
    assert.equal(verified.invoice.accountCode, '5100-MAT');
  });

  await t.test('payments: part-payments, approval by someone else, release only after approval, no overpayment', async () => {
    const path = `/api/v1/accounts/invoices/${matchedInvoice}`;
    assert.equal(code(await call('/api/v1/accounts/payments', 'POST', { invoiceId: matchedInvoice, amount: '100000', plannedDate: today })), 'INVOICE_NOT_VERIFIED');
    await call(`${path}/verify`, 'POST', { accountCode: '5100-MAT' });
    const requested = data(await call('/api/v1/accounts/payments', 'POST', { invoiceId: matchedInvoice, amount: '100000', mode: 'NEFT', plannedDate: today, bankAccount: 'HDFC ****4321' }));
    const first = requested.payments[0];
    assert.equal(first.code, `SIPL-PAY-${year}-0001`);
    assert.equal(first.status, 'REQUESTED');
    assert.equal(requested.invoice.available, '65200.00');
    assert.equal(code(await call('/api/v1/accounts/payments', 'POST', { invoiceId: matchedInvoice, amount: '70000', plannedDate: today })), 'OVERPAYMENT');
    assert.equal(code(await call(`/api/v1/accounts/payments/${first.id}/paid`, 'POST', { paidDate: today, mode: 'NEFT', reference: 'UTR001' })), 'PAYMENT_NOT_APPROVED');
    assert.equal((await call(`/api/v1/accounts/payments/${first.id}/decision`, 'POST', { decision: 'APPROVE' })).body?.error?.code, 'SAME_PERSON');
    store.grantPermission(tenantId, 'member', 'payments.approve');
    assert.equal(data(await manager.call('/api/v1/accounts/summary')).paymentsAwaitingMyApproval, 1);
    await manager.call(`/api/v1/accounts/payments/${first.id}/decision`, 'POST', { decision: 'APPROVE', remarks: 'Within terms' });
    const paid = data(await call(`/api/v1/accounts/payments/${first.id}/paid`, 'POST', { paidDate: today, mode: 'RTGS', reference: 'UTR0001' }));
    assert.equal(paid.invoice.paid, '100000.00');
    assert.equal(paid.invoice.outstanding, '65200.00');
    assert.equal(paid.invoice.paymentStatus, 'PART_PAID');
    const rest = data(await call('/api/v1/accounts/payments', 'POST', { invoiceId: matchedInvoice, amount: '65200', plannedDate: today }));
    const second = rest.payments.find((row: Json) => row.status === 'REQUESTED');
    await manager.call(`/api/v1/accounts/payments/${second.id}/decision`, 'POST', { decision: 'APPROVE' });
    const settled = data(await call(`/api/v1/accounts/payments/${second.id}/paid`, 'POST', { paidDate: today, mode: 'NEFT', reference: 'UTR0002' }));
    assert.equal(settled.invoice.paymentStatus, 'PAID');
    assert.equal(settled.invoice.outstanding, '0.00');
    assert.equal(code(await call('/api/v1/accounts/payments', 'POST', { invoiceId: matchedInvoice, amount: '1', plannedDate: today })), 'OVERPAYMENT');
  });

  await t.test('accounts see outstanding, vendor balances and project committed / received / invoiced / paid', async () => {
    const summary = data(await call('/api/v1/accounts/summary'));
    assert.equal(summary.outstanding, '229805.00');
    assert.equal(summary.vendorBalances[0].outstanding, '229805.00');
    assert.equal(summary.matchExceptions, 0);
    const costs = data(await call('/api/v1/accounts/project-costs'));
    const row = costs.projects[0];
    assert.equal(row.committed, '731600.00');
    assert.equal(row.received, '389400.00');
    assert.equal(row.invoiced, '395005.00');
    assert.equal(row.paid, '165200.00');
    assert.equal(row.outstanding, '229805.00');
    const status = data(await call(`/api/v1/stores/material-status?projectId=${project.id}`));
    const ceilingRow = status.rows.find((item: Json) => item.description === 'Gypsum ceiling');
    assert.equal(ceilingRow.boqQty, '850.000');
    assert.equal(ceilingRow.orderedQty, '300.000');
    assert.equal(ceilingRow.acceptedQty, '100.000');
    assert.equal(ceilingRow.toReceiveQty, '200.000');
    assert.equal(ceilingRow.boqBalanceQty, '750.000');
  });

  await t.test('a GRN on an invoice cannot be cancelled; rejecting an invoice frees its quantity', async () => {
    assert.equal(code(await engineer.call(`/api/v1/stores/grns/${cleanGrn}/cancel`, 'POST', { reason: 'Wrong entry' })), 'GRN_INVOICED');
    const third = data(
      await engineer.call('/api/v1/stores/grns', 'POST', grnBody([{ indentLineId: ceilingIndentLine, challanQty: '50', receivedQty: '50', acceptedQty: '50' }], { deliveryNote: 'DC-103', submit: true })),
    );
    assert.equal(third.grn.status, 'APPROVED');
    const line = third.lines[0].id as string;
    const invoice = data(await call('/api/v1/accounts/invoices', 'POST', invoiceBody([{ grnLineId: line, quantity: '50', rate: '1400', taxPercent: '18' }], { invoiceNo: 'SIS/INV/503', submit: true })));
    const unbilled = async () => (data(await call(`/api/v1/accounts/billable?poId=${poId}`)).lines as Json[]).find((row) => row.grnLineId === line)?.unbilledQty;
    assert.equal(await unbilled(), '0.000');
    assert.equal(code(await call(`/api/v1/accounts/invoices/${invoice.invoice.id}/reject`, 'POST', {})), 'VALIDATION_ERROR');
    const rejected = data(await call(`/api/v1/accounts/invoices/${invoice.invoice.id}/reject`, 'POST', { reason: 'Vendor to reissue with correct PO number' }));
    assert.equal(rejected.invoice.status, 'REJECTED');
    assert.equal(await unbilled(), '50.000');
  });

  await t.test('one PO with several GRNs: pending GRNs, part invoicing, what is left and the next step', async () => {
    const tracked = async (who = call) => (data(await who('/api/v1/stores/po-tracker')).orders as Json[]).find((row) => row.po.id === poId) as Json;
    const pending = async () => data(await call('/api/v1/accounts/pending-invoices'));
    const kinds = (order: Json) => order.next.map((step: Json) => step.kind) as string[];

    // GRNs 1 and 2 are invoiced; GRN 3 (50 SQM) is free again after its invoice was rejected.
    const before = await pending();
    assert.equal(before.grnCount, 1);
    assert.equal(before.total, '82600.00');
    assert.equal(before.groups[0].grns[0].billing, 'NOT_INVOICED');
    const third = before.groups[0].grns[0];

    const fourth = data(
      await engineer.call(
        '/api/v1/stores/grns', 'POST',
        grnBody([{ indentLineId: ceilingIndentLine, challanQty: '40', receivedQty: '40', acceptedQty: '40' }, { indentLineId: lightsIndentLine, challanQty: '5', receivedQty: '5', acceptedQty: '5' }], { deliveryNote: 'DC-104', submit: true }),
      ),
    );
    assert.equal(fourth.billing.status, 'NOT_INVOICED');
    assert.equal((await pending()).groups[0].grns.length, 2);
    let order = await tracked();
    // 190 SQM and 100 NOS accepted; 110 SQM still to arrive.
    assert.equal(order.totals.ordered, '731600.00');
    assert.equal(order.totals.received, '549880.00');
    assert.equal(order.totals.toReceive, '181720.00');
    assert.equal(order.totals.toInvoice, '160480.00');
    assert.equal(order.totals.invoiced, '389400.00');
    assert.equal(kinds(order).filter((kind) => kind === 'INVOICE_CREATE').length, 2);
    assert.ok(kinds(order).includes('RECEIVE'));
    assert.ok(kinds(order).includes('PAYMENT_REQUEST'));

    // One invoice covers all of GRN 3 and part of GRN 4.
    const ceilingLine = fourth.lines.find((row: Json) => row.description === 'Gypsum ceiling').id as string;
    const lightsLine = fourth.lines.find((row: Json) => row.description === 'LED panel').id as string;
    const shared = data(
      await call('/api/v1/accounts/invoices', 'POST', invoiceBody(
        [{ grnLineId: third.left[0].grnLineId, quantity: '50', rate: '1400', taxPercent: '18' }, { grnLineId: ceilingLine, quantity: '10', rate: '1400', taxPercent: '18' }],
        { invoiceNo: 'SIS/INV/504', submit: true },
      )),
    );
    order = await tracked();
    const view = order.invoices.find((row: Json) => row.id === shared.invoice.id);
    assert.deepEqual(view.grns.map((row: Json) => row.id).sort(), [third.id, fourth.grn.id].sort());
    const billing = (id: string) => order.grns.find((row: Json) => row.id === id);
    assert.equal(billing(third.id).billing, 'INVOICED');
    assert.equal(billing(fourth.grn.id).billing, 'PART_INVOICED');
    assert.deepEqual(billing(fourth.grn.id).left.map((row: Json) => row.quantity), ['30.000', '5.000']);
    assert.equal(order.totals.toInvoice, '61360.00');
    assert.ok(kinds(order).includes('INVOICE_VERIFY'));

    // The rest of GRN 4 goes on a second invoice, unless the company allows only one invoice per GRN.
    await settings({ grn_multiple_invoices: 'false' });
    assert.equal((await pending()).grnCount, 0);
    assert.equal(kinds(await tracked()).includes('INVOICE_CREATE'), false);
    await settings({ grn_multiple_invoices: 'true' });
    assert.equal((await pending()).groups[0].grns[0].billing, 'PART_INVOICED');
    await call('/api/v1/accounts/invoices', 'POST', invoiceBody(
      [{ grnLineId: ceilingLine, quantity: '30', rate: '1400', taxPercent: '18' }, { grnLineId: lightsLine, quantity: '5', rate: '2000', taxPercent: '18' }],
      { invoiceNo: 'SIS/INV/505', submit: true },
    ));
    assert.equal((await pending()).grnCount, 0);
    const detail = data(await call(`/api/v1/stores/grns/${fourth.grn.id}`));
    assert.equal(detail.billing.status, 'INVOICED');
    assert.equal(detail.billing.invoices.length, 2);
    assert.equal(detail.can.invoice, false);
    const receipts = data(await call(`/api/v1/stores/purchase-orders/${poId}`));
    const ceilingRow = receipts.lines.find((row: Json) => row.indentLineId === ceilingIndentLine);
    assert.equal(ceilingRow.balanceQty, '110.000');
    assert.equal(ceilingRow.toInvoiceQty, '0.000');
    assert.equal(receipts.grns.length, order.grns.length);
  });

  await t.test('site users follow deliveries without payment figures; steps are marked for those who can do them', async () => {
    // A person who can only record deliveries.
    store.revokePermission(tenantId, 'member', 'payments.approve');
    store.revokePermission(tenantId, 'member', 'invoices.approve_exception');
    const order = (data(await engineer.call('/api/v1/stores/po-tracker')).orders as Json[])[0] as Json;
    assert.equal(order.totals.paid, null);
    assert.equal(order.totals.toPay, null);
    assert.equal(order.invoices[0].outstanding, null);
    assert.equal(order.next.some((step: Json) => step.kind.startsWith('PAYMENT')), false);
    assert.equal(order.next.find((step: Json) => step.kind === 'RECEIVE').mine, true);
    assert.equal(order.next.find((step: Json) => step.kind === 'INVOICE_VERIFY').mine, false);
    assert.equal((await engineer.call('/api/v1/accounts/pending-invoices')).status, 403);
  });
});
