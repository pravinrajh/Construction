import { AppError } from '../../../shared/errors/app-error.js';
import { listCharges } from '../../procurement/services/po-charges.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { PurchaseOrderRecord } from '../../../shared/types/procurement.js';
import type { InvoiceLineDraft, InvoiceLineRecord, InvoiceRecord, PaymentRecord } from '../../../shared/types/receipts.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import {
  compareMoney,
  compareQuantity,
  lineAmount,
  normalizeMoney,
  normalizeQuantity,
  percentOf,
  subtractMoney,
  subtractQuantity,
  sumMoney,
  sumQuantity,
} from '../../../shared/utils/decimal.js';
import { addDays, loadPeople, localToday, maybePerson, personOf } from '../../../shared/utils/people.js';
import { documentCode } from '../../opportunities/services/bd-shared.js';
import { priceLine } from '../../procurement/services/procurement-shared.js';
import type { InvoiceExceptionInput, InvoiceInput, InvoiceListInput, InvoiceUpdateInput, InvoiceVerifyInput } from '../validators/receipts.schema.js';
import {
  auditWrite,
  ensure,
  ensureAccountsReader,
  loadReceiptRules,
  poBrief,
  poLineByIndentLine,
  projectBriefs,
  vendorBriefs,
  type ReceiptRules,
  type ReceiptsActor,
} from './receipts-shared.js';

