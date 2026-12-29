import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { ApprovalStage, ApprovalStepRecord } from '../../../shared/types/indents.js';
import type { PoLineDraft, PoLineRecord, PurchaseOrderRecord } from '../../../shared/types/procurement.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { compareQuantity, normalizeQuantity, sumMoney, sumQuantity } from '../../../shared/utils/decimal.js';
import { loadPeople, localToday, maybePerson, personOf } from '../../../shared/utils/people.js';
import { cancelRoute, decideStep, pendingStep, startRoute, type RouteStage } from '../../approvals/services/approval-engine.js';
import type { PoDecisionInput, PoListInput, PoUpdateInput } from '../validators/procurement.schema.js';
import {
  assertWithinIndent,
  auditWrite,
  describePoRules,
  ensure,
  ensureManager,
  ensureReader,
  loadPoRules,
  parsePoRules,
  priceLine,
  rateVariancePct,
  type PoRules,
  type ProcurementActor,
} from './procurement-shared.js';
import { chargesFromTotals, chargeTotals, listCharges, replaceCharges } from './po-charges.js';
import type { PoChargeRecord } from '../../../shared/types/office.js';

export const PO_ENTITY = 'PO';

const STAGE_LABELS: Record<ApprovalStage, string> = {
  PROJECT_MANAGER: 'Project Manager',
  PROJECT_HEAD: 'Project Head',
  DIRECTOR: 'Director',
  MD: 'MD',
  PURCHASE_APPROVER: 'Purchase approver',
};

const inr = (value: number) => `₹${value.toLocaleString('en-IN')}`;

export function displayCode(po: Pick<PurchaseOrderRecord, 'code' | 'revision'>): string {
  return po.revision > 0 ? `${po.code} R${po.revision}` : po.code;
}

/** Approval route by value (delegation of authority) and rate against the BOQ. */
export function poRoute(total: string, lines: ReadonlyArray<Pick<PoLineDraft, 'rate' | 'boqRate' | 'boqItemId' | 'description'>>, rules: PoRules): RouteStage[] {
  const value = Number(total);
  const route: RouteStage[] = [{ stage: 'PURCHASE_APPROVER', reason: `Purchase approval (authority up to ${inr(rules.approverLimit)})` }];
  const aboveBoq = lines.filter((line) => {
    if (!line.boqItemId) {
      return false;
    }
    const pct = rateVariancePct(line.rate, line.boqRate);
    return pct !== null && pct > rules.rateVariance;
  });
  const directorWhy = [
    value > rules.approverLimit ? `value above ${inr(rules.approverLimit)}` : null,
    aboveBoq.length > 0 ? `rate above BOQ by more than ${rules.rateVariance}% on ${aboveBoq.length} line${aboveBoq.length === 1 ? '' : 's'}` : null,
  ].filter(Boolean);
  if (directorWhy.length > 0) {
    route.push({ stage: 'DIRECTOR', reason: `Director approval (${directorWhy.join('; ')})` });
  }
  if (value > rules.mdLimit) {
    route.push({ stage: 'MD', reason: `MD approval (value above ${inr(rules.mdLimit)})` });
  }
  return route;
}

function canDecideStep(step: ApprovalStepRecord | undefined, po: PurchaseOrderRecord, actor: ProcurementActor): boolean {
  if (!step || po.createdById === actor.userId) {
    return false;
  }
  switch (step.stage) {
    case 'PURCHASE_APPROVER':
      return actor.approver;
    case 'DIRECTOR':
      return actor.director;
    case 'MD':
      return actor.md;
    default:
      return false;
  }
}

/** Quantity accepted or awaiting approval on GRNs, per indent line of a PO. */
async function receivedQuantities(store: DataStore, tenantId: string, poId: string) {
  const totals = new Map<string, string>();
  for (const row of await store.grns.receivedLines(tenantId, [poId])) {
    totals.set(row.indentLineId, sumQuantity([totals.get(row.indentLineId) ?? '0', row.acceptedQty]));
  }
  return totals;
}

