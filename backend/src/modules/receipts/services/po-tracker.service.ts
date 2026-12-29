import type { DataStore } from '../../../shared/types/data-store.js';
import type { PurchaseOrderRecord } from '../../../shared/types/procurement.js';
import type { GrnLineRecord, InvoiceRecord } from '../../../shared/types/receipts.js';
import { lineAmount, percentOf, subtractMoney, subtractQuantity, sumMoney, sumQuantity } from '../../../shared/utils/decimal.js';
import { localToday } from '../../../shared/utils/people.js';
import { paymentPosition } from './invoice.service.js';
import {
  ensureAccountsReader,
  ensureStoresReader,
  isAccounts,
  lineKey,
  loadAll,
  loadReceiptRules,
  poBrief,
  projectBriefs,
  receivedByLine,
  vendorBriefs,
  visibleProjectIds,
  type ReceiptsActor,
} from './receipts-shared.js';

export type StepKind =
  | 'PO_RELEASE'
  | 'GRN_SUBMIT'
  | 'GRN_APPROVE'
  | 'INVOICE_CREATE'
  | 'INVOICE_SUBMIT'
  | 'INVOICE_CLEAR'
  | 'INVOICE_VERIFY'
  | 'PAYMENT_REQUEST'
  | 'PAYMENT_APPROVE'
  | 'PAYMENT_RELEASE'
  | 'RECEIVE'
  | 'RETURN';

/** One thing still to do on a PO. `mine`: the signed-in person is allowed to do it. */
export type NextStep = { kind: StepKind; targetId: string; code: string; amount: string | null; mine: boolean };
export type GrnBilling = 'NONE' | 'NOT_INVOICED' | 'PART_INVOICED' | 'INVOICED';

const isLive = (invoice: Pick<InvoiceRecord, 'status'>) => invoice.status !== 'REJECTED' && invoice.status !== 'CANCELLED';
const positive = (value: string, zero: string) => (Number(value) > 0 ? value : zero);

/** Value with GST of a quantity. */
function valueOf(quantity: string, rate: string, taxPercent: string) {
  const amount = lineAmount(quantity, rate);
  return sumMoney([amount, percentOf(amount, taxPercent)]);
}

/** Payment figures are for accounts, purchase and people who read everything; site users see quantities and invoices only. */
const seesPayments = (actor: ReceiptsActor) => isAccounts(actor) || actor.readAll || actor.procurement;

/**
 * Where each PO stands: ordered, received, invoiced and paid, what is left at every stage, and what to do next.
 * A PO can have many GRNs, and each GRN can be billed on one or more invoices.
 */
