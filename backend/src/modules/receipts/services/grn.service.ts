import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { PoLineRecord, PurchaseOrderRecord } from '../../../shared/types/procurement.js';
import type { GrnLineDraft, GrnLineRecord, GrnRecord, InspectionStatus } from '../../../shared/types/receipts.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import {
  compareQuantity,
  lineAmount,
  normalizeQuantity,
  percentOf,
  quantityPercentOf,
  subtractQuantity,
  sumMoney,
  sumQuantity,
} from '../../../shared/utils/decimal.js';
import { loadPeople, localToday, maybePerson, personOf } from '../../../shared/utils/people.js';
import { documentCode } from '../../opportunities/services/bd-shared.js';
import type { GrnDecisionInput, GrnInput, GrnListInput, GrnReturnInput, GrnUpdateInput } from '../validators/receipts.schema.js';
import {
  auditWrite,
  ensure,
  ensureProjectVisible,
  ensureStoresReader,
  lineKey,
  loadAll,
  loadReceiptRules,
  poBrief,
  poLineByIndentLine,
  projectBriefs,
  receivedByLine,
  vendorBriefs,
  visibleProjectIds,
  type ReceiptRules,
  type ReceiptsActor,
  isAccounts,
} from './receipts-shared.js';
import { trackPos } from './po-tracker.service.js';

const INSPECTION_LABELS: Record<InspectionStatus, string> = { PENDING: 'Pending', PASSED: 'Passed', PARTIAL: 'Partly passed', FAILED: 'Failed' };
const fmt = (value: string) => String(Number(value));

async function requireGrn(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string) {
  const grn = await store.grns.findById(tenantId, id);
  if (!grn) {
    throw new AppError(404, 'GRN_NOT_FOUND', 'GRN was not found.');
  }
  await ensureProjectVisible(store, tenantId, actor, grn.projectId);
  return grn;
}

async function requirePo(store: DataStore, tenantId: string, id: string) {
  const po = await store.purchaseOrders.findById(tenantId, id);
  if (!po) {
    throw new AppError(404, 'PO_NOT_FOUND', 'Purchase order was not found.');
  }
  return po;
}

// ---------- building and checking lines ----------

type LineInput = GrnInput['lines'][number];

/**
 * Turns entered quantities into GRN lines against the PO, and blocks acceptance beyond the PO quantity
 * plus the over-receipt tolerance (counting other GRNs that are approved or awaiting approval).
 */
async function buildLines(store: DataStore, tenantId: string, po: PurchaseOrderRecord, input: readonly LineInput[], excludeGrnId: string | null, rules: ReceiptRules) {
  const poLines = poLineByIndentLine(await store.purchaseOrders.listLines(tenantId, [po.id]));
  const received = receivedByLine(await store.grns.receivedLines(tenantId, [po.id]), excludeGrnId);
  const seen = new Set<string>();
  const lines: GrnLineDraft[] = [];
  for (const entry of input) {
    const poLine = poLines.get(entry.indentLineId);
    if (!poLine) {
      throw new AppError(422, 'GRN_LINE_INVALID', 'A line is not on this purchase order.');
    }
    if (seen.has(entry.indentLineId)) {
      throw new AppError(422, 'GRN_LINE_DUPLICATE', `${poLine.description} appears twice.`);
    }
    seen.add(entry.indentLineId);
    const challanQty = normalizeQuantity(entry.challanQty);
    const receivedQty = normalizeQuantity(entry.receivedQty);
    const acceptedQty = normalizeQuantity(entry.acceptedQty);
    if (Number(receivedQty) === 0 && Number(challanQty) === 0) {
      continue;
    }
    if (compareQuantity(acceptedQty, receivedQty) > 0) {
      throw new AppError(422, 'ACCEPTED_ABOVE_RECEIVED', `${poLine.description}: accepted quantity cannot be more than received.`);
    }
    const rejectedQty = subtractQuantity(receivedQty, acceptedQty);
    if (Number(rejectedQty) > 0 && !entry.rejectionReason) {
      throw new AppError(422, 'REJECTION_REASON_REQUIRED', `${poLine.description}: give a reason for the ${fmt(rejectedQty)} ${poLine.uom} rejected.`);
    }
    const prior = received.get(lineKey(po.id, poLine.indentLineId));
    const already = sumQuantity([prior?.accepted ?? '0', prior?.pendingAccepted ?? '0']);
    const limit = sumQuantity([poLine.quantity, quantityPercentOf(poLine.quantity, String(rules.overReceiptTolerance))]);
    if (compareQuantity(sumQuantity([already, acceptedQty]), limit) > 0) {
      const left = subtractQuantity(limit, already);
      throw new AppError(
        409,
        'OVER_RECEIPT',
        `${poLine.description}: only ${fmt(Number(left) > 0 ? left : '0')} ${poLine.uom} more can be accepted (ordered ${fmt(poLine.quantity)}, already accepted ${fmt(already)}` +
          `${rules.overReceiptTolerance > 0 ? `, tolerance ${rules.overReceiptTolerance}%` : ''}).`,
      );
    }
    lines.push({
      sortOrder: poLine.sortOrder,
      indentLineId: poLine.indentLineId,
      boqItemId: poLine.boqItemId,
      materialId: poLine.materialId,
      description: poLine.description,
      uom: poLine.uom,
      orderedQty: poLine.quantity,
      challanQty,
      receivedQty,
      acceptedQty,
      rejectedQty,
      rate: poLine.rate,
      taxPercent: poLine.taxPercent,
      rejectionReason: Number(rejectedQty) > 0 ? entry.rejectionReason : null,
    });
  }
  if (!lines.some((line) => Number(line.receivedQty) > 0)) {
    throw new AppError(422, 'NOTHING_RECEIVED', 'Enter the received quantity for at least one line.');
  }
  return lines.sort((a, b) => a.sortOrder - b.sortOrder);
}