/** A revised PO cannot order less than has already been received against it. */
async function assertNotBelowReceived(store: DataStore, tenantId: string, poId: string, lines: ReadonlyArray<Pick<PoLineDraft, 'indentLineId' | 'quantity' | 'description' | 'uom'>>) {
  const received = await receivedQuantities(store, tenantId, poId);
  for (const line of lines) {
    const taken = received.get(line.indentLineId);
    if (taken && compareQuantity(line.quantity, taken) < 0) {
      throw new AppError(409, 'QUANTITY_BELOW_RECEIVED', `${line.description}: ${Number(taken)} ${line.uom} has already been received, so the order cannot be less than that.`);
    }
  }
}

async function requirePo(store: DataStore, tenantId: string, id: string) {
  const po = await store.purchaseOrders.findById(tenantId, id);
  if (!po) {
    throw new AppError(404, 'PO_NOT_FOUND', 'Purchase order was not found.');
  }
  return po;
}

function totals(lines: readonly PoLineDraft[], freight: string, otherCharges: string) {
  const subtotal = sumMoney(lines.map((line) => line.amount));
  const taxAmount = sumMoney(lines.map((line) => line.taxAmount));
  return { subtotal, taxAmount, total: sumMoney([subtotal, taxAmount, freight, otherCharges]) };
}