export async function trackPos(store: DataStore, tenantId: string, actor: ReceiptsActor, pos: readonly PurchaseOrderRecord[]) {
  const poIds = pos.map((po) => po.id);
  const [poLines, receivedRows, grns, invoices, rules] = await Promise.all([
    store.purchaseOrders.listLines(tenantId, poIds),
    store.grns.receivedLines(tenantId, poIds),
    store.grns.listForPos(tenantId, poIds),
    store.invoices.listForPos(tenantId, poIds),
    loadReceiptRules(store, tenantId),
  ]);
  const grnIds = grns.map((grn) => grn.id);
  const [grnLines, billed, payments] = await Promise.all([
    store.grns.listLines(tenantId, grnIds),
    store.invoices.billedLines(tenantId, grnIds),
    store.payments.listForInvoices(tenantId, invoices.map((invoice) => invoice.id)),
  ]);
  const received = receivedByLine(receivedRows);
  const billedQty = new Map<string, string>();
  for (const row of billed) {
    billedQty.set(row.grnLineId, sumQuantity([billedQty.get(row.grnLineId) ?? '0', row.quantity]));
  }
  const showPayments = seesPayments(actor);

  return new Map(
    pos.map((po) => {
      const lines = poLines.filter((line) => line.poId === po.id);
      const priceOf = new Map(lines.map((line) => [line.indentLineId, line]));
      const steps: NextStep[] = [];
      const step = (kind: StepKind, target: { id: string; code: string }, amount: string | null, mine: boolean) => steps.push({ kind, targetId: target.id, code: target.code, amount, mine });

      const lineValue = (line: GrnLineRecord, quantity: string) => {
        const price = priceOf.get(line.indentLineId) ?? line;
        return valueOf(quantity, price.rate, price.taxPercent);
      };
      const ownInvoices = invoices.filter((invoice) => invoice.poId === po.id);
      const invoiceById = new Map(ownInvoices.map((invoice) => [invoice.id, invoice]));

      const grnViews = grns
        .filter((grn) => grn.poId === po.id)
        .map((grn) => {
          const accepted = grnLines.filter((line) => line.grnId === grn.id && Number(line.acceptedQty) > 0);
          const left = accepted.map((line) => ({ line, quantity: positive(subtractQuantity(line.acceptedQty, billedQty.get(line.id) ?? '0'), '0.000') }));
          const approved = grn.status === 'APPROVED';
          const acceptedValue = sumMoney(accepted.map((line) => lineValue(line, line.acceptedQty)));
          const toInvoice = approved ? sumMoney(left.map((row) => lineValue(row.line, row.quantity))) : '0.00';
          const invoiceIds = [...new Set(billed.filter((row) => row.grnId === grn.id).map((row) => row.invoiceId))];
          const anyLeft = left.some((row) => Number(row.quantity) > 0);
          const billing: GrnBilling = !approved || accepted.length === 0 ? 'NONE' : !anyLeft ? 'INVOICED' : invoiceIds.length > 0 ? 'PART_INVOICED' : 'NOT_INVOICED';
          return {
            id: grn.id,
            code: grn.code,
            status: grn.status,
            receiptDate: grn.receiptDate,
            deliveryNote: grn.deliveryNote,
            returnStatus: grn.returnStatus,
            createdById: grn.createdById,
            acceptedValue,
            toInvoice,
            billing,
            /** Company rule "one invoice per GRN": the rest of a part-billed GRN cannot be billed again. */
            canInvoice: anyLeft && approved && po.status !== 'CANCELLED' && (rules.grnMultipleInvoices || invoiceIds.length === 0),
            left: left
              .filter((row) => Number(row.quantity) > 0)
              .map((row) => ({ grnLineId: row.line.id, description: row.line.description, uom: row.line.uom, quantity: row.quantity, acceptedQty: row.line.acceptedQty })),
            invoices: invoiceIds.flatMap((id) => {
              const invoice = invoiceById.get(id);
              return invoice ? [{ id, code: invoice.code, invoiceNo: invoice.invoiceNo, status: invoice.status }] : [];
            }),
          };
        });

      const invoiceViews = ownInvoices.map((invoice) => {
        const own = payments.filter((payment) => payment.invoiceId === invoice.id);
        const position = paymentPosition(invoice, own);
        const covered = new Set(billed.filter((row) => row.invoiceId === invoice.id).map((row) => row.grnId));
        return {
          id: invoice.id,
          code: invoice.code,
          invoiceNo: invoice.invoiceNo,
          status: invoice.status,
          matchStatus: invoice.matchStatus,
          total: invoice.total,
          dueDate: invoice.dueDate,
          grns: grnViews.filter((grn) => covered.has(grn.id)).map((grn) => ({ id: grn.id, code: grn.code })),
          paid: showPayments ? position.paid : null,
          outstanding: showPayments ? position.outstanding : null,
          paymentStatus: showPayments ? position.paymentStatus : null,
          overdue: showPayments && position.overdue,
          record: invoice,
          position,
          payments: own,
        };
      });

      // Quantities
      const toReceive = sumMoney(
        lines.map((line) => {
          const totals = received.get(lineKey(po.id, line.indentLineId));
          return valueOf(positive(subtractQuantity(line.quantity, totals?.accepted ?? '0'), '0.000'), line.rate, line.taxPercent);
        }),
      );
      const openToReceive = lines.some((line) => {
        const totals = received.get(lineKey(po.id, line.indentLineId));
        return Number(subtractQuantity(line.quantity, sumQuantity([totals?.accepted ?? '0', totals?.pendingAccepted ?? '0']))) > 0;
      });

      // What to do next, in the order it holds up the vendor's money.
      for (const grn of grnViews) {
        if (grn.status === 'PENDING_APPROVAL') step('GRN_APPROVE', grn, grn.acceptedValue, actor.grnApprove && grn.createdById !== actor.userId);
        if (grn.status === 'DRAFT') step('GRN_SUBMIT', grn, grn.acceptedValue, actor.grnManage);
      }
      for (const grn of grnViews) {
        if (grn.canInvoice) step('INVOICE_CREATE', grn, grn.toInvoice, actor.invoicesManage);
      }
      for (const invoice of invoiceViews) {
        const target = { id: invoice.id, code: invoice.invoiceNo };
        if (invoice.status === 'DRAFT') step('INVOICE_SUBMIT', target, invoice.total, actor.invoicesManage);
        if (invoice.status === 'ON_HOLD') {
          const mismatch = invoice.matchStatus === 'MISMATCH' && invoice.record.exceptionAt === null;
          step('INVOICE_CLEAR', target, invoice.total, mismatch ? actor.invoicesException && invoice.record.createdById !== actor.userId : actor.invoicesVerify);
        }
        if (invoice.status === 'SUBMITTED') step('INVOICE_VERIFY', target, invoice.total, actor.invoicesVerify);
        if (invoice.status === 'VERIFIED' && showPayments) {
          const requested = invoice.payments.filter((payment) => payment.status === 'REQUESTED');
          const approved = invoice.payments.filter((payment) => payment.status === 'APPROVED');
          if (requested.length > 0) {
            step('PAYMENT_APPROVE', target, sumMoney(requested.map((payment) => payment.amount)), actor.paymentsApprove && requested.some((payment) => payment.createdById !== actor.userId));
          }
          if (approved.length > 0) step('PAYMENT_RELEASE', target, sumMoney(approved.map((payment) => payment.amount)), actor.paymentsManage);
          if (Number(invoice.position.available) > 0) step('PAYMENT_REQUEST', target, invoice.position.available, actor.paymentsManage);
        }
      }
      const poTarget = { id: po.id, code: poBrief(po).displayCode };
      if (openToReceive && po.status === 'RELEASED') step('RECEIVE', poTarget, toReceive, actor.grnManage);
      if (po.status !== 'RELEASED' && po.status !== 'CANCELLED') step('PO_RELEASE', poTarget, null, actor.procurement);
      for (const grn of grnViews) {
        if (grn.status === 'APPROVED' && grn.returnStatus === 'PENDING') step('RETURN', grn, null, actor.grnManage);
      }

      const approvedGrns = grnViews.filter((grn) => grn.status === 'APPROVED');
      const receivedValue = sumMoney(approvedGrns.map((grn) => grn.acceptedValue));
      const toInvoice = sumMoney(approvedGrns.map((grn) => grn.toInvoice));
      const registered = invoiceViews.filter((invoice) => isLive(invoice) && invoice.status !== 'DRAFT');
      const invoiceTotal = sumMoney(registered.map((invoice) => invoice.total));
      const paid = sumMoney(registered.map((invoice) => invoice.position.paid));
      return [
        po.id,
        {
          totals: {
            ordered: sumMoney(lines.map((line) => line.total)),
            received: receivedValue,
            toReceive,
            invoiced: subtractMoney(receivedValue, toInvoice),
            toInvoice,
            invoiceTotal,
            paid: showPayments ? paid : null,
            toPay: showPayments ? positive(subtractMoney(invoiceTotal, paid), '0.00') : null,
          },
          grns: grnViews.map(({ createdById: _createdById, ...grn }) => grn),
          invoices: invoiceViews.map(({ record: _record, position: _position, payments: _payments, ...invoice }) => invoice),
          next: steps,
        },
      ] as const;
    }),
  );
}