/** Short, excess, rejected and inspection findings that need an authorised approver. */
async function findDiscrepancies(store: DataStore, tenantId: string, po: PurchaseOrderRecord, grnId: string | null, lines: readonly GrnLineDraft[], inspection: InspectionStatus) {
  const received = receivedByLine(await store.grns.receivedLines(tenantId, [po.id]), grnId);
  const findings: string[] = [];
  for (const line of lines) {
    const short = subtractQuantity(line.challanQty, line.receivedQty);
    if (Number(short) > 0) {
      findings.push(`${line.description}: short by ${fmt(short)} ${line.uom} against the delivery note.`);
    } else if (Number(short) < 0) {
      findings.push(`${line.description}: ${fmt(subtractQuantity(line.receivedQty, line.challanQty))} ${line.uom} more received than the delivery note.`);
    }
    if (Number(line.rejectedQty) > 0) {
      findings.push(`${line.description}: ${fmt(line.rejectedQty)} ${line.uom} rejected (${line.rejectionReason ?? 'no reason'}).`);
    }
    const prior = received.get(lineKey(po.id, line.indentLineId));
    const total = sumQuantity([prior?.accepted ?? '0', prior?.pendingAccepted ?? '0', line.acceptedQty]);
    if (compareQuantity(total, line.orderedQty) > 0) {
      findings.push(`${line.description}: accepted ${fmt(subtractQuantity(total, line.orderedQty))} ${line.uom} more than ordered (within tolerance).`);
    }
  }
  if (inspection === 'FAILED' || inspection === 'PARTIAL') {
    findings.push(`Inspection ${INSPECTION_LABELS[inspection].toLowerCase()}.`);
  }
  return findings;
}

function lineValue(line: Pick<GrnLineRecord, 'acceptedQty' | 'rate' | 'taxPercent'>) {
  const amount = lineAmount(line.acceptedQty, line.rate);
  return sumMoney([amount, percentOf(amount, line.taxPercent)]);
}

// ---------- presentation ----------