const fmt = (value: string) => String(Number(value));
const inr = (value: string) => `₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export type MatchFinding = { kind: 'RATE' | 'TAX' | 'CHARGES' | 'VALUE' | 'GSTIN'; message: string };

async function requireInvoice(store: DataStore, tenantId: string, id: string) {
  const invoice = await store.invoices.findById(tenantId, id);
  if (!invoice) {
    throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice was not found.');
  }
  return invoice;
}

async function requirePo(store: DataStore, tenantId: string, id: string) {
  const po = await store.purchaseOrders.findById(tenantId, id);
  if (!po) {
    throw new AppError(404, 'PO_NOT_FOUND', 'Purchase order was not found.');
  }
  return po;
}

const ACTIVE_PAYMENT = new Set(['REQUESTED', 'APPROVED', 'PAID']);

/** Paid, in process and outstanding amounts of an invoice. */
export function paymentPosition(invoice: Pick<InvoiceRecord, 'total' | 'status' | 'dueDate'>, payments: readonly PaymentRecord[]) {
  const paid = sumMoney(payments.filter((payment) => payment.status === 'PAID').map((payment) => payment.amount));
  const inProcess = sumMoney(payments.filter((payment) => payment.status === 'REQUESTED' || payment.status === 'APPROVED').map((payment) => payment.amount));
  const outstanding = subtractMoney(invoice.total, paid);
  const available = subtractMoney(outstanding, inProcess);
  const settled = Number(outstanding) <= 0;
  return {
    paid,
    inProcess,
    outstanding,
    available: Number(available) > 0 ? available : '0.00',
    paymentStatus: settled ? 'PAID' : Number(paid) > 0 ? 'PART_PAID' : 'UNPAID',
    overdue: invoice.status === 'VERIFIED' && !settled && invoice.dueDate < localToday(),
  } as const;
}

export function activePaymentTotal(payments: readonly PaymentRecord[]): string {
  return sumMoney(payments.filter((payment) => ACTIVE_PAYMENT.has(payment.status)).map((payment) => payment.amount));
}

// ---------- billable quantities ----------

/** Approved GRN lines of a PO with quantity accepted, already billed on other live invoices, and left to bill. */
async function billableLines(store: DataStore, tenantId: string, po: PurchaseOrderRecord, excludeInvoiceId: string | null) {
  const grns = (await store.grns.listForPos(tenantId, [po.id])).filter((grn) => grn.status === 'APPROVED');
  const [lines, billed, poLines] = await Promise.all([
    store.grns.listLines(tenantId, grns.map((grn) => grn.id)),
    store.invoices.billedLines(tenantId, grns.map((grn) => grn.id)),
    store.purchaseOrders.listLines(tenantId, [po.id]),
  ]);
  const billedByLine = new Map<string, string>();
  const invoicesByGrn = new Map<string, Set<string>>();
  for (const row of billed) {
    if (row.invoiceId === excludeInvoiceId) {
      continue;
    }
    billedByLine.set(row.grnLineId, sumQuantity([billedByLine.get(row.grnLineId) ?? '0', row.quantity]));
    invoicesByGrn.set(row.grnId, (invoicesByGrn.get(row.grnId) ?? new Set()).add(row.invoiceId));
  }
  const currentPo = poLineByIndentLine(poLines);
  const grnById = new Map(grns.map((grn) => [grn.id, grn]));
  return {
    grns,
    invoicesByGrn,
    lines: lines
      .filter((line) => Number(line.acceptedQty) > 0)
      .map((line) => {
        const already = billedByLine.get(line.id) ?? '0.000';
        const left = subtractQuantity(line.acceptedQty, already);
        const poLine = currentPo.get(line.indentLineId);
        return {
          ...line,
          grnCode: grnById.get(line.grnId)?.code ?? '',
          billedQty: already,
          unbilledQty: Number(left) > 0 ? left : '0.000',
          poRate: poLine?.rate ?? line.rate,
          poTaxPercent: poLine?.taxPercent ?? line.taxPercent,
        };
      }),
  };
}

export async function billable(store: DataStore, tenantId: string, actor: ReceiptsActor, poId: string) {
  ensureAccountsReader(actor);
  const po = await requirePo(store, tenantId, poId);
  const [result, rules, vendors, projects, invoices] = await Promise.all([
    billableLines(store, tenantId, po, null),
    loadReceiptRules(store, tenantId),
    vendorBriefs(store, tenantId, [po.vendorId]),
    projectBriefs(store, tenantId, [po.projectId]),
    store.invoices.listForPos(tenantId, [po.id]),
  ]);
  const live = invoices.filter((invoice) => invoice.status !== 'REJECTED' && invoice.status !== 'CANCELLED');
  return {
    po: { ...poBrief(po), freight: po.freight, otherCharges: po.otherCharges, total: po.total },
    vendor: vendors.get(po.vendorId) ?? null,
    project: projects.get(po.projectId) ?? null,
    poCharges: (await listCharges(store, tenantId, po.id)).map(({ type, description, amount }) => ({ type, description, amount })),
    chargesBilled: sumMoney(live.flatMap((invoice) => [invoice.freight, invoice.otherCharges])),
    rules: { invoiceMultipleGrns: rules.invoiceMultipleGrns, grnMultipleInvoices: rules.grnMultipleInvoices, rateTolerance: rules.rateTolerance, creditDays: rules.creditDays },
    lines: result.lines.map((line) => ({
      grnLineId: line.id,
      grnId: line.grnId,
      grnCode: line.grnCode,
      description: line.description,
      uom: line.uom,
      acceptedQty: line.acceptedQty,
      billedQty: line.billedQty,
      unbilledQty: line.unbilledQty,
      poRate: line.poRate,
      poTaxPercent: line.poTaxPercent,
      grnOnOtherInvoice: (result.invoicesByGrn.get(line.grnId)?.size ?? 0) > 0,
    })),
  };
}

/** Builds invoice lines and enforces the hard limits: accepted quantity and the allocation rules. */
async function buildLines(store: DataStore, tenantId: string, po: PurchaseOrderRecord, input: InvoiceUpdateInput['lines'], excludeInvoiceId: string | null, rules: ReceiptRules) {
  const { lines: available, invoicesByGrn } = await billableLines(store, tenantId, po, excludeInvoiceId);
  const byId = new Map(available.map((line) => [line.id, line]));
  const seen = new Set<string>();
  const drafts: InvoiceLineDraft[] = input.map((entry, index) => {
    const line = byId.get(entry.grnLineId);
    if (!line) {
      throw new AppError(422, 'INVOICE_LINE_INVALID', 'A line is not on an approved GRN of this purchase order.');
    }
    if (seen.has(line.id)) {
      throw new AppError(422, 'INVOICE_LINE_DUPLICATE', `${line.description} (${line.grnCode}) appears twice.`);
    }
    seen.add(line.id);
    const quantity = normalizeQuantity(entry.quantity);
    if (compareQuantity(quantity, line.unbilledQty) > 0) {
      throw new AppError(
        409,
        'QUANTITY_EXCEEDS_ACCEPTED',
        `${line.description} (${line.grnCode}): only ${fmt(line.unbilledQty)} ${line.uom} of the accepted quantity is left to bill (accepted ${fmt(line.acceptedQty)}, billed ${fmt(line.billedQty)}).`,
      );
    }
    return {
      sortOrder: index + 1,
      grnId: line.grnId,
      grnLineId: line.id,
      indentLineId: line.indentLineId,
      description: line.description,
      uom: line.uom,
      quantity,
      ...priceLine(quantity, entry.rate, entry.taxPercent),
      poRate: line.poRate,
      poTaxPercent: line.poTaxPercent,
    };
  });
  const grnIds = new Set(drafts.map((line) => line.grnId));
  if (!rules.invoiceMultipleGrns && grnIds.size > 1) {
    throw new AppError(422, 'ONE_GRN_PER_INVOICE', 'Company rule: an invoice can cover only one GRN.');
  }
  if (!rules.grnMultipleInvoices) {
    const taken = [...grnIds].filter((grnId) => (invoicesByGrn.get(grnId)?.size ?? 0) > 0);
    if (taken.length > 0) {
      const code = available.find((line) => line.grnId === taken[0])?.grnCode ?? 'A GRN';
      throw new AppError(422, 'GRN_ALREADY_INVOICED', `Company rule: a GRN can be billed on one invoice only, and ${code} is already on another invoice.`);
    }
  }
  return drafts;
}

function totals(lines: readonly InvoiceLineDraft[], freight: string, otherCharges: string) {
  const subtotal = sumMoney(lines.map((line) => line.amount));
  const taxAmount = sumMoney(lines.map((line) => line.taxAmount));
  return { subtotal, taxAmount, total: sumMoney([subtotal, taxAmount, freight, otherCharges]) };
}

/** PO vs GRN vs invoice. Quantity is capped when lines are built; these are the differences that need review. */
async function matchInvoice(store: DataStore, tenantId: string, invoice: InvoiceRecord, lines: readonly InvoiceLineRecord[], po: PurchaseOrderRecord, rules: ReceiptRules) {
  const findings: MatchFinding[] = [];
  for (const line of lines) {
    const allowed = sumMoney([line.poRate, percentOf(line.poRate, String(rules.rateTolerance))]);
    if (compareMoney(line.rate, allowed) > 0) {
      findings.push({ kind: 'RATE', message: `${line.description}: rate ${inr(line.rate)} is above the PO rate ${inr(line.poRate)}${rules.rateTolerance > 0 ? ` (+${rules.rateTolerance}% allowed)` : ''}.` });
    }
    if (compareMoney(line.taxPercent, line.poTaxPercent) !== 0) {
      findings.push({ kind: 'TAX', message: `${line.description}: GST ${Number(line.taxPercent)}% differs from the PO's ${Number(line.poTaxPercent)}%.` });
    }
  }
  const others = (await store.invoices.listForPos(tenantId, [po.id])).filter(
    (item) => item.id !== invoice.id && item.status !== 'REJECTED' && item.status !== 'CANCELLED' && item.status !== 'DRAFT',
  );
  const chargesBilled = sumMoney([...others.flatMap((item) => [item.freight, item.otherCharges]), invoice.freight, invoice.otherCharges]);
  const chargesAllowed = sumMoney([po.freight, po.otherCharges]);
  if (compareMoney(chargesBilled, chargesAllowed) > 0) {
    findings.push({ kind: 'CHARGES', message: `Freight and other charges billed so far ${inr(chargesBilled)} exceed the PO's ${inr(chargesAllowed)}.` });
  }
  const expected = sumMoney(
    lines.map((line) => {
      const amount = lineAmount(line.quantity, line.poRate);
      return sumMoney([amount, percentOf(amount, line.poTaxPercent)]);
    }),
  );
  const billedGoods = sumMoney([invoice.subtotal, invoice.taxAmount]);
  if (compareMoney(billedGoods, expected) > 0) {
    findings.push({ kind: 'VALUE', message: `Goods value with GST ${inr(billedGoods)} is above the PO value of the accepted quantity ${inr(expected)}.` });
  }
  const vendor = await store.vendors.findById(tenantId, invoice.vendorId);
  if (invoice.vendorGstin && vendor?.gstin && invoice.vendorGstin.toUpperCase() !== vendor.gstin.toUpperCase()) {
    findings.push({ kind: 'GSTIN', message: `GSTIN on the invoice ${invoice.vendorGstin} does not match the vendor master ${vendor.gstin}.` });
  }
  return findings;
}