async function present(store: DataStore, tenantId: string, actor: ProcurementActor, po: PurchaseOrderRecord) {
  ensureReader(actor);
  const [lines, steps, revisions, project, vendor, rfq, rulesNow, received, charges, company] = await Promise.all([
    store.purchaseOrders.listLines(tenantId, [po.id]),
    store.approvals.listForEntity(tenantId, PO_ENTITY, po.id),
    store.purchaseOrders.listRevisions(tenantId, po.id),
    store.projects.findById(tenantId, po.projectId),
    store.vendors.findById(tenantId, po.vendorId),
    po.rfqId ? store.rfqs.findById(tenantId, po.rfqId) : Promise.resolve(null),
    loadPoRules(store, tenantId),
    receivedQuantities(store, tenantId, po.id),
    listCharges(store, tenantId, po.id),
    store.tenants.findById(tenantId),
  ]);
  const indents = new Map((await store.indents.findManyByIds(tenantId, [...new Set(lines.map((line) => line.indentId))])).map((item) => [item.id, item]));
  const materials = new Map((await store.materials.findManyByIds(tenantId, [...new Set(lines.map((line) => line.materialId))])).map((item) => [item.id, item]));
  const people = await loadPeople(store, [po.createdById, po.releasedById, ...steps.map((step) => step.decidedById), ...revisions.map((item) => item.createdById)]);
  const draft = po.status === 'DRAFT';
  const rules = draft ? rulesNow : parsePoRules(po.rulesSnapshot);
  const current = pendingStep(steps, po.round);
  const route = draft ? poRoute(po.total, lines, rulesNow) : [];

  return {
    po: {
      id: po.id,
      code: po.code,
      displayCode: displayCode(po),
      revision: po.revision,
      status: po.status,
      deliveryLocation: po.deliveryLocation,
      deliveryDate: po.deliveryDate,
      paymentTerms: po.paymentTerms,
      otherTerms: po.otherTerms,
      freight: po.freight,
      otherCharges: po.otherCharges,
      subtotal: po.subtotal,
      taxAmount: po.taxAmount,
      total: po.total,
      round: po.round,
      revisionReason: po.revisionReason,
      directReason: po.directReason,
      closingRemarks: po.closingRemarks,
      submittedAt: po.submittedAt?.toISOString() ?? null,
      approvedAt: po.approvedAt?.toISOString() ?? null,
      releasedAt: po.releasedAt?.toISOString() ?? null,
      releasedBy: maybePerson(people, po.releasedById),
      createdBy: personOf(people, po.createdById),
      createdAt: po.createdAt.toISOString(),
    },
    project: project ? { id: project.id, code: project.code, name: project.name } : null,
    vendor: vendor
      ? { id: vendor.id, code: vendor.code, name: vendor.tradeName ?? vendor.legalName, legalName: vendor.legalName, gstin: vendor.gstin, status: vendor.status, address: [vendor.addressLine1, vendor.addressLine2, vendor.city, vendor.state, vendor.postalCode].filter(Boolean).join(', ') || null, contact: [vendor.contactPerson, vendor.phone].filter(Boolean).join(', ') || null }
      : null,
    company: {
      name: company?.name ?? '',
      address: company ? [company.address.line1, company.address.line2, company.address.city, company.address.state, company.address.postalCode].filter(Boolean).join(', ') || null : null,
      registrationNumber: company?.registrationNumber ?? null,
      contact: [company?.phone, company?.email].filter(Boolean).join(', ') || null,
    },
    rfq: rfq ? { id: rfq.id, code: rfq.code } : null,
    rules,
    charges: charges.map((charge) => ({ id: charge.id, type: charge.type, description: charge.description, amount: charge.amount })),
    lines: lines.map((line) => {
      const material = materials.get(line.materialId);
      const variance = line.boqItemId ? rateVariancePct(line.rate, line.boqRate) : null;
      return {
        id: line.id,
        indent: indents.get(line.indentId) ? { id: line.indentId, code: indents.get(line.indentId)!.code } : null,
        material: material ? { id: material.id, code: material.code } : null,
        boqItemId: line.boqItemId,
        description: line.description,
        uom: line.uom,
        quantity: line.quantity,
        rate: line.rate,
        taxPercent: line.taxPercent,
        amount: line.amount,
        taxAmount: line.taxAmount,
        total: line.total,
        boqRate: line.boqRate,
        rateVariancePct: variance,
        aboveBoq: variance !== null && variance > rules.rateVariance,
        receivedQty: received.get(line.indentLineId) ?? '0.000',
      };
    }),
    check: { route: route.map((step) => ({ stage: step.stage, label: STAGE_LABELS[step.stage], reason: step.reason })) },
    approvals: steps.map((step) => ({
      id: step.id,
      round: step.round,
      sequence: step.sequence,
      stage: step.stage,
      label: STAGE_LABELS[step.stage],
      status: step.status,
      reason: step.reason,
      decidedBy: maybePerson(people, step.decidedById),
      decidedAt: step.decidedAt?.toISOString() ?? null,
      remarks: step.remarks,
    })),
    currentStage: current ? { stage: current.stage, label: STAGE_LABELS[current.stage], reason: current.reason } : null,
    revisions: revisions.map((item) => {
      let total: string | null = null;
      try {
        total = (JSON.parse(item.snapshot) as { po?: { total?: string } }).po?.total ?? null;
      } catch {
        total = null;
      }
      return { id: item.id, revision: item.revision, reason: item.reason, total, createdBy: personOf(people, item.createdById), createdAt: item.createdAt.toISOString() };
    }),
    can: {
      edit: draft && actor.manage,
      submit: draft && actor.manage,
      decide: po.status === 'PENDING_APPROVAL' && canDecideStep(current, po, actor),
      release: po.status === 'APPROVED' && actor.manage,
      revise: (po.status === 'APPROVED' || po.status === 'RELEASED') && actor.manage,
      cancel: po.status !== 'CANCELLED' && actor.manage && received.size === 0,
    },
    hasReceipts: received.size > 0,
    createdByYouAndPending: po.status === 'PENDING_APPROVAL' && po.createdById === actor.userId,
  };
}