async function present(store: DataStore, tenantId: string, actor: ReceiptsActor, grn: GrnRecord) {
  const [lines, po, projects, vendors, rules] = await Promise.all([
    store.grns.listLines(tenantId, [grn.id]),
    store.purchaseOrders.findById(tenantId, grn.poId),
    projectBriefs(store, tenantId, [grn.projectId]),
    vendorBriefs(store, tenantId, [grn.vendorId]),
    loadReceiptRules(store, tenantId),
  ]);
  const [poLines, billed] = await Promise.all([
    po ? store.purchaseOrders.listLines(tenantId, [po.id]) : Promise.resolve([] as PoLineRecord[]),
    store.invoices.billedLines(tenantId, [grn.id]),
  ]);
  const currentPo = poLineByIndentLine(poLines);
  const billedByLine = new Map<string, string>();
  for (const row of billed) {
    billedByLine.set(row.grnLineId, sumQuantity([billedByLine.get(row.grnLineId) ?? '0', row.quantity]));
  }
  const people = await loadPeople(store, [grn.createdById, grn.decidedById]);
  const draft = grn.status === 'DRAFT';
  const preview = draft && po ? await findDiscrepancies(store, tenantId, po, grn.id, lines, grn.inspectionStatus) : null;
  const findings = preview ?? (grn.discrepancy ? grn.discrepancy.split('\n') : []);
  const hasRejected = lines.some((line) => Number(line.rejectedQty) > 0);
  const anyBilled = billed.length > 0;
  const track = po ? (await trackPos(store, tenantId, actor, [po])).get(po.id)?.grns.find((item) => item.id === grn.id) : undefined;

  return {
    grn: {
      id: grn.id,
      code: grn.code,
      status: grn.status,
      receiptDate: grn.receiptDate,
      deliveryNote: grn.deliveryNote,
      deliveryNoteDate: grn.deliveryNoteDate,
      vehicleNo: grn.vehicleNo,
      inspectionStatus: grn.inspectionStatus,
      remarks: grn.remarks,
      returnStatus: grn.returnStatus,
      returnRemarks: grn.returnRemarks,
      decisionRemarks: grn.decisionRemarks,
      poRevision: grn.poRevision,
      submittedAt: grn.submittedAt?.toISOString() ?? null,
      approvedAt: grn.approvedAt?.toISOString() ?? null,
      decidedBy: maybePerson(people, grn.decidedById),
      createdBy: personOf(people, grn.createdById),
      createdAt: grn.createdAt.toISOString(),
      acceptedValue: sumMoney(lines.map(lineValue)),
    },
    po: po ? poBrief(po) : null,
    project: projects.get(grn.projectId) ?? null,
    vendor: vendors.get(grn.vendorId) ?? null,
    lines: lines.map((line) => ({
      id: line.id,
      indentLineId: line.indentLineId,
      description: line.description,
      uom: line.uom,
      orderedQty: currentPo.get(line.indentLineId)?.quantity ?? line.orderedQty,
      challanQty: line.challanQty,
      receivedQty: line.receivedQty,
      acceptedQty: line.acceptedQty,
      rejectedQty: line.rejectedQty,
      shortQty: Number(subtractQuantity(line.challanQty, line.receivedQty)) > 0 ? subtractQuantity(line.challanQty, line.receivedQty) : '0.000',
      rejectionReason: line.rejectionReason,
      rate: line.rate,
      taxPercent: line.taxPercent,
      billedQty: billedByLine.get(line.id) ?? '0.000',
    })),
    billing: { status: track?.billing ?? 'NONE', toInvoice: track?.toInvoice ?? '0.00', invoices: track?.invoices ?? [] },
    discrepancies: findings,
    discrepanciesArePreview: preview !== null,
    rules: { overReceiptTolerance: rules.overReceiptTolerance },
    can: {
      edit: draft && actor.grnManage,
      submit: draft && actor.grnManage,
      decide: grn.status === 'PENDING_APPROVAL' && actor.grnApprove && grn.createdById !== actor.userId,
      updateReturn: grn.status === 'APPROVED' && hasRejected && actor.grnManage && grn.returnStatus !== 'REPLACED',
      cancel: actor.grnManage && (draft || grn.status === 'PENDING_APPROVAL' || (grn.status === 'APPROVED' && !anyBilled)),
      invoice: actor.invoicesManage && (track?.canInvoice ?? false),
      openInvoices: isAccounts(actor) || actor.readAll,
    },
    createdByYouAndPending: grn.status === 'PENDING_APPROVAL' && grn.createdById === actor.userId,
  };
}

function audit(transaction: DataStore, tenantId: string, actor: ReceiptsActor, grn: GrnRecord, action: string, meta: RequestMeta, extra: Record<string, string> = {}) {
  return auditWrite(transaction, { tenantId, actorUserId: actor.userId, action, entityType: 'grn', entityId: grn.id, code: grn.code, meta, extra });
}

// ---------- reads ----------

export async function getGrn(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string) {
  ensureStoresReader(actor);
  return present(store, tenantId, actor, await requireGrn(store, tenantId, actor, id));
}