export type PoTrack = Awaited<ReturnType<typeof trackPos>> extends Map<string, infer Track> ? Track : never;

/** Every PO that has been released, with its stage totals and next step. */
export async function poTracker(store: DataStore, tenantId: string, actor: ReceiptsActor) {
  ensureStoresReader(actor);
  const projectIds = await visibleProjectIds(store, tenantId, actor);
  const pos = (await loadAll((page, pageSize) => store.purchaseOrders.list(tenantId, { q: null, status: null, projectId: null, vendorId: null, rfqId: null, page, pageSize }))).filter(
    (po) => po.status !== 'CANCELLED' && (po.status === 'RELEASED' || po.revision > 0) && (!projectIds || projectIds.includes(po.projectId)),
  );
  const [tracks, projects, vendors] = await Promise.all([
    trackPos(store, tenantId, actor, pos),
    projectBriefs(store, tenantId, pos.map((po) => po.projectId)),
    vendorBriefs(store, tenantId, pos.map((po) => po.vendorId)),
  ]);
  const today = localToday();
  return {
    orders: pos.map((po) => {
      const track = tracks.get(po.id)!;
      return {
        po: poBrief(po),
        project: projects.get(po.projectId) ?? null,
        vendor: vendors.get(po.vendorId) ?? null,
        deliveryDate: po.deliveryDate,
        late: po.deliveryDate < today && track.next.some((item) => item.kind === 'RECEIVE'),
        ...track,
      };
    }),
    can: { openInvoices: isAccounts(actor) || actor.readAll },
  };
}

/** Approved GRNs with accepted quantity that is not on an invoice yet, grouped by PO, oldest delivery first. */
export async function pendingInvoices(store: DataStore, tenantId: string, actor: ReceiptsActor) {
  ensureAccountsReader(actor);
  const { orders } = await poTracker(store, tenantId, actor);
  const rules = await loadReceiptRules(store, tenantId);
  const groups = orders
    .map((order) => {
      const grns = order.grns.filter((grn) => grn.canInvoice).sort((a, b) => a.receiptDate.localeCompare(b.receiptDate));
      return { po: order.po, project: order.project, vendor: order.vendor, grns, toInvoice: sumMoney(grns.map((grn) => grn.toInvoice)) };
    })
    .filter((group) => group.grns.length > 0)
    .sort((a, b) => a.grns[0]!.receiptDate.localeCompare(b.grns[0]!.receiptDate));
  return {
    groups,
    grnCount: groups.reduce((count, group) => count + group.grns.length, 0),
    total: sumMoney(groups.map((group) => group.toInvoice)),
    oneGrnPerInvoice: !rules.invoiceMultipleGrns,
    canInvoice: actor.invoicesManage,
  };
}