function parseFindings(notes: string | null): MatchFinding[] {
  if (!notes) {
    return [];
  }
  try {
    return JSON.parse(notes) as MatchFinding[];
  } catch {
    return [];
  }
}

// ---------- presentation ----------

function exceptionCleared(invoice: InvoiceRecord) {
  return invoice.matchStatus === 'MATCHED' || invoice.exceptionAt !== null;
}

async function present(store: DataStore, tenantId: string, actor: ReceiptsActor, invoice: InvoiceRecord) {
  const [lines, po, payments, vendors, projects, rules] = await Promise.all([
    store.invoices.listLines(tenantId, [invoice.id]),
    store.purchaseOrders.findById(tenantId, invoice.poId),
    store.payments.listForInvoices(tenantId, [invoice.id]),
    vendorBriefs(store, tenantId, [invoice.vendorId]),
    projectBriefs(store, tenantId, [invoice.projectId]),
    loadReceiptRules(store, tenantId),
  ]);
  const grns = new Map((await store.grns.findManyByIds(tenantId, [...new Set(lines.map((line) => line.grnId))])).map((grn) => [grn.id, grn]));
  const people = await loadPeople(store, [
    invoice.createdById,
    invoice.exceptionById,
    invoice.verifiedById,
    ...payments.flatMap((payment) => [payment.createdById, payment.decidedById, payment.paidById]),
  ]);
  const draft = invoice.status === 'DRAFT';
  const findings = draft && po ? await matchInvoice(store, tenantId, invoice, lines, po, rules) : parseFindings(invoice.matchNotes);
  const position = paymentPosition(invoice, payments);
  const openException = invoice.status === 'ON_HOLD' && invoice.matchStatus === 'MISMATCH' && invoice.exceptionAt === null;

  return {
    invoice: {
      id: invoice.id,
      code: invoice.code,
      invoiceNo: invoice.invoiceNo,
      invoiceDate: invoice.invoiceDate,
      dueDate: invoice.dueDate,
      vendorGstin: invoice.vendorGstin,
      status: invoice.status,
      matchStatus: invoice.matchStatus,
      subtotal: invoice.subtotal,
      taxAmount: invoice.taxAmount,
      freight: invoice.freight,
      otherCharges: invoice.otherCharges,
      total: invoice.total,
      remarks: invoice.remarks,
      holdReason: invoice.holdReason,
      accountCode: invoice.accountCode,
      exceptionBy: maybePerson(people, invoice.exceptionById),
      exceptionAt: invoice.exceptionAt?.toISOString() ?? null,
      exceptionRemarks: invoice.exceptionRemarks,
      verifiedBy: maybePerson(people, invoice.verifiedById),
      verifiedAt: invoice.verifiedAt?.toISOString() ?? null,
      closingRemarks: invoice.closingRemarks,
      submittedAt: invoice.submittedAt?.toISOString() ?? null,
      createdBy: personOf(people, invoice.createdById),
      createdAt: invoice.createdAt.toISOString(),
      ...position,
    },
    po: po ? { ...poBrief(po), total: po.total, freight: po.freight, otherCharges: po.otherCharges } : null,
    vendor: vendors.get(invoice.vendorId) ?? null,
    project: projects.get(invoice.projectId) ?? null,
    lines: lines.map((line) => ({
      id: line.id,
      grnLineId: line.grnLineId,
      grn: grns.get(line.grnId) ? { id: line.grnId, code: grns.get(line.grnId)!.code } : null,
      description: line.description,
      uom: line.uom,
      quantity: line.quantity,
      rate: line.rate,
      taxPercent: line.taxPercent,
      amount: line.amount,
      taxAmount: line.taxAmount,
      total: line.total,
      poRate: line.poRate,
      poTaxPercent: line.poTaxPercent,
      rateAbovePo: compareMoney(line.rate, line.poRate) > 0,
      taxDiffers: compareMoney(line.taxPercent, line.poTaxPercent) !== 0,
    })),
    findings,
    findingsArePreview: draft,
    payments: payments.map((payment) => ({
      id: payment.id,
      code: payment.code,
      amount: payment.amount,
      status: payment.status,
      mode: payment.mode,
      plannedDate: payment.plannedDate,
      paidDate: payment.paidDate,
      reference: payment.reference,
      bankAccount: payment.bankAccount,
      remarks: payment.remarks,
      decisionRemarks: payment.decisionRemarks,
      requestedBy: personOf(people, payment.createdById),
      decidedBy: maybePerson(people, payment.decidedById),
      paidBy: maybePerson(people, payment.paidById),
      createdAt: payment.createdAt.toISOString(),
      can: {
        decide: payment.status === 'REQUESTED' && actor.paymentsApprove && payment.createdById !== actor.userId,
        pay: payment.status === 'APPROVED' && actor.paymentsManage,
        cancel: (payment.status === 'REQUESTED' || payment.status === 'APPROVED') && actor.paymentsManage,
      },
    })),
    rules: { rateTolerance: rules.rateTolerance, invoiceMultipleGrns: rules.invoiceMultipleGrns, grnMultipleInvoices: rules.grnMultipleInvoices },
    can: {
      edit: draft && actor.invoicesManage,
      submit: draft && actor.invoicesManage,
      decideException: openException && actor.invoicesException && invoice.createdById !== actor.userId,
      hold: invoice.status === 'SUBMITTED' && actor.invoicesVerify,
      releaseHold: invoice.status === 'ON_HOLD' && exceptionCleared(invoice) && actor.invoicesVerify,
      verify: invoice.status === 'SUBMITTED' && exceptionCleared(invoice) && actor.invoicesVerify,
      reject: (invoice.status === 'SUBMITTED' || invoice.status === 'ON_HOLD') && (actor.invoicesVerify || actor.invoicesException),
      cancel: (draft || invoice.status === 'SUBMITTED' || invoice.status === 'ON_HOLD') && actor.invoicesManage,
      requestPayment: invoice.status === 'VERIFIED' && actor.paymentsManage && Number(position.available) > 0,
    },
    createdByYouAndException: openException && invoice.createdById === actor.userId,
  };
}