export async function listGrns(store: DataStore, tenantId: string, actor: ReceiptsActor, query: GrnListInput) {
  ensureStoresReader(actor);
  const projectIds = await visibleProjectIds(store, tenantId, actor);
  const result = await store.grns.list(tenantId, { ...query, projectIds });
  const [pos, projects, vendors] = await Promise.all([
    store.purchaseOrders.findManyByIds(tenantId, [...new Set(result.items.map((item) => item.poId))]),
    projectBriefs(store, tenantId, result.items.map((item) => item.projectId)),
    vendorBriefs(store, tenantId, result.items.map((item) => item.vendorId)),
  ]);
  const poMap = new Map(pos.map((po) => [po.id, po]));
  const [lines, tracks] = await Promise.all([store.grns.listLines(tenantId, result.items.map((item) => item.id)), trackPos(store, tenantId, actor, pos)]);
  return {
    grns: result.items.map((item) => {
      const own = lines.filter((line) => line.grnId === item.id);
      const po = poMap.get(item.poId);
      return {
        id: item.id,
        code: item.code,
        status: item.status,
        receiptDate: item.receiptDate,
        deliveryNote: item.deliveryNote,
        inspectionStatus: item.inspectionStatus,
        returnStatus: item.returnStatus,
        hasDiscrepancy: Boolean(item.discrepancy),
        po: po ? poBrief(po) : null,
        project: projects.get(item.projectId) ?? null,
        vendor: vendors.get(item.vendorId) ?? null,
        lineCount: own.length,
        rejectedQty: sumQuantity(own.map((line) => line.rejectedQty)),
        acceptedValue: sumMoney(own.map(lineValue)),
        billing: tracks.get(item.poId)?.grns.find((grn) => grn.id === item.id)?.billing ?? 'NONE',
        createdAt: item.createdAt.toISOString(),
      };
    }),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

/** Per PO line: ordered, accepted, awaiting approval, rejected, balance and billed. Plus the PO's GRNs and invoices. */
export async function poReceipts(store: DataStore, tenantId: string, actor: ReceiptsActor, poId: string) {
  ensure(actor.grnManage || actor.grnApprove || actor.procurement || actor.readAll || actor.invoicesManage || actor.invoicesVerify || actor.invoicesException || actor.paymentsManage || actor.paymentsApprove, 'You do not have access to deliveries.');
  const po = await requirePo(store, tenantId, poId);
  await ensureProjectVisible(store, tenantId, actor, po.projectId);
  const [poLines, receivedRows, tracks] = await Promise.all([
    store.purchaseOrders.listLines(tenantId, [po.id]),
    store.grns.receivedLines(tenantId, [po.id]),
    trackPos(store, tenantId, actor, [po]),
  ]);
  const track = tracks.get(po.id)!;
  const received = receivedByLine(receivedRows);
  const approvedGrnIds = track.grns.filter((grn) => grn.status === 'APPROVED').map((grn) => grn.id);
  const [billed, grnLines] = await Promise.all([store.invoices.billedLines(tenantId, approvedGrnIds), store.grns.listLines(tenantId, approvedGrnIds)]);
  const indentLineOfGrnLine = new Map(grnLines.map((line) => [line.id, line.indentLineId]));
  const billedByIndentLine = new Map<string, string>();
  for (const row of billed) {
    const indentLineId = indentLineOfGrnLine.get(row.grnLineId);
    if (indentLineId) {
      billedByIndentLine.set(indentLineId, sumQuantity([billedByIndentLine.get(indentLineId) ?? '0', row.quantity]));
    }
  }
  const lines = poLines.map((line) => {
    const totals = received.get(lineKey(po.id, line.indentLineId));
    const accepted = totals?.accepted ?? '0.000';
    const balance = subtractQuantity(line.quantity, accepted);
    const billedQty = billedByIndentLine.get(line.indentLineId) ?? '0.000';
    const toInvoice = subtractQuantity(accepted, billedQty);
    return {
      id: line.id,
      indentLineId: line.indentLineId,
      description: line.description,
      uom: line.uom,
      orderedQty: line.quantity,
      acceptedQty: accepted,
      pendingQty: totals?.pendingAccepted ?? '0.000',
      rejectedQty: totals?.rejected ?? '0.000',
      balanceQty: Number(balance) > 0 ? balance : '0.000',
      billedQty,
      toInvoiceQty: Number(toInvoice) > 0 ? toInvoice : '0.000',
      rate: line.rate,
      taxPercent: line.taxPercent,
    };
  });
  const fullyReceived = lines.every((line) => Number(line.balanceQty) === 0);
  const anyReceived = lines.some((line) => Number(line.acceptedQty) > 0);
  return {
    po: { ...poBrief(po), projectId: po.projectId, vendorId: po.vendorId, total: po.total, deliveryDate: po.deliveryDate },
    receiptStatus: fullyReceived ? 'RECEIVED' : anyReceived ? 'PARTIAL' : 'NOT_RECEIVED',
    lines,
    ...track,
    can: {
      receive: po.status === 'RELEASED' && actor.grnManage && !fullyReceived,
      invoice: actor.invoicesManage && track.grns.some((grn) => grn.canInvoice),
      openInvoices: isAccounts(actor) || actor.readAll,
    },
  };
}

/** Released purchase orders with quantity still to be received. */
export async function expectedDeliveries(store: DataStore, tenantId: string, actor: ReceiptsActor) {
  ensureStoresReader(actor);
  const projectIds = await visibleProjectIds(store, tenantId, actor);
  const released = (await loadAll((page, pageSize) => store.purchaseOrders.list(tenantId, { q: null, status: 'RELEASED', projectId: null, vendorId: null, rfqId: null, page, pageSize }))).filter(
    (po) => !projectIds || projectIds.includes(po.projectId),
  );
  const [poLines, receivedRows, projects, vendors] = await Promise.all([
    store.purchaseOrders.listLines(tenantId, released.map((po) => po.id)),
    store.grns.receivedLines(tenantId, released.map((po) => po.id)),
    projectBriefs(store, tenantId, released.map((po) => po.projectId)),
    vendorBriefs(store, tenantId, released.map((po) => po.vendorId)),
  ]);
  const received = receivedByLine(receivedRows);
  const today = localToday();
  const rows = released.flatMap((po) => {
    const lines = poLines
      .filter((line) => line.poId === po.id)
      .map((line) => {
        const totals = received.get(lineKey(po.id, line.indentLineId));
        const balance = subtractQuantity(line.quantity, sumQuantity([totals?.accepted ?? '0', totals?.pendingAccepted ?? '0']));
        return { description: line.description, uom: line.uom, orderedQty: line.quantity, acceptedQty: totals?.accepted ?? '0.000', balanceQty: Number(balance) > 0 ? balance : '0.000' };
      });
    const open = lines.filter((line) => Number(line.balanceQty) > 0);
    if (open.length === 0) {
      return [];
    }
    return [
      {
        po: poBrief(po),
        project: projects.get(po.projectId) ?? null,
        vendor: vendors.get(po.vendorId) ?? null,
        deliveryDate: po.deliveryDate,
        overdue: po.deliveryDate < today,
        partlyReceived: lines.some((line) => Number(line.acceptedQty) > 0),
        lines: open,
      },
    ];
  });
  return { deliveries: rows.sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate)), canReceive: actor.grnManage };
}

