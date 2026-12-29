import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { PaymentRecord } from '../../../shared/types/receipts.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { compareMoney, normalizeMoney, subtractMoney, sumMoney } from '../../../shared/utils/decimal.js';
import { addDays, loadPeople, localToday, maybePerson, personOf } from '../../../shared/utils/people.js';
import { documentCode } from '../../opportunities/services/bd-shared.js';
import type { PaymentDecisionInput, PaymentInput, PaymentListInput, PaymentPaidInput } from '../validators/receipts.schema.js';
import { grnLineValue } from './grn.service.js';
import { activePaymentTotal, getInvoice, paymentPosition, requireInvoice } from './invoice.service.js';
import { auditWrite, ensure, ensureAccountsReader, isAccounts, loadAll, projectBriefs, vendorBriefs, type ReceiptsActor } from './receipts-shared.js';

const inr = (value: string) => `₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

async function requirePayment(store: DataStore, tenantId: string, id: string) {
  const payment = await store.payments.findById(tenantId, id);
  if (!payment) {
    throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment was not found.');
  }
  return payment;
}

function audit(transaction: DataStore, tenantId: string, actor: ReceiptsActor, payment: PaymentRecord, action: string, meta: RequestMeta, extra: Record<string, string> = {}) {
  return auditWrite(transaction, {
    tenantId,
    actorUserId: actor.userId,
    action,
    entityType: 'payment',
    entityId: payment.id,
    code: payment.code,
    meta,
    extra: { amount: payment.amount, invoiceId: payment.invoiceId, ...extra },
  });
}

/** Payment requests, approvals and paid entries must never take an invoice above its total. */
async function assertNoOverpayment(store: DataStore, tenantId: string, invoiceId: string, total: string, amount: string, excludePaymentId: string | null) {
  const payments = (await store.payments.listForInvoices(tenantId, [invoiceId])).filter((payment) => payment.id !== excludePaymentId);
  const committed = activePaymentTotal(payments);
  if (compareMoney(sumMoney([committed, amount]), total) > 0) {
    const left = subtractMoney(total, committed);
    throw new AppError(
      409,
      'OVERPAYMENT',
      `Only ${inr(Number(left) > 0 ? left : '0')} of this invoice is left to pay (invoice ${inr(total)}, already requested or paid ${inr(committed)}).`,
    );
  }
}

// ---------- commands ----------

export async function requestPayment(store: DataStore, tenantId: string, actor: ReceiptsActor, input: PaymentInput, meta: RequestMeta) {
  ensure(actor.paymentsManage, 'Only accounts can request a payment.');
  const invoice = await requireInvoice(store, tenantId, input.invoiceId);
  if (invoice.status !== 'VERIFIED') {
    throw new AppError(409, 'INVOICE_NOT_VERIFIED', 'Payment can be requested only against a verified invoice.');
  }
  const amount = normalizeMoney(input.amount);
  await assertNoOverpayment(store, tenantId, invoice.id, invoice.total, amount, null);
  const year = Number(localToday().slice(0, 4));
  await store.transaction(async (transaction) => {
    const sequence = await transaction.sequences.next(tenantId, 'PAY', year);
    const payment = await transaction.payments.insert({
      tenantId,
      invoiceId: invoice.id,
      projectId: invoice.projectId,
      vendorId: invoice.vendorId,
      code: await documentCode(transaction, tenantId, 'PAY', year, sequence),
      amount,
      mode: input.mode,
      plannedDate: input.plannedDate,
      bankAccount: input.bankAccount,
      remarks: input.remarks,
      status: 'REQUESTED',
      reference: null,
      paidDate: null,
      decisionRemarks: null,
      decidedById: null,
      decidedAt: null,
      paidById: null,
      paidAt: null,
      createdById: actor.userId,
    });
    await audit(transaction, tenantId, actor, payment, 'payment.requested', meta);
  });
  return getInvoice(store, tenantId, actor, invoice.id);
}

export async function decidePayment(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, input: PaymentDecisionInput, meta: RequestMeta) {
  ensure(actor.paymentsApprove, 'Only a payment approver can approve or reject a payment.');
  const payment = await requirePayment(store, tenantId, id);
  if (payment.status !== 'REQUESTED') {
    throw new AppError(409, 'PAYMENT_NOT_REQUESTED', 'This payment is not waiting for approval.');
  }
  if (payment.createdById === actor.userId) {
    throw new AppError(403, 'SAME_PERSON', 'The person who requested a payment cannot approve it.');
  }
  const approve = input.decision === 'APPROVE';
  if (approve) {
    const invoice = await requireInvoice(store, tenantId, payment.invoiceId);
    await assertNoOverpayment(store, tenantId, invoice.id, invoice.total, payment.amount, payment.id);
  }
  await store.transaction(async (transaction) => {
    const updated = await transaction.payments.update(tenantId, id, {
      status: approve ? 'APPROVED' : 'REJECTED',
      decidedById: actor.userId,
      decidedAt: new Date(),
      decisionRemarks: input.remarks,
    });
    await audit(transaction, tenantId, actor, updated ?? payment, approve ? 'payment.approved' : 'payment.rejected', meta, { remarks: input.remarks ?? '' });
  });
  return getInvoice(store, tenantId, actor, payment.invoiceId);
}

export async function markPaymentPaid(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, input: PaymentPaidInput, meta: RequestMeta) {
  ensure(actor.paymentsManage, 'Only accounts can record a payment as paid.');
  const payment = await requirePayment(store, tenantId, id);
  if (payment.status !== 'APPROVED') {
    throw new AppError(409, 'PAYMENT_NOT_APPROVED', 'A payment can be released only after it is approved.');
  }
  if (input.paidDate > localToday()) {
    throw new AppError(422, 'PAID_DATE_FUTURE', 'The payment date cannot be in the future.');
  }
  const invoice = await requireInvoice(store, tenantId, payment.invoiceId);
  await assertNoOverpayment(store, tenantId, invoice.id, invoice.total, payment.amount, payment.id);
  await store.transaction(async (transaction) => {
    const updated = await transaction.payments.update(tenantId, id, {
      status: 'PAID',
      paidDate: input.paidDate,
      mode: input.mode,
      reference: input.reference,
      bankAccount: input.bankAccount ?? payment.bankAccount,
      paidById: actor.userId,
      paidAt: new Date(),
    });
    await audit(transaction, tenantId, actor, updated ?? payment, 'payment.paid', meta, { reference: input.reference, mode: input.mode });
  });
  return getInvoice(store, tenantId, actor, payment.invoiceId);
}

export async function cancelPayment(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, reason: string, meta: RequestMeta) {
  ensure(actor.paymentsManage, 'Only accounts can cancel a payment.');
  const payment = await requirePayment(store, tenantId, id);
  if (payment.status !== 'REQUESTED' && payment.status !== 'APPROVED') {
    throw new AppError(409, 'PAYMENT_CLOSED', 'Only a requested or approved payment can be cancelled.');
  }
  await store.transaction(async (transaction) => {
    const updated = await transaction.payments.update(tenantId, id, { status: 'CANCELLED', decisionRemarks: reason });
    await audit(transaction, tenantId, actor, updated ?? payment, 'payment.cancelled', meta, { reason });
  });
  return getInvoice(store, tenantId, actor, payment.invoiceId);
}

// ---------- reads ----------

export async function listPayments(store: DataStore, tenantId: string, actor: ReceiptsActor, query: PaymentListInput) {
  ensureAccountsReader(actor);
  const result = await store.payments.list(tenantId, query);
  const [invoices, vendors, projects] = await Promise.all([
    store.invoices.findManyByIds(tenantId, [...new Set(result.items.map((item) => item.invoiceId))]),
    vendorBriefs(store, tenantId, result.items.map((item) => item.vendorId)),
    projectBriefs(store, tenantId, result.items.map((item) => item.projectId)),
  ]);
  const invoiceMap = new Map(invoices.map((invoice) => [invoice.id, invoice]));
  const people = await loadPeople(store, result.items.flatMap((item) => [item.createdById, item.decidedById]));
  return {
    payments: result.items.map((item) => {
      const invoice = invoiceMap.get(item.invoiceId);
      return {
        id: item.id,
        code: item.code,
        amount: item.amount,
        status: item.status,
        mode: item.mode,
        plannedDate: item.plannedDate,
        paidDate: item.paidDate,
        reference: item.reference,
        invoice: invoice ? { id: invoice.id, code: invoice.code, invoiceNo: invoice.invoiceNo, total: invoice.total } : null,
        vendor: vendors.get(item.vendorId) ?? null,
        project: projects.get(item.projectId) ?? null,
        requestedBy: personOf(people, item.createdById),
        decidedBy: maybePerson(people, item.decidedById),
        can: {
          decide: item.status === 'REQUESTED' && actor.paymentsApprove && item.createdById !== actor.userId,
          pay: item.status === 'APPROVED' && actor.paymentsManage,
        },
        createdAt: item.createdAt.toISOString(),
      };
    }),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

/** Accounts dashboard: work queues, outstanding and overdue, vendor balances. */
export async function accountsSummary(store: DataStore, tenantId: string, actor: ReceiptsActor) {
  ensureAccountsReader(actor);
  const [invoiceCounts, paymentCounts, verified, held, requested] = await Promise.all([
    store.invoices.statusCounts(tenantId),
    store.payments.statusCounts(tenantId),
    loadAll((page, pageSize) => store.invoices.list(tenantId, { q: null, status: 'VERIFIED', matchStatus: null, projectId: null, poId: null, vendorId: null, page, pageSize })),
    loadAll((page, pageSize) => store.invoices.list(tenantId, { q: null, status: 'ON_HOLD', matchStatus: null, projectId: null, poId: null, vendorId: null, page, pageSize })),
    loadAll((page, pageSize) => store.payments.list(tenantId, { q: null, status: 'REQUESTED', projectId: null, vendorId: null, invoiceId: null, page, pageSize })),
  ]);
  const payments = await store.payments.listForInvoices(tenantId, verified.map((invoice) => invoice.id));
  const today = localToday();
  const soon = addDays(today, 7);
  let outstanding = '0.00';
  let overdue = '0.00';
  let dueThisWeek = '0.00';
  const byVendor = new Map<string, { invoices: number; outstanding: string; overdue: string }>();
  for (const invoice of verified) {
    const position = paymentPosition(
      invoice,
      payments.filter((payment) => payment.invoiceId === invoice.id),
    );
    if (Number(position.outstanding) <= 0) {
      continue;
    }
    outstanding = sumMoney([outstanding, position.outstanding]);
    const row = byVendor.get(invoice.vendorId) ?? { invoices: 0, outstanding: '0.00', overdue: '0.00' };
    row.invoices += 1;
    row.outstanding = sumMoney([row.outstanding, position.outstanding]);
    if (invoice.dueDate < today) {
      overdue = sumMoney([overdue, position.outstanding]);
      row.overdue = sumMoney([row.overdue, position.outstanding]);
    } else if (invoice.dueDate <= soon) {
      dueThisWeek = sumMoney([dueThisWeek, position.outstanding]);
    }
    byVendor.set(invoice.vendorId, row);
  }
  const vendors = await vendorBriefs(store, tenantId, [...byVendor.keys()]);
  return {
    invoices: invoiceCounts,
    payments: paymentCounts,
    matchExceptions: held.filter((invoice) => invoice.matchStatus === 'MISMATCH' && invoice.exceptionAt === null).length,
    toVerify: invoiceCounts.SUBMITTED ?? 0,
    paymentsAwaitingMyApproval: actor.paymentsApprove ? requested.filter((payment) => payment.createdById !== actor.userId).length : 0,
    paymentsToRelease: paymentCounts.APPROVED ?? 0,
    outstanding,
    overdue,
    dueThisWeek,
    vendorBalances: [...byVendor.entries()]
      .map(([vendorId, row]) => ({ vendor: vendors.get(vendorId) ?? { id: vendorId, code: '', name: 'Unknown vendor', gstin: null }, ...row }))
      .sort((a, b) => Number(b.outstanding) - Number(a.outstanding)),
    can: { registerInvoice: actor.invoicesManage },
  };
}

/** Per project: committed (approved POs), received value, invoiced, paid and outstanding liability. */
export async function projectCosts(store: DataStore, tenantId: string, actor: ReceiptsActor) {
  ensure(isAccounts(actor) || actor.readAll || actor.procurement, 'You do not have access to project costs.');
  const [pos, invoices, grns] = await Promise.all([
    loadAll((page, pageSize) => store.purchaseOrders.list(tenantId, { q: null, status: null, projectId: null, vendorId: null, rfqId: null, page, pageSize })),
    loadAll((page, pageSize) => store.invoices.list(tenantId, { q: null, status: null, matchStatus: null, projectId: null, poId: null, vendorId: null, page, pageSize })),
    loadAll((page, pageSize) => store.grns.list(tenantId, { q: null, status: 'APPROVED', projectId: null, projectIds: null, poId: null, page, pageSize })),
  ]);
  const [grnLines, payments] = await Promise.all([
    store.grns.listLines(tenantId, grns.map((grn) => grn.id)),
    store.payments.listForInvoices(tenantId, invoices.map((invoice) => invoice.id)),
  ]);
  type Row = { committed: string; received: string; invoiced: string; verified: string; paid: string };
  const rows = new Map<string, Row>();
  const row = (projectId: string) => {
    const current = rows.get(projectId) ?? { committed: '0.00', received: '0.00', invoiced: '0.00', verified: '0.00', paid: '0.00' };
    rows.set(projectId, current);
    return current;
  };
  for (const po of pos) {
    // Approved or released POs, and earlier approved POs now under revision, are commitments.
    if (po.status === 'APPROVED' || po.status === 'RELEASED' || (po.revision > 0 && po.status !== 'CANCELLED')) {
      row(po.projectId).committed = sumMoney([row(po.projectId).committed, po.total]);
    }
  }
  const grnProject = new Map(grns.map((grn) => [grn.id, grn.projectId]));
  for (const line of grnLines) {
    const projectId = grnProject.get(line.grnId);
    if (projectId) {
      row(projectId).received = sumMoney([row(projectId).received, grnLineValue(line)]);
    }
  }
  const invoiceProject = new Map<string, string>();
  for (const invoice of invoices) {
    invoiceProject.set(invoice.id, invoice.projectId);
    if (invoice.status === 'SUBMITTED' || invoice.status === 'ON_HOLD' || invoice.status === 'VERIFIED') {
      row(invoice.projectId).invoiced = sumMoney([row(invoice.projectId).invoiced, invoice.total]);
    }
    if (invoice.status === 'VERIFIED') {
      row(invoice.projectId).verified = sumMoney([row(invoice.projectId).verified, invoice.total]);
    }
  }
  for (const payment of payments.filter((item) => item.status === 'PAID')) {
    const projectId = invoiceProject.get(payment.invoiceId);
    if (projectId) {
      row(projectId).paid = sumMoney([row(projectId).paid, payment.amount]);
    }
  }
  const projects = await projectBriefs(store, tenantId, [...rows.keys()]);
  const list = [...rows.entries()].map(([projectId, value]) => ({
    project: projects.get(projectId) ?? { id: projectId, code: '', name: 'Unknown project' },
    ...value,
    outstanding: subtractMoney(value.invoiced, value.paid),
    toInvoice: Number(subtractMoney(value.committed, value.invoiced)) > 0 ? subtractMoney(value.committed, value.invoiced) : '0.00',
  }));
  const sum = (key: keyof Row | 'outstanding' | 'toInvoice') => sumMoney(list.map((item) => item[key]));
  return {
    projects: list.sort((a, b) => a.project.code.localeCompare(b.project.code)),
    totals: {
      committed: sum('committed'),
      received: sum('received'),
      invoiced: sum('invoiced'),
      verified: sum('verified'),
      paid: sum('paid'),
      outstanding: sum('outstanding'),
      toInvoice: sum('toInvoice'),
    },
  };
}