function audit(transaction: DataStore, tenantId: string, actor: ReceiptsActor, invoice: InvoiceRecord, action: string, meta: RequestMeta, extra: Record<string, string> = {}) {
  return auditWrite(transaction, { tenantId, actorUserId: actor.userId, action, entityType: 'invoice', entityId: invoice.id, code: invoice.code, meta, extra: { invoiceNo: invoice.invoiceNo, ...extra } });
}

// ---------- reads ----------

export async function getInvoice(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string) {
  ensureAccountsReader(actor);
  return present(store, tenantId, actor, await requireInvoice(store, tenantId, id));
}

export async function listInvoices(store: DataStore, tenantId: string, actor: ReceiptsActor, query: InvoiceListInput) {
  ensureAccountsReader(actor);
  const result = await store.invoices.list(tenantId, query);
  const [pos, vendors, projects, payments] = await Promise.all([
    store.purchaseOrders.findManyByIds(tenantId, [...new Set(result.items.map((item) => item.poId))]),
    vendorBriefs(store, tenantId, result.items.map((item) => item.vendorId)),
    projectBriefs(store, tenantId, result.items.map((item) => item.projectId)),
    store.payments.listForInvoices(tenantId, result.items.map((item) => item.id)),
  ]);
  const poMap = new Map(pos.map((po) => [po.id, po]));
  return {
    invoices: result.items.map((item) => {
      const po = poMap.get(item.poId);
      const position = paymentPosition(
        item,
        payments.filter((payment) => payment.invoiceId === item.id),
      );
      return {
        id: item.id,
        code: item.code,
        invoiceNo: item.invoiceNo,
        invoiceDate: item.invoiceDate,
        dueDate: item.dueDate,
        status: item.status,
        matchStatus: item.matchStatus,
        exceptionApproved: item.exceptionAt !== null,
        total: item.total,
        po: po ? poBrief(po) : null,
        vendor: vendors.get(item.vendorId) ?? null,
        project: projects.get(item.projectId) ?? null,
        paid: position.paid,
        outstanding: position.outstanding,
        paymentStatus: position.paymentStatus,
        overdue: position.overdue,
        createdAt: item.createdAt.toISOString(),
      };
    }),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

// ---------- commands ----------

async function checkHeader(store: DataStore, tenantId: string, po: PurchaseOrderRecord, input: InvoiceUpdateInput, excludeId: string | null, rules: ReceiptRules) {
  if (input.invoiceDate > localToday()) {
    throw new AppError(422, 'INVOICE_DATE_FUTURE', 'The invoice date cannot be in the future.');
  }
  const dueDate = input.dueDate ?? addDays(input.invoiceDate, rules.creditDays);
  if (dueDate < input.invoiceDate) {
    throw new AppError(422, 'DUE_DATE_BEFORE_INVOICE', 'The due date cannot be before the invoice date.');
  }
  const duplicate = await store.invoices.findByVendorInvoiceNo(tenantId, po.vendorId, input.invoiceNo);
  if (duplicate && duplicate.id !== excludeId) {
    throw new AppError(409, 'DUPLICATE_INVOICE', `Invoice ${input.invoiceNo} from this vendor is already registered as ${duplicate.code}.`);
  }
  return dueDate;
}

export async function createInvoice(store: DataStore, tenantId: string, actor: ReceiptsActor, input: InvoiceInput, meta: RequestMeta) {
  ensure(actor.invoicesManage, 'Only accounts can register a supplier invoice.');
  const po = await requirePo(store, tenantId, input.poId);
  if (po.status === 'CANCELLED') {
    throw new AppError(409, 'PO_CANCELLED', 'This purchase order is cancelled.');
  }
  const rules = await loadReceiptRules(store, tenantId);
  const dueDate = await checkHeader(store, tenantId, po, input, null, rules);
  const lines = await buildLines(store, tenantId, po, input.lines, null, rules);
  const freight = normalizeMoney(input.freight);
  const otherCharges = normalizeMoney(input.otherCharges);
  const vendor = await store.vendors.findById(tenantId, po.vendorId);
  const year = Number(localToday().slice(0, 4));
  const invoice = await store.transaction(async (transaction) => {
    const sequence = await transaction.sequences.next(tenantId, 'INV', year);
    const created = await transaction.invoices.insert(
      {
        tenantId,
        projectId: po.projectId,
        poId: po.id,
        vendorId: po.vendorId,
        code: await documentCode(transaction, tenantId, 'INV', year, sequence),
        invoiceNo: input.invoiceNo,
        invoiceDate: input.invoiceDate,
        dueDate,
        vendorGstin: input.vendorGstin ?? vendor?.gstin ?? null,
        freight,
        otherCharges,
        remarks: input.remarks,
        status: 'DRAFT',
        ...totals(lines, freight, otherCharges),
        matchStatus: 'PENDING',
        matchNotes: null,
        exceptionById: null,
        exceptionAt: null,
        exceptionRemarks: null,
        holdReason: null,
        accountCode: null,
        verifiedById: null,
        verifiedAt: null,
        closingRemarks: null,
        submittedAt: null,
        createdById: actor.userId,
      },
      lines,
    );
    await audit(transaction, tenantId, actor, created, 'invoice.created', meta, { total: created.total });
    return created;
  });
  if (input.submit) {
    return submitInvoice(store, tenantId, actor, invoice.id, meta);
  }
  return present(store, tenantId, actor, invoice);
}

export async function updateInvoice(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, input: InvoiceUpdateInput, meta: RequestMeta) {
  ensure(actor.invoicesManage, 'Only accounts can edit a supplier invoice.');
  const invoice = await requireInvoice(store, tenantId, id);
  if (invoice.status !== 'DRAFT') {
    throw new AppError(409, 'INVOICE_LOCKED', 'Only a draft invoice can be edited.');
  }
  const po = await requirePo(store, tenantId, invoice.poId);
  const rules = await loadReceiptRules(store, tenantId);
  const dueDate = await checkHeader(store, tenantId, po, input, id, rules);
  const lines = await buildLines(store, tenantId, po, input.lines, id, rules);
  const freight = normalizeMoney(input.freight);
  const otherCharges = normalizeMoney(input.otherCharges);
  await store.transaction(async (transaction) => {
    await transaction.invoices.replaceLines(tenantId, id, lines);
    const updated = await transaction.invoices.update(tenantId, id, {
      invoiceNo: input.invoiceNo,
      invoiceDate: input.invoiceDate,
      dueDate,
      vendorGstin: input.vendorGstin ?? invoice.vendorGstin,
      freight,
      otherCharges,
      remarks: input.remarks,
      ...totals(lines, freight, otherCharges),
    });
    await audit(transaction, tenantId, actor, updated ?? invoice, 'invoice.updated', meta, { total: updated?.total ?? invoice.total });
  });
  if (input.submit) {
    return submitInvoice(store, tenantId, actor, id, meta);
  }
  return present(store, tenantId, actor, await requireInvoice(store, tenantId, id));
}

/** Runs the three-way match. A mismatch puts the invoice on hold for an authorised reviewer; it is never approved silently. */
export async function submitInvoice(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, meta: RequestMeta) {
  ensure(actor.invoicesManage, 'Only accounts can submit a supplier invoice.');
  const invoice = await requireInvoice(store, tenantId, id);
  if (invoice.status !== 'DRAFT') {
    throw new AppError(409, 'INVOICE_NOT_DRAFT', 'Only a draft invoice can be submitted.');
  }
  const po = await requirePo(store, tenantId, invoice.poId);
  const rules = await loadReceiptRules(store, tenantId);
  const lines = await store.invoices.listLines(tenantId, [id]);
  // Quantities and allocation are re-checked against today's GRNs and invoices.
  await buildLines(
    store,
    tenantId,
    po,
    lines.map((line) => ({ grnLineId: line.grnLineId, quantity: line.quantity, rate: line.rate, taxPercent: line.taxPercent })),
    id,
    rules,
  );
  const findings = await matchInvoice(store, tenantId, invoice, lines, po, rules);
  const matched = findings.length === 0;
  await store.transaction(async (transaction) => {
    const updated = await transaction.invoices.update(tenantId, id, {
      status: matched ? 'SUBMITTED' : 'ON_HOLD',
      matchStatus: matched ? 'MATCHED' : 'MISMATCH',
      matchNotes: JSON.stringify(findings),
      holdReason: matched ? null : `Match exception: ${findings.length} difference${findings.length === 1 ? '' : 's'} against the PO / GRN.`,
      submittedAt: new Date(),
    });
    await audit(transaction, tenantId, actor, updated ?? invoice, matched ? 'invoice.submitted' : 'invoice.match_exception', meta, { findings: String(findings.length) });
  });
  return present(store, tenantId, actor, await requireInvoice(store, tenantId, id));
}

export async function decideInvoiceException(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, input: InvoiceExceptionInput, meta: RequestMeta) {
  ensure(actor.invoicesException, 'Only an authorised reviewer can clear an invoice mismatch.');
  const invoice = await requireInvoice(store, tenantId, id);
  if (invoice.status !== 'ON_HOLD' || invoice.matchStatus !== 'MISMATCH' || invoice.exceptionAt !== null) {
    throw new AppError(409, 'NO_OPEN_EXCEPTION', 'This invoice has no open match exception.');
  }
  if (invoice.createdById === actor.userId) {
    throw new AppError(403, 'SAME_PERSON', 'The person who registered an invoice cannot clear its mismatch.');
  }
  const approve = input.decision === 'APPROVE';
  await store.transaction(async (transaction) => {
    const updated = await transaction.invoices.update(
      tenantId,
      id,
      approve
        ? { status: 'SUBMITTED', exceptionById: actor.userId, exceptionAt: new Date(), exceptionRemarks: input.remarks, holdReason: null }
        : { status: 'REJECTED', closingRemarks: input.remarks, exceptionById: actor.userId, exceptionRemarks: input.remarks },
    );
    await audit(transaction, tenantId, actor, updated ?? invoice, approve ? 'invoice.exception_approved' : 'invoice.rejected', meta, { remarks: input.remarks ?? '' });
  });
  return present(store, tenantId, actor, await requireInvoice(store, tenantId, id));
}

export async function holdInvoice(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, reason: string, meta: RequestMeta) {
  ensure(actor.invoicesVerify, 'Only accounts can put an invoice on hold.');
  const invoice = await requireInvoice(store, tenantId, id);
  if (invoice.status !== 'SUBMITTED') {
    throw new AppError(409, 'INVOICE_NOT_SUBMITTED', 'Only a submitted invoice can be put on hold.');
  }
  await store.transaction(async (transaction) => {
    const updated = await transaction.invoices.update(tenantId, id, { status: 'ON_HOLD', holdReason: reason });
    await audit(transaction, tenantId, actor, updated ?? invoice, 'invoice.held', meta, { reason });
  });
  return present(store, tenantId, actor, await requireInvoice(store, tenantId, id));
}

export async function releaseInvoiceHold(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, meta: RequestMeta) {
  ensure(actor.invoicesVerify, 'Only accounts can release a hold.');
  const invoice = await requireInvoice(store, tenantId, id);
  if (invoice.status !== 'ON_HOLD') {
    throw new AppError(409, 'INVOICE_NOT_HELD', 'This invoice is not on hold.');
  }
  if (!exceptionCleared(invoice)) {
    throw new AppError(409, 'EXCEPTION_OPEN', 'The match exception must be approved by an authorised reviewer first.');
  }
  await store.transaction(async (transaction) => {
    const updated = await transaction.invoices.update(tenantId, id, { status: 'SUBMITTED', holdReason: null });
    await audit(transaction, tenantId, actor, updated ?? invoice, 'invoice.hold_released', meta);
  });
  return present(store, tenantId, actor, await requireInvoice(store, tenantId, id));
}

export async function verifyInvoice(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, input: InvoiceVerifyInput, meta: RequestMeta) {
  ensure(actor.invoicesVerify, 'Only accounts can verify an invoice.');
  const invoice = await requireInvoice(store, tenantId, id);
  if (invoice.status !== 'SUBMITTED') {
    throw new AppError(409, 'INVOICE_NOT_SUBMITTED', 'Only a submitted invoice that is not on hold can be verified.');
  }
  if (!exceptionCleared(invoice)) {
    throw new AppError(409, 'EXCEPTION_OPEN', 'This invoice has an open match exception.');
  }
  await store.transaction(async (transaction) => {
    const updated = await transaction.invoices.update(tenantId, id, {
      status: 'VERIFIED',
      accountCode: input.accountCode,
      verifiedById: actor.userId,
      verifiedAt: new Date(),
      ...(input.remarks ? { remarks: invoice.remarks ? `${invoice.remarks}\n${input.remarks}` : input.remarks } : {}),
    });
    await audit(transaction, tenantId, actor, updated ?? invoice, 'invoice.verified', meta, { accountCode: input.accountCode });
  });
  return present(store, tenantId, actor, await requireInvoice(store, tenantId, id));
}

export async function rejectInvoice(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, reason: string, meta: RequestMeta) {
  ensure(actor.invoicesVerify || actor.invoicesException, 'Only accounts can reject an invoice.');
  const invoice = await requireInvoice(store, tenantId, id);
  if (invoice.status !== 'SUBMITTED' && invoice.status !== 'ON_HOLD') {
    throw new AppError(409, 'INVOICE_NOT_OPEN', 'Only a submitted or held invoice can be rejected.');
  }
  await store.transaction(async (transaction) => {
    const updated = await transaction.invoices.update(tenantId, id, { status: 'REJECTED', closingRemarks: reason });
    await audit(transaction, tenantId, actor, updated ?? invoice, 'invoice.rejected', meta, { reason });
  });
  return present(store, tenantId, actor, await requireInvoice(store, tenantId, id));
}

export async function cancelInvoice(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, reason: string, meta: RequestMeta) {
  ensure(actor.invoicesManage, 'Only accounts can cancel an invoice.');
  const invoice = await requireInvoice(store, tenantId, id);
  if (invoice.status !== 'DRAFT' && invoice.status !== 'SUBMITTED' && invoice.status !== 'ON_HOLD') {
    throw new AppError(409, 'INVOICE_NOT_CANCELLABLE', 'A verified, rejected or cancelled invoice cannot be cancelled.');
  }
  await store.transaction(async (transaction) => {
    const updated = await transaction.invoices.update(tenantId, id, { status: 'CANCELLED', closingRemarks: reason });
    await audit(transaction, tenantId, actor, updated ?? invoice, 'invoice.cancelled', meta, { reason });
  });
  return present(store, tenantId, actor, await requireInvoice(store, tenantId, id));
}

export { requireInvoice };