export async function storesSummary(store: DataStore, tenantId: string, actor: ReceiptsActor) {
  ensureStoresReader(actor);
  const projectIds = await visibleProjectIds(store, tenantId, actor);
  const [counts, deliveries, pending] = await Promise.all([
    store.grns.statusCounts(tenantId, projectIds),
    expectedDeliveries(store, tenantId, actor),
    actor.grnApprove ? store.grns.list(tenantId, { q: null, status: 'PENDING_APPROVAL', projectId: null, projectIds, poId: null, page: 1, pageSize: 100 }) : null,
  ]);
  const rules = await loadReceiptRules(store, tenantId);
  return {
    grns: counts,
    expected: deliveries.deliveries.length,
    overdue: deliveries.deliveries.filter((row) => row.overdue).length,
    awaitingMyApproval: pending ? pending.items.filter((grn) => grn.createdById !== actor.userId).length : 0,
    rules,
  };
}

/** BOQ quantity against ordered, accepted and rejected, per BOQ item (and non-BOQ material) of a project. */
export async function materialStatus(store: DataStore, tenantId: string, actor: ReceiptsActor, projectId: string) {
  ensureStoresReader(actor);
  await ensureProjectVisible(store, tenantId, actor, projectId);
  const project = await store.projects.findById(tenantId, projectId);
  if (!project) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project was not found.');
  }
  const versions = await store.boq.listVersions(tenantId, projectId);
  const current = [...versions].reverse().find((version) => version.status === 'APPROVED');
  const [items, boqLines, pos] = await Promise.all([
    store.boq.listItems(tenantId, projectId),
    current ? store.boq.listLines(tenantId, [current.id]) : Promise.resolve([]),
    loadAll((page, pageSize) => store.purchaseOrders.list(tenantId, { q: null, status: null, projectId, vendorId: null, rfqId: null, page, pageSize })),
  ]);
  const livePos = pos.filter((po) => po.status !== 'CANCELLED');
  const [poLines, receivedRows] = await Promise.all([
    store.purchaseOrders.listLines(tenantId, livePos.map((po) => po.id)),
    store.grns.receivedLines(tenantId, livePos.map((po) => po.id)),
  ]);
  const received = receivedByLine(receivedRows);
  type Row = { key: string; itemNo: number | null; description: string; uom: string; boqQty: string | null; orderedQty: string; acceptedQty: string; pendingQty: string; rejectedQty: string };
  const rows = new Map<string, Row>();
  const itemNo = new Map(items.map((item) => [item.id, item.itemNo]));
  for (const line of boqLines) {
    rows.set(line.itemId, {
      key: line.itemId,
      itemNo: itemNo.get(line.itemId) ?? null,
      description: line.description,
      uom: line.uom,
      boqQty: line.quantity,
      orderedQty: '0.000',
      acceptedQty: '0.000',
      pendingQty: '0.000',
      rejectedQty: '0.000',
    });
  }
  for (const line of poLines) {
    const key = line.boqItemId ?? `material:${line.materialId}:${line.description}`;
    const row = rows.get(key) ?? {
      key,
      itemNo: line.boqItemId ? (itemNo.get(line.boqItemId) ?? null) : null,
      description: line.description,
      uom: line.uom,
      boqQty: null,
      orderedQty: '0.000',
      acceptedQty: '0.000',
      pendingQty: '0.000',
      rejectedQty: '0.000',
    };
    const totals = received.get(lineKey(line.poId, line.indentLineId));
    row.orderedQty = sumQuantity([row.orderedQty, line.quantity]);
    row.acceptedQty = sumQuantity([row.acceptedQty, totals?.accepted ?? '0']);
    row.pendingQty = sumQuantity([row.pendingQty, totals?.pendingAccepted ?? '0']);
    row.rejectedQty = sumQuantity([row.rejectedQty, totals?.rejected ?? '0']);
    rows.set(key, row);
  }
  return {
    project: { id: project.id, code: project.code, name: project.name },
    boqVersion: current ? { id: current.id, versionNumber: current.versionNumber } : null,
    rows: [...rows.values()]
      .sort((a, b) => (a.itemNo ?? 1e9) - (b.itemNo ?? 1e9) || a.description.localeCompare(b.description))
      .map((row) => {
        const toReceive = subtractQuantity(row.orderedQty, row.acceptedQty);
        return {
          ...row,
          nonBoq: row.boqQty === null,
          toReceiveQty: Number(toReceive) > 0 ? toReceive : '0.000',
          boqBalanceQty: row.boqQty === null ? null : subtractQuantity(row.boqQty, row.acceptedQty),
        };
      }),
  };
}