function audit(transaction: DataStore, tenantId: string, actor: ProcurementActor, po: PurchaseOrderRecord, action: string, meta: RequestMeta, extra: Record<string, string> = {}) {
  return auditWrite(transaction, { tenantId, actorUserId: actor.userId, action, entityType: 'purchase_order', entityId: po.id, code: displayCode(po), meta, extra });
}

// ---------- reads ----------

export async function getPurchaseOrder(store: DataStore, tenantId: string, actor: ProcurementActor, id: string) {
  ensureReader(actor);
  return present(store, tenantId, actor, await requirePo(store, tenantId, id));
}

export async function listPurchaseOrders(store: DataStore, tenantId: string, actor: ProcurementActor, query: PoListInput) {
  ensureReader(actor);
  const result = await store.purchaseOrders.list(tenantId, query);
  const projects = new Map((await store.projects.findManyByIds(tenantId, [...new Set(result.items.map((item) => item.projectId))])).map((item) => [item.id, item]));
  const vendors = new Map(
    (await Promise.all([...new Set(result.items.map((item) => item.vendorId))].map((vendorId) => store.vendors.findById(tenantId, vendorId)))).flatMap((vendor) =>
      vendor ? [[vendor.id, vendor] as const] : [],
    ),
  );
  const waiting = new Map<string, string>();
  for (const item of result.items.filter((row) => row.status === 'PENDING_APPROVAL')) {
    const step = pendingStep(await store.approvals.listForEntity(tenantId, PO_ENTITY, item.id), item.round);
    if (step) {
      waiting.set(item.id, STAGE_LABELS[step.stage]);
    }
  }
  return {
    purchaseOrders: result.items.map((item) => {
      const project = projects.get(item.projectId);
      const vendor = vendors.get(item.vendorId);
      return {
        id: item.id,
        code: item.code,
        displayCode: displayCode(item),
        revision: item.revision,
        status: item.status,
        project: project ? { id: project.id, code: project.code, name: project.name } : null,
        vendor: vendor ? { id: vendor.id, code: vendor.code, name: vendor.tradeName ?? vendor.legalName } : null,
        deliveryDate: item.deliveryDate,
        total: item.total,
        waitingFor: waiting.get(item.id) ?? null,
        createdAt: item.createdAt.toISOString(),
      };
    }),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

/** Purchase orders waiting at a stage this user may decide. */
export async function poApprovalQueue(store: DataStore, tenantId: string, actor: ProcurementActor) {
  const pending = await store.approvals.listPending(tenantId, PO_ENTITY);
  if (pending.length === 0) {
    return { purchaseOrders: [] };
  }
  const pos = new Map((await store.purchaseOrders.findManyByIds(tenantId, pending.map((step) => step.entityId))).map((item) => [item.id, item]));
  const rows = pending.flatMap((step) => {
    const po = pos.get(step.entityId);
    return po && po.status === 'PENDING_APPROVAL' && step.round === po.round && canDecideStep(step, po, actor) ? [{ po, step }] : [];
  });
  const vendors = new Map(
    (await Promise.all([...new Set(rows.map((row) => row.po.vendorId))].map((vendorId) => store.vendors.findById(tenantId, vendorId)))).flatMap((vendor) =>
      vendor ? [[vendor.id, vendor] as const] : [],
    ),
  );
  const projects = new Map((await store.projects.findManyByIds(tenantId, [...new Set(rows.map((row) => row.po.projectId))])).map((item) => [item.id, item]));
  return {
    purchaseOrders: rows.map(({ po, step }) => ({
      id: po.id,
      displayCode: displayCode(po),
      project: projects.get(po.projectId) ? { id: po.projectId, code: projects.get(po.projectId)!.code } : null,
      vendor: vendors.get(po.vendorId) ? { id: po.vendorId, name: vendors.get(po.vendorId)!.tradeName ?? vendors.get(po.vendorId)!.legalName } : null,
      total: po.total,
      stage: step.stage,
      stageLabel: STAGE_LABELS[step.stage],
      reason: step.reason,
      waitingSince: po.submittedAt?.toISOString() ?? po.updatedAt.toISOString(),
    })),
  };
}

export async function procurementSummary(store: DataStore, tenantId: string, actor: ProcurementActor) {
  ensureReader(actor);
  const [review, rfqCounts, poCounts, queue, rules] = await Promise.all([
    store.indents.list(tenantId, { q: null, status: 'APPROVED', projectId: null, projectIds: null, procurementStatus: 'PENDING', page: 1, pageSize: 1 }),
    store.rfqs.statusCounts(tenantId),
    store.purchaseOrders.statusCounts(tenantId),
    poApprovalQueue(store, tenantId, actor),
    loadPoRules(store, tenantId),
  ]);
  return { reviewPending: review.total, rfqs: rfqCounts, purchaseOrders: poCounts, awaitingMyApproval: queue.purchaseOrders.length, rules };
}

// ---------- commands ----------

export async function updatePurchaseOrder(store: DataStore, tenantId: string, actor: ProcurementActor, id: string, input: PoUpdateInput, meta: RequestMeta) {
  ensureManager(actor);
  const po = await requirePo(store, tenantId, id);
  if (po.status !== 'DRAFT') {
    throw new AppError(409, 'PO_LOCKED', 'Only a draft purchase order can be edited. Revise it to make changes.');
  }
  const today = localToday();
  if (input.deliveryDate < today) {
    throw new AppError(422, 'DELIVERY_DATE_PAST', 'The delivery date cannot be in the past.');
  }
  const current = new Map((await store.purchaseOrders.listLines(tenantId, [id])).map((line) => [line.id, line]));
  const seen = new Set<string>();
  const lines: PoLineDraft[] = input.lines.map((entry, index) => {
    const line = current.get(entry.id);
    if (!line) {
      throw new AppError(422, 'PO_LINE_INVALID', 'A line does not belong to this purchase order.');
    }
    if (seen.has(line.id)) {
      throw new AppError(422, 'PO_LINE_DUPLICATE', `${line.description} appears twice.`);
    }
    seen.add(line.id);
    const quantity = normalizeQuantity(entry.quantity);
    const { id: _id, poId: _poId, ...rest } = line;
    return { ...rest, sortOrder: index + 1, quantity, ...priceLine(quantity, entry.rate, entry.taxPercent) };
  });
  await assertWithinIndent(store, tenantId, lines, id);
  await assertNotBelowReceived(store, tenantId, id, lines);
  const charges = input.charges ?? chargesFromTotals(input.freight, input.otherCharges);
  const { freight, otherCharges } = chargeTotals(charges);
  await store.transaction(async (transaction) => {
    await transaction.purchaseOrders.replaceLines(tenantId, id, lines);
    await replaceCharges(transaction, tenantId, id, charges);
    const updated = await transaction.purchaseOrders.update(tenantId, id, {
      deliveryLocation: input.deliveryLocation,
      deliveryDate: input.deliveryDate,
      paymentTerms: input.paymentTerms,
      otherTerms: input.otherTerms,
      freight,
      otherCharges,
      ...totals(lines, freight, otherCharges),
    });
    await audit(transaction, tenantId, actor, updated ?? po, 'purchase_order.updated', meta, { total: updated?.total ?? po.total });
  });
  return present(store, tenantId, actor, await requirePo(store, tenantId, id));
}

async function assertVendorApproved(store: DataStore, tenantId: string, vendorId: string) {
  const vendor = await store.vendors.findById(tenantId, vendorId);
  if (!vendor || vendor.status !== 'APPROVED') {
    throw new AppError(409, 'VENDOR_NOT_APPROVED', `${vendor?.legalName ?? 'The vendor'} is not an approved vendor.`);
  }
}

export async function submitPurchaseOrder(store: DataStore, tenantId: string, actor: ProcurementActor, id: string, meta: RequestMeta) {
  ensureManager(actor);
  const po = await requirePo(store, tenantId, id);
  if (po.status !== 'DRAFT') {
    throw new AppError(409, 'PO_NOT_DRAFT', 'Only a draft purchase order can be submitted.');
  }
  const lines = await store.purchaseOrders.listLines(tenantId, [id]);
  await assertWithinIndent(store, tenantId, lines, id);
  await assertNotBelowReceived(store, tenantId, id, lines);
  await assertVendorApproved(store, tenantId, po.vendorId);
  const rules = await loadPoRules(store, tenantId);
  const route = poRoute(po.total, lines, rules);
  const round = po.round + 1;
  await store.transaction(async (transaction) => {
    const updated = await transaction.purchaseOrders.update(tenantId, id, {
      status: 'PENDING_APPROVAL',
      round,
      submittedAt: new Date(),
      rulesSnapshot: describePoRules(rules),
      closingRemarks: null,
    });
    await startRoute(transaction, { tenantId, entityType: PO_ENTITY, entityId: id, round, stages: route });
    await audit(transaction, tenantId, actor, updated ?? po, 'purchase_order.submitted', meta, {
      round: String(round),
      total: po.total,
      route: route.map((step) => step.stage).join(' > '),
    });
  });
  return present(store, tenantId, actor, await requirePo(store, tenantId, id));
}

export async function decidePurchaseOrder(store: DataStore, tenantId: string, actor: ProcurementActor, id: string, input: PoDecisionInput, meta: RequestMeta) {
  const po = await requirePo(store, tenantId, id);
  if (po.status !== 'PENDING_APPROVAL') {
    throw new AppError(409, 'PO_NOT_PENDING', 'This purchase order is not waiting for approval.');
  }
  const steps = await store.approvals.listForEntity(tenantId, PO_ENTITY, id);
  const step = pendingStep(steps, po.round);
  if (!step) {
    throw new AppError(409, 'NO_PENDING_STEP', 'There is no open approval step.');
  }
  if (po.createdById === actor.userId) {
    throw new AppError(403, 'SAME_PERSON', 'The person who raised a purchase order cannot approve it.');
  }
  ensure(canDecideStep(step, po, actor), `This purchase order is waiting for the ${STAGE_LABELS[step.stage]}.`);
  await store.transaction(async (transaction) => {
    const outcome = await decideStep(transaction, { tenantId, steps, step, decision: input.decision, actorUserId: actor.userId, remarks: input.remarks });
    const updated = await transaction.purchaseOrders.update(tenantId, id, {
      ...(outcome === 'APPROVED' ? { status: 'APPROVED' as const, approvedAt: new Date() } : {}),
      ...(outcome === 'SENT_BACK' ? { status: 'DRAFT' as const, closingRemarks: input.remarks } : {}),
      // Rejection closes the PO; its quantities go back to the open indent lines.
      ...(outcome === 'REJECTED' ? { status: 'CANCELLED' as const, closingRemarks: input.remarks } : {}),
    });
    await audit(
      transaction,
      tenantId,
      actor,
      updated ?? po,
      input.decision === 'APPROVE' ? (outcome === 'APPROVED' ? 'purchase_order.approved' : 'purchase_order.stage_approved') : input.decision === 'SEND_BACK' ? 'purchase_order.sent_back' : 'purchase_order.rejected',
      meta,
      { stage: step.stage, remarks: input.remarks ?? '' },
    );
  });
  return present(store, tenantId, actor, await requirePo(store, tenantId, id));
}

export async function releasePurchaseOrder(store: DataStore, tenantId: string, actor: ProcurementActor, id: string, meta: RequestMeta) {
  ensureManager(actor);
  const po = await requirePo(store, tenantId, id);
  if (po.status !== 'APPROVED') {
    throw new AppError(409, 'PO_NOT_APPROVED', 'A purchase order can be released only after it is approved.');
  }
  await assertWithinIndent(store, tenantId, await store.purchaseOrders.listLines(tenantId, [id]), id);
  await store.transaction(async (transaction) => {
    const updated = await transaction.purchaseOrders.update(tenantId, id, { status: 'RELEASED', releasedAt: new Date(), releasedById: actor.userId });
    await audit(transaction, tenantId, actor, updated ?? po, 'purchase_order.released', meta, { total: po.total });
  });
  return present(store, tenantId, actor, await requirePo(store, tenantId, id));
}

function snapshotOf(po: PurchaseOrderRecord, lines: readonly PoLineRecord[], charges: readonly PoChargeRecord[]): string {
  return JSON.stringify({
    po: {
      code: po.code,
      revision: po.revision,
      status: po.status,
      deliveryLocation: po.deliveryLocation,
      deliveryDate: po.deliveryDate,
      paymentTerms: po.paymentTerms,
      otherTerms: po.otherTerms,
      freight: po.freight,
      otherCharges: po.otherCharges,
      subtotal: po.subtotal,
      taxAmount: po.taxAmount,
      total: po.total,
      approvedAt: po.approvedAt?.toISOString() ?? null,
      releasedAt: po.releasedAt?.toISOString() ?? null,
    },
    lines: lines.map(({ id: _id, poId: _poId, ...line }) => line),
    charges: charges.map(({ type, description, amount }) => ({ type, description, amount })),
  });
}

/** Keeps a snapshot of the current version, then reopens the PO as a draft of the next revision. */
export async function revisePurchaseOrder(store: DataStore, tenantId: string, actor: ProcurementActor, id: string, reason: string, meta: RequestMeta) {
  ensureManager(actor);
  const po = await requirePo(store, tenantId, id);
  if (po.status !== 'APPROVED' && po.status !== 'RELEASED') {
    throw new AppError(409, 'PO_NOT_REVISABLE', 'Only an approved or released purchase order can be revised.');
  }
  const [lines, charges] = await Promise.all([store.purchaseOrders.listLines(tenantId, [id]), listCharges(store, tenantId, id)]);
  await store.transaction(async (transaction) => {
    await transaction.purchaseOrders.addRevision({ tenantId, poId: id, revision: po.revision, snapshot: snapshotOf(po, lines, charges), reason, createdById: actor.userId });
    const updated = await transaction.purchaseOrders.update(tenantId, id, {
      status: 'DRAFT',
      revision: po.revision + 1,
      revisionReason: reason,
      approvedAt: null,
      releasedAt: null,
      releasedById: null,
      closingRemarks: null,
    });
    await audit(transaction, tenantId, actor, updated ?? po, 'purchase_order.revised', meta, { reason, from: String(po.revision) });
  });
  return present(store, tenantId, actor, await requirePo(store, tenantId, id));
}

export async function cancelPurchaseOrder(store: DataStore, tenantId: string, actor: ProcurementActor, id: string, reason: string, meta: RequestMeta) {
  ensureManager(actor);
  const po = await requirePo(store, tenantId, id);
  if (po.status === 'CANCELLED') {
    throw new AppError(409, 'PO_CLOSED', 'This purchase order is already cancelled.');
  }
  if ((await receivedQuantities(store, tenantId, id)).size > 0) {
    throw new AppError(409, 'PO_HAS_RECEIPTS', 'Material has been received against this purchase order, so it cannot be cancelled. Revise it instead.');
  }
  const steps = await store.approvals.listForEntity(tenantId, PO_ENTITY, id);
  await store.transaction(async (transaction) => {
    await cancelRoute(transaction, tenantId, steps, po.round);
    const updated = await transaction.purchaseOrders.update(tenantId, id, { status: 'CANCELLED', closingRemarks: reason });
    await audit(transaction, tenantId, actor, updated ?? po, 'purchase_order.cancelled', meta, { reason });
  });
  return present(store, tenantId, actor, await requirePo(store, tenantId, id));
}