// ---------- commands ----------

function headerOf(input: GrnUpdateInput) {
  return {
    receiptDate: input.receiptDate,
    deliveryNote: input.deliveryNote,
    deliveryNoteDate: input.deliveryNoteDate,
    vehicleNo: input.vehicleNo,
    inspectionStatus: input.inspectionStatus,
    remarks: input.remarks,
  };
}

function checkDates(input: GrnUpdateInput) {
  const today = localToday();
  if (input.receiptDate > today) {
    throw new AppError(422, 'RECEIPT_DATE_FUTURE', 'The receipt date cannot be in the future.');
  }
  if (input.deliveryNoteDate && input.deliveryNoteDate > input.receiptDate) {
    throw new AppError(422, 'DELIVERY_NOTE_DATE', 'The delivery note date cannot be after the receipt date.');
  }
}

export async function createGrn(store: DataStore, tenantId: string, actor: ReceiptsActor, input: GrnInput, meta: RequestMeta) {
  ensure(actor.grnManage, 'Only stores or site users who record deliveries can create a GRN.');
  const po = await requirePo(store, tenantId, input.poId);
  await ensureProjectVisible(store, tenantId, actor, po.projectId);
  if (po.status !== 'RELEASED') {
    throw new AppError(409, 'PO_NOT_RELEASED', 'Material can be received only against a released purchase order.');
  }
  checkDates(input);
  const rules = await loadReceiptRules(store, tenantId);
  const lines = await buildLines(store, tenantId, po, input.lines, null, rules);
  const year = Number(localToday().slice(0, 4));
  const grn = await store.transaction(async (transaction) => {
    const sequence = await transaction.sequences.next(tenantId, 'GRN', year);
    const created = await transaction.grns.insert(
      {
        tenantId,
        projectId: po.projectId,
        poId: po.id,
        poRevision: po.revision,
        vendorId: po.vendorId,
        code: await documentCode(transaction, tenantId, 'GRN', year, sequence),
        ...headerOf(input),
        status: 'DRAFT',
        discrepancy: null,
        returnStatus: 'NONE',
        returnRemarks: null,
        decisionRemarks: null,
        submittedAt: null,
        approvedAt: null,
        decidedById: null,
        createdById: actor.userId,
      },
      lines,
    );
    await audit(transaction, tenantId, actor, created, 'grn.created', meta, { po: po.code });
    return created;
  });
  if (input.submit) {
    return submitGrn(store, tenantId, actor, grn.id, meta);
  }
  return present(store, tenantId, actor, grn);
}

export async function updateGrn(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, input: GrnUpdateInput, meta: RequestMeta) {
  ensure(actor.grnManage, 'Only stores or site users who record deliveries can edit a GRN.');
  const grn = await requireGrn(store, tenantId, actor, id);
  if (grn.status !== 'DRAFT') {
    throw new AppError(409, 'GRN_LOCKED', 'Only a draft GRN can be edited.');
  }
  const po = await requirePo(store, tenantId, grn.poId);
  checkDates(input);
  const lines = await buildLines(store, tenantId, po, input.lines, grn.id, await loadReceiptRules(store, tenantId));
  await store.transaction(async (transaction) => {
    await transaction.grns.replaceLines(tenantId, id, lines);
    const updated = await transaction.grns.update(tenantId, id, headerOf(input));
    await audit(transaction, tenantId, actor, updated ?? grn, 'grn.updated', meta);
  });
  if (input.submit) {
    return submitGrn(store, tenantId, actor, id, meta);
  }
  return present(store, tenantId, actor, await requireGrn(store, tenantId, actor, id));
}

/** A clean GRN is approved on submission; one with short, excess, rejected or inspection findings waits for an approver. */
export async function submitGrn(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, meta: RequestMeta) {
  ensure(actor.grnManage, 'Only stores or site users who record deliveries can submit a GRN.');
  const grn = await requireGrn(store, tenantId, actor, id);
  if (grn.status !== 'DRAFT') {
    throw new AppError(409, 'GRN_NOT_DRAFT', 'Only a draft GRN can be submitted.');
  }
  if (grn.inspectionStatus === 'PENDING') {
    throw new AppError(422, 'INSPECTION_PENDING', 'Record the inspection result before submitting the GRN.');
  }
  const po = await requirePo(store, tenantId, grn.poId);
  if (po.status !== 'RELEASED') {
    throw new AppError(409, 'PO_NOT_RELEASED', 'The purchase order is no longer released (it may be under revision).');
  }
  const current = await store.grns.listLines(tenantId, [id]);
  const rules = await loadReceiptRules(store, tenantId);
  // Re-check against today's PO and other GRNs.
  const lines = await buildLines(
    store,
    tenantId,
    po,
    current.map((line) => ({
      indentLineId: line.indentLineId,
      challanQty: line.challanQty,
      receivedQty: line.receivedQty,
      acceptedQty: line.acceptedQty,
      rejectionReason: line.rejectionReason,
    })),
    id,
    rules,
  );
  const findings = await findDiscrepancies(store, tenantId, po, id, lines, grn.inspectionStatus);
  const clean = findings.length === 0;
  const hasRejected = lines.some((line) => Number(line.rejectedQty) > 0);
  const now = new Date();
  await store.transaction(async (transaction) => {
    await transaction.grns.replaceLines(tenantId, id, lines);
    const updated = await transaction.grns.update(tenantId, id, {
      status: clean ? 'APPROVED' : 'PENDING_APPROVAL',
      discrepancy: clean ? null : findings.join('\n'),
      submittedAt: now,
      ...(clean ? { approvedAt: now, decisionRemarks: 'No discrepancy: accepted on submission.', returnStatus: hasRejected ? 'PENDING' : 'NONE' } : {}),
    });
    await audit(transaction, tenantId, actor, updated ?? grn, clean ? 'grn.approved' : 'grn.submitted', meta, { findings: String(findings.length) });
  });
  return present(store, tenantId, actor, await requireGrn(store, tenantId, actor, id));
}

export async function decideGrn(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, input: GrnDecisionInput, meta: RequestMeta) {
  ensure(actor.grnApprove, 'Only an authorised approver can decide a GRN discrepancy.');
  const grn = await requireGrn(store, tenantId, actor, id);
  if (grn.status !== 'PENDING_APPROVAL') {
    throw new AppError(409, 'GRN_NOT_PENDING', 'This GRN is not waiting for approval.');
  }
  if (grn.createdById === actor.userId) {
    throw new AppError(403, 'SAME_PERSON', 'The person who recorded a GRN cannot approve it.');
  }
  const lines = await store.grns.listLines(tenantId, [id]);
  if (input.decision === 'APPROVE') {
    const po = await requirePo(store, tenantId, grn.poId);
    await buildLines(
      store,
      tenantId,
      po,
      lines.map((line) => ({ indentLineId: line.indentLineId, challanQty: line.challanQty, receivedQty: line.receivedQty, acceptedQty: line.acceptedQty, rejectionReason: line.rejectionReason })),
      id,
      await loadReceiptRules(store, tenantId),
    );
  }
  const approve = input.decision === 'APPROVE';
  await store.transaction(async (transaction) => {
    const updated = await transaction.grns.update(tenantId, id, {
      status: approve ? 'APPROVED' : 'REJECTED',
      decidedById: actor.userId,
      decisionRemarks: input.remarks,
      ...(approve ? { approvedAt: new Date(), returnStatus: lines.some((line) => Number(line.rejectedQty) > 0) ? 'PENDING' : 'NONE' } : {}),
    });
    await audit(transaction, tenantId, actor, updated ?? grn, approve ? 'grn.approved' : 'grn.rejected', meta, { remarks: input.remarks ?? '' });
  });
  return present(store, tenantId, actor, await requireGrn(store, tenantId, actor, id));
}

/** Tracks rejected material going back to the vendor and its replacement. */
export async function updateGrnReturn(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, input: GrnReturnInput, meta: RequestMeta) {
  ensure(actor.grnManage, 'Only stores or site users can update a return.');
  const grn = await requireGrn(store, tenantId, actor, id);
  const lines = await store.grns.listLines(tenantId, [id]);
  if (grn.status !== 'APPROVED' || !lines.some((line) => Number(line.rejectedQty) > 0)) {
    throw new AppError(409, 'NOTHING_TO_RETURN', 'This GRN has no rejected material to return.');
  }
  await store.transaction(async (transaction) => {
    const updated = await transaction.grns.update(tenantId, id, { returnStatus: input.returnStatus, returnRemarks: input.remarks });
    await audit(transaction, tenantId, actor, updated ?? grn, 'grn.return_updated', meta, { returnStatus: input.returnStatus });
  });
  return present(store, tenantId, actor, await requireGrn(store, tenantId, actor, id));
}

export async function cancelGrn(store: DataStore, tenantId: string, actor: ReceiptsActor, id: string, reason: string, meta: RequestMeta) {
  ensure(actor.grnManage, 'Only stores or site users can cancel a GRN.');
  const grn = await requireGrn(store, tenantId, actor, id);
  if (grn.status === 'CANCELLED' || grn.status === 'REJECTED') {
    throw new AppError(409, 'GRN_CLOSED', 'This GRN is already closed.');
  }
  if (grn.status === 'APPROVED' && (await store.invoices.billedLines(tenantId, [id])).length > 0) {
    throw new AppError(409, 'GRN_INVOICED', 'This GRN is on a supplier invoice. Reject or cancel the invoice first.');
  }
  await store.transaction(async (transaction) => {
    const updated = await transaction.grns.update(tenantId, id, { status: 'CANCELLED', decisionRemarks: reason });
    await audit(transaction, tenantId, actor, updated ?? grn, 'grn.cancelled', meta, { reason });
  });
  return present(store, tenantId, actor, await requireGrn(store, tenantId, actor, id));
}

export { lineValue as grnLineValue };
