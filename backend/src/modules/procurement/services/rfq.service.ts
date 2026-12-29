import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { IndentRecord } from '../../../shared/types/indents.js';
import type { PoLineDraft, RfqQuoteRecord, RfqVendorRecord } from '../../../shared/types/procurement.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { compareQuantity, normalizeMoney, subtractQuantity, sumMoney } from '../../../shared/utils/decimal.js';
import { loadPeople, localToday, personOf } from '../../../shared/utils/people.js';
import { documentCode } from '../../opportunities/services/bd-shared.js';
import type { AwardInput, QuoteInput, ReviewInput, RfqInput, RfqListInput } from '../validators/procurement.schema.js';
import {
  assertWithinIndent,
  auditWrite,
  ensureManager,
  ensureReader,
  isExpired,
  orderedQuantities,
  priceLine,
  quoteExpiry,
  type ProcurementActor,
} from './procurement-shared.js';
import { chargesFromTotals, replaceCharges } from './po-charges.js';

const OPEN_RFQ = new Set(['DRAFT', 'ISSUED']);

async function requireIndent(store: DataStore, tenantId: string, id: string) {
  const indent = await store.indents.findById(tenantId, id);
  if (!indent) {
    throw new AppError(404, 'INDENT_NOT_FOUND', 'Indent was not found.');
  }
  return indent;
}

async function projectBriefs(store: DataStore, tenantId: string, ids: readonly string[]) {
  const projects = await store.projects.findManyByIds(tenantId, [...new Set(ids)]);
  return new Map(projects.map((project) => [project.id, { id: project.id, code: project.code, name: project.name }]));
}

// ---------- procurement review of approved indents ----------

export async function reviewQueue(store: DataStore, tenantId: string, actor: ProcurementActor, status: 'PENDING' | 'ACCEPTED' | null) {
  ensureReader(actor);
  const result = await store.indents.list(tenantId, {
    q: null,
    status: 'APPROVED',
    projectId: null,
    projectIds: null,
    procurementStatus: status ?? 'PENDING',
    page: 1,
    pageSize: 100,
  });
  const projects = await projectBriefs(store, tenantId, result.items.map((item) => item.projectId));
  const people = await loadPeople(store, result.items.flatMap((item) => [item.raisedById, item.procurementById]));
  const lines = await store.indents.listLines(tenantId, result.items.map((item) => item.id));
  return {
    indents: result.items.map((item) => ({
      id: item.id,
      code: item.code,
      project: projects.get(item.projectId) ?? null,
      purpose: item.purpose,
      requiredBy: item.requiredBy,
      deliveryLocation: item.deliveryLocation,
      estimatedValue: item.estimatedValue,
      varianceFlag: item.varianceFlag,
      lineCount: lines.filter((line) => line.indentId === item.id).length,
      approvedAt: item.decidedAt?.toISOString() ?? null,
      procurementStatus: item.procurementStatus,
      procurementAt: item.procurementAt?.toISOString() ?? null,
      procurementBy: item.procurementById ? personOf(people, item.procurementById) : null,
      raisedBy: personOf(people, item.raisedById),
    })),
  };
}

export async function reviewIndent(store: DataStore, tenantId: string, actor: ProcurementActor, id: string, input: ReviewInput, meta: RequestMeta) {
  ensureManager(actor);
  const indent = await requireIndent(store, tenantId, id);
  if (indent.status !== 'APPROVED' || indent.procurementStatus !== 'PENDING') {
    throw new AppError(409, 'INDENT_NOT_IN_REVIEW', 'This indent is not waiting for procurement review.');
  }
  const now = new Date();
  const stamp = { procurementRemarks: input.remarks, procurementById: actor.userId, procurementAt: now };
  await store.transaction(async (transaction) => {
    if (input.decision === 'ACCEPT') {
      await transaction.indents.update(tenantId, id, { ...stamp, procurementStatus: 'ACCEPTED' });
    } else if (input.decision === 'SEND_BACK') {
      // Back to the project team as a draft; its quantities stop counting against the BOQ until approved again.
      await transaction.indents.update(tenantId, id, {
        ...stamp,
        procurementStatus: 'SENT_BACK',
        status: 'DRAFT',
        closingRemarks: `Sent back by purchase: ${input.remarks ?? ''}`,
      });
    } else {
      await transaction.indents.update(tenantId, id, {
        ...stamp,
        procurementStatus: 'REJECTED',
        status: 'REJECTED',
        decidedAt: now,
        closingRemarks: `Rejected by purchase: ${input.remarks ?? ''}`,
      });
    }
    await auditWrite(transaction, {
      tenantId,
      actorUserId: actor.userId,
      action: input.decision === 'ACCEPT' ? 'indent.procurement_accepted' : input.decision === 'SEND_BACK' ? 'indent.procurement_sent_back' : 'indent.procurement_rejected',
      entityType: 'indent',
      entityId: id,
      code: indent.code,
      meta,
      extra: { remarks: input.remarks ?? '' },
    });
  });
  const updated = await requireIndent(store, tenantId, id);
  return { id: updated.id, code: updated.code, status: updated.status, procurementStatus: updated.procurementStatus };
}

// ---------- indent lines still to be bought ----------

type OpenLine = {
  indentLineId: string;
  indent: { id: string; code: string; requiredBy: string; deliveryLocation: string };
  project: { id: string; code: string; name: string } | null;
  boqItemId: string | null;
  material: { id: string; code: string } | null;
  description: string;
  uom: string;
  quantity: string;
  ordered: string;
  balance: string;
  rate: string;
  onRfq: { id: string; code: string } | null;
};

async function acceptedIndents(store: DataStore, tenantId: string, projectId: string | null): Promise<IndentRecord[]> {
  const result = await store.indents.list(tenantId, {
    q: null,
    status: 'APPROVED',
    projectId,
    projectIds: null,
    procurementStatus: 'ACCEPTED',
    page: 1,
    pageSize: 100,
  });
  return result.items;
}

async function computeOpenLines(store: DataStore, tenantId: string, projectId: string | null): Promise<OpenLine[]> {
  const indents = await acceptedIndents(store, tenantId, projectId);
  const byId = new Map(indents.map((item) => [item.id, item]));
  const lines = await store.indents.listLines(tenantId, indents.map((item) => item.id));
  const ids = lines.map((line) => line.id);
  const [ordered, uses, projects, materials] = await Promise.all([
    orderedQuantities(store, tenantId, ids, null),
    store.rfqs.linesForIndentLines(tenantId, ids),
    projectBriefs(store, tenantId, indents.map((item) => item.projectId)),
    store.materials.findManyByIds(tenantId, [...new Set(lines.map((line) => line.materialId))]),
  ]);
  const materialMap = new Map(materials.map((item) => [item.id, item]));
  const openUse = new Map(uses.filter((use) => OPEN_RFQ.has(use.rfqStatus)).map((use) => [use.indentLineId, { id: use.rfqId, code: use.rfqCode }]));
  return lines.flatMap((line) => {
    const indent = byId.get(line.indentId);
    const done = ordered.get(line.id) ?? '0.000';
    const balance = subtractQuantity(line.quantity, done);
    if (!indent || compareQuantity(balance, '0') <= 0) {
      return [];
    }
    const material = materialMap.get(line.materialId);
    return [
      {
        indentLineId: line.id,
        indent: { id: indent.id, code: indent.code, requiredBy: indent.requiredBy, deliveryLocation: indent.deliveryLocation },
        project: projects.get(indent.projectId) ?? null,
        boqItemId: line.boqItemId,
        material: material ? { id: material.id, code: material.code } : null,
        description: line.description,
        uom: line.uom,
        quantity: line.quantity,
        ordered: done,
        balance,
        rate: line.rate,
        onRfq: openUse.get(line.id) ?? null,
      },
    ];
  });
}

export async function openLines(store: DataStore, tenantId: string, actor: ProcurementActor, projectId: string | null) {
  ensureReader(actor);
  return { lines: await computeOpenLines(store, tenantId, projectId) };
}

// ---------- RFQ ----------

async function requireRfq(store: DataStore, tenantId: string, id: string) {
  const rfq = await store.rfqs.findById(tenantId, id);
  if (!rfq) {
    throw new AppError(404, 'RFQ_NOT_FOUND', 'RFQ was not found.');
  }
  return rfq;
}

function evaluateVendor(row: RfqVendorRecord, quotes: readonly RfqQuoteRecord[], lineCount: number) {
  const mine = quotes.filter((quote) => quote.rfqVendorId === row.id);
  const subtotal = sumMoney(mine.map((quote) => quote.amount));
  const tax = sumMoney(mine.map((quote) => quote.taxAmount));
  const expiry = quoteExpiry(row.quoteDate, row.validityDays);
  return {
    quoted: mine.length,
    complete: row.status === 'QUOTED' && mine.length === lineCount,
    subtotal,
    taxAmount: tax,
    total: sumMoney([subtotal, tax, row.freight, row.otherCharges]),
    validUntil: expiry,
    expired: isExpired(expiry),
  };
}

export async function getRfq(store: DataStore, tenantId: string, actor: ProcurementActor, id: string) {
  ensureReader(actor);
  const rfq = await requireRfq(store, tenantId, id);
  const [lines, rows, quotes, project, pos] = await Promise.all([
    store.rfqs.listLines(tenantId, id),
    store.rfqs.listVendors(tenantId, id),
    store.rfqs.listQuotes(tenantId, id),
    store.projects.findById(tenantId, rfq.projectId),
    store.purchaseOrders.list(tenantId, { q: null, status: null, projectId: null, vendorId: null, rfqId: id, page: 1, pageSize: 100 }),
  ]);
  const vendorRecords = await Promise.all(rows.map((row) => store.vendors.findById(tenantId, row.vendorId)));
  const vendors = new Map(vendorRecords.flatMap((vendor) => (vendor ? [[vendor.id, vendor] as const] : [])));
  const indents = new Map((await store.indents.findManyByIds(tenantId, [...new Set(lines.map((line) => line.indentId))])).map((item) => [item.id, item]));
  const materials = new Map((await store.materials.findManyByIds(tenantId, [...new Set(lines.map((line) => line.materialId))])).map((item) => [item.id, item]));
  const people = await loadPeople(store, [rfq.createdById]);
  const evaluations = new Map(rows.map((row) => [row.id, evaluateVendor(row, quotes, lines.length)]));
  const complete = rows.filter((row) => evaluations.get(row.id)?.complete);
  const overallL1 = complete.length > 0 ? complete.reduce((best, row) => (Number(evaluations.get(row.id)!.total) < Number(evaluations.get(best.id)!.total) ? row : best)) : null;
  const vendorBrief = (vendorId: string) => {
    const vendor = vendors.get(vendorId);
    return vendor ? { id: vendor.id, code: vendor.code, name: vendor.tradeName ?? vendor.legalName, status: vendor.status } : { id: vendorId, code: '', name: 'Unknown vendor', status: 'BLOCKED' };
  };
  const issued = rfq.status === 'ISSUED';

  return {
    rfq: {
      id: rfq.id,
      code: rfq.code,
      title: rfq.title,
      status: rfq.status,
      dueDate: rfq.dueDate,
      notes: rfq.notes,
      issuedAt: rfq.issuedAt?.toISOString() ?? null,
      awardedAt: rfq.awardedAt?.toISOString() ?? null,
      createdBy: personOf(people, rfq.createdById),
      createdAt: rfq.createdAt.toISOString(),
    },
    project: project ? { id: project.id, code: project.code, name: project.name } : null,
    vendors: rows.map((row) => ({
      id: row.id,
      vendor: vendorBrief(row.vendorId),
      status: row.status,
      quoteRef: row.quoteRef,
      quoteDate: row.quoteDate,
      freight: row.freight,
      otherCharges: row.otherCharges,
      deliveryDays: row.deliveryDays,
      paymentTerms: row.paymentTerms,
      validityDays: row.validityDays,
      remarks: row.remarks,
      evaluation: evaluations.get(row.id)!,
      isL1: overallL1?.id === row.id,
    })),
    lines: lines.map((line) => {
      const lineQuotes = quotes.filter((quote) => quote.rfqLineId === line.id && rows.find((row) => row.id === quote.rfqVendorId)?.status === 'QUOTED');
      const l1 = lineQuotes.length > 0 ? lineQuotes.reduce((best, quote) => (Number(quote.total) < Number(best.total) ? quote : best)) : null;
      const material = materials.get(line.materialId);
      return {
        id: line.id,
        indent: indents.get(line.indentId) ? { id: line.indentId, code: indents.get(line.indentId)!.code } : null,
        material: material ? { id: material.id, code: material.code } : null,
        description: line.description,
        uom: line.uom,
        quantity: line.quantity,
        boqRate: line.boqRate,
        quotes: lineQuotes.map((quote) => ({
          rfqVendorId: quote.rfqVendorId,
          rate: quote.rate,
          taxPercent: quote.taxPercent,
          amount: quote.amount,
          total: quote.total,
          isL1: quote.id === l1?.id,
        })),
        l1RfqVendorId: l1?.rfqVendorId ?? null,
        awardedRfqVendorId: line.awardedVendorId ? (rows.find((row) => row.vendorId === line.awardedVendorId)?.id ?? null) : null,
        justification: line.justification,
      };
    }),
    purchaseOrders: pos.items.map((po) => ({ id: po.id, code: po.code, revision: po.revision, status: po.status, vendor: vendorBrief(po.vendorId), total: po.total })),
    can: {
      quote: issued && actor.manage,
      award: issued && actor.manage && quotes.length > 0,
      cancel: issued && actor.manage,
    },
  };
}

export async function listRfqs(store: DataStore, tenantId: string, actor: ProcurementActor, query: RfqListInput) {
  ensureReader(actor);
  const result = await store.rfqs.list(tenantId, query);
  const projects = await projectBriefs(store, tenantId, result.items.map((item) => item.projectId));
  const rows = await Promise.all(
    result.items.map(async (item) => {
      const [lines, vendors] = await Promise.all([store.rfqs.listLines(tenantId, item.id), store.rfqs.listVendors(tenantId, item.id)]);
      return { item, lines: lines.length, invited: vendors.length, quoted: vendors.filter((row) => row.status === 'QUOTED').length };
    }),
  );
  return {
    rfqs: rows.map(({ item, lines, invited, quoted }) => ({
      id: item.id,
      code: item.code,
      title: item.title,
      status: item.status,
      project: projects.get(item.projectId) ?? null,
      dueDate: item.dueDate,
      lineCount: lines,
      invited,
      quoted,
      createdAt: item.createdAt.toISOString(),
    })),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

export async function createRfq(store: DataStore, tenantId: string, actor: ProcurementActor, input: RfqInput, meta: RequestMeta) {
  ensureManager(actor);
  const project = await store.projects.findById(tenantId, input.projectId);
  if (!project) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project was not found.');
  }
  if (project.status !== 'ACTIVE') {
    throw new AppError(409, 'PROJECT_NOT_ACTIVE', 'RFQs can be raised only for an active project.');
  }
  if (input.dueDate < localToday()) {
    throw new AppError(422, 'DUE_DATE_PAST', 'The quotation due date cannot be in the past.');
  }
  const available = new Map((await computeOpenLines(store, tenantId, project.id)).map((line) => [line.indentLineId, line]));
  const lineIds = [...new Set(input.indentLineIds)];
  const chosen = lineIds.map((lineId) => {
    const line = available.get(lineId);
    if (!line) {
      throw new AppError(409, 'LINE_NOT_AVAILABLE', 'One of the chosen lines is not an open line of an accepted indent on this project.');
    }
    if (line.onRfq) {
      throw new AppError(409, 'LINE_ON_RFQ', `${line.description} is already out for quotation on ${line.onRfq.code}.`);
    }
    return line;
  });
  const vendorIds = [...new Set(input.vendorIds)];
  for (const vendorId of vendorIds) {
    const vendor = await store.vendors.findById(tenantId, vendorId);
    if (!vendor) {
      throw new AppError(404, 'VENDOR_NOT_FOUND', 'Vendor was not found.');
    }
    if (vendor.status !== 'APPROVED') {
      throw new AppError(409, 'VENDOR_NOT_APPROVED', `${vendor.legalName} is not an approved vendor.`);
    }
  }
  const year = Number(localToday().slice(0, 4));
  const rfq = await store.transaction(async (transaction) => {
    const sequence = await transaction.sequences.next(tenantId, 'RFQ', year);
    const created = await transaction.rfqs.insert(
      {
        tenantId,
        projectId: project.id,
        code: await documentCode(transaction, tenantId, 'RFQ', year, sequence),
        title: input.title,
        dueDate: input.dueDate,
        notes: input.notes,
        status: 'ISSUED',
        issuedAt: new Date(),
        awardedAt: null,
        createdById: actor.userId,
      },
      chosen.map((line, index) => ({
        sortOrder: index + 1,
        indentLineId: line.indentLineId,
        indentId: line.indent.id,
        boqItemId: line.boqItemId,
        materialId: line.material?.id ?? '',
        description: line.description,
        uom: line.uom,
        quantity: line.balance,
        boqRate: line.rate,
      })),
      vendorIds,
    );
    await auditWrite(transaction, {
      tenantId,
      actorUserId: actor.userId,
      action: 'rfq.issued',
      entityType: 'rfq',
      entityId: created.id,
      code: created.code,
      meta,
      extra: { lines: String(chosen.length), vendors: String(vendorIds.length) },
    });
    return created;
  });
  return getRfq(store, tenantId, actor, rfq.id);
}

export async function recordQuote(
  store: DataStore,
  tenantId: string,
  actor: ProcurementActor,
  rfqId: string,
  rfqVendorId: string,
  input: QuoteInput,
  meta: RequestMeta,
) {
  ensureManager(actor);
  const rfq = await requireRfq(store, tenantId, rfqId);
  if (rfq.status !== 'ISSUED') {
    throw new AppError(409, 'RFQ_CLOSED', 'Quotations can be recorded only while the RFQ is open.');
  }
  const [rows, lines] = await Promise.all([store.rfqs.listVendors(tenantId, rfqId), store.rfqs.listLines(tenantId, rfqId)]);
  const row = rows.find((item) => item.id === rfqVendorId);
  if (!row) {
    throw new AppError(404, 'RFQ_VENDOR_NOT_FOUND', 'That vendor is not invited on this RFQ.');
  }
  const lineMap = new Map(lines.map((line) => [line.id, line]));
  const seen = new Set<string>();
  const quotes = input.declined
    ? []
    : input.lines.map((entry) => {
        const line = lineMap.get(entry.rfqLineId);
        if (!line) {
          throw new AppError(422, 'RFQ_LINE_INVALID', 'A quoted line does not belong to this RFQ.');
        }
        if (seen.has(line.id)) {
          throw new AppError(422, 'RFQ_LINE_DUPLICATE', `${line.description} is quoted twice.`);
        }
        seen.add(line.id);
        return { rfqLineId: line.id, ...priceLine(line.quantity, entry.rate, entry.taxPercent) };
      });
  await store.transaction(async (transaction) => {
    await transaction.rfqs.replaceQuotes(tenantId, row.id, quotes);
    await transaction.rfqs.updateVendor(tenantId, row.id, {
      status: input.declined ? 'DECLINED' : 'QUOTED',
      quoteRef: input.quoteRef,
      quoteDate: input.quoteDate,
      freight: input.declined ? '0.00' : normalizeMoney(input.freight),
      otherCharges: input.declined ? '0.00' : normalizeMoney(input.otherCharges),
      deliveryDays: input.deliveryDays,
      paymentTerms: input.paymentTerms,
      validityDays: input.validityDays,
      remarks: input.remarks,
    });
    await auditWrite(transaction, {
      tenantId,
      actorUserId: actor.userId,
      action: input.declined ? 'rfq.vendor_declined' : 'rfq.quote_recorded',
      entityType: 'rfq',
      entityId: rfq.id,
      code: rfq.code,
      meta,
      extra: { vendorId: row.vendorId, lines: String(quotes.length) },
    });
  });
  return getRfq(store, tenantId, actor, rfqId);
}

export async function cancelRfq(store: DataStore, tenantId: string, actor: ProcurementActor, id: string, reason: string, meta: RequestMeta) {
  ensureManager(actor);
  const rfq = await requireRfq(store, tenantId, id);
  if (rfq.status !== 'ISSUED' && rfq.status !== 'DRAFT') {
    throw new AppError(409, 'RFQ_CLOSED', 'This RFQ is already closed.');
  }
  await store.transaction(async (transaction) => {
    await transaction.rfqs.update(tenantId, id, { status: 'CANCELLED', notes: [rfq.notes, `Cancelled: ${reason}`].filter(Boolean).join('\n') });
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'rfq.cancelled', entityType: 'rfq', entityId: id, code: rfq.code, meta, extra: { reason } });
  });
  return getRfq(store, tenantId, actor, id);
}

/**
 * Awards lines to vendors and raises one draft PO per vendor.
 * Choosing anyone but the lowest quote on a line needs a justification.
 */
export async function awardRfq(store: DataStore, tenantId: string, actor: ProcurementActor, id: string, input: AwardInput, meta: RequestMeta) {
  ensureManager(actor);
  const rfq = await requireRfq(store, tenantId, id);
  if (rfq.status !== 'ISSUED') {
    throw new AppError(409, 'RFQ_CLOSED', 'Only an open RFQ can be awarded.');
  }
  const detail = await getRfq(store, tenantId, actor, id);
  const [rows, lines, quotes] = await Promise.all([store.rfqs.listVendors(tenantId, id), store.rfqs.listLines(tenantId, id), store.rfqs.listQuotes(tenantId, id)]);
  const lineMap = new Map(lines.map((line) => [line.id, line]));
  const rowMap = new Map(rows.map((row) => [row.id, row]));
  const seen = new Set<string>();
  const today = localToday();
  if (input.deliveryDate && input.deliveryDate < today) {
    throw new AppError(422, 'DELIVERY_DATE_PAST', 'The delivery date cannot be in the past.');
  }

  const awards = input.awards.map((award) => {
    const line = lineMap.get(award.rfqLineId);
    const row = rowMap.get(award.rfqVendorId);
    if (!line || !row) {
      throw new AppError(422, 'AWARD_INVALID', 'An award refers to a line or vendor that is not on this RFQ.');
    }
    if (seen.has(line.id)) {
      throw new AppError(422, 'AWARD_DUPLICATE', `${line.description} is awarded twice.`);
    }
    seen.add(line.id);
    const quote = quotes.find((item) => item.rfqLineId === line.id && item.rfqVendorId === row.id);
    if (row.status !== 'QUOTED' || !quote) {
      throw new AppError(409, 'NOT_QUOTED', `${line.description}: that vendor has not quoted this line.`);
    }
    if (isExpired(quoteExpiry(row.quoteDate, row.validityDays))) {
      throw new AppError(409, 'QUOTE_EXPIRED', `${line.description}: that vendor's quotation has expired. Record a fresh quote first.`);
    }
    const l1 = detail.lines.find((item) => item.id === line.id)?.l1RfqVendorId;
    if (l1 !== row.id && (!award.justification || award.justification.length < 5)) {
      throw new AppError(422, 'JUSTIFICATION_REQUIRED', `${line.description}: give a justification for not choosing the lowest quote.`);
    }
    return { line, row, quote, justification: award.justification };
  });

  // Quantities may have moved since the RFQ was issued.
  await assertWithinIndent(
    store,
    tenantId,
    awards.map(({ line }) => ({ indentLineId: line.indentLineId, indentId: line.indentId, quantity: line.quantity, description: line.description })),
    null,
  );
  const byVendor = new Map<string, typeof awards>();
  for (const award of awards) {
    const vendor = await store.vendors.findById(tenantId, award.row.vendorId);
    if (!vendor || vendor.status !== 'APPROVED') {
      throw new AppError(409, 'VENDOR_NOT_APPROVED', `${vendor?.legalName ?? 'A vendor'} is no longer an approved vendor.`);
    }
    byVendor.set(award.row.id, [...(byVendor.get(award.row.id) ?? []), award]);
  }
  const indents = new Map((await store.indents.findManyByIds(tenantId, [...new Set(lines.map((line) => line.indentId))])).map((item) => [item.id, item]));
  const year = Number(today.slice(0, 4));

  const created = await store.transaction(async (transaction) => {
    const pos: { id: string; code: string }[] = [];
    for (const [rowId, group] of byVendor) {
      const row = rowMap.get(rowId)!;
      const groupIndents = [...new Set(group.map(({ line }) => line.indentId))].flatMap((indentId) => (indents.get(indentId) ? [indents.get(indentId)!] : []));
      const earliest = groupIndents.map((item) => item.requiredBy).sort()[0] ?? today;
      const poLines: PoLineDraft[] = group.map(({ line, quote }, index) => ({
        sortOrder: index + 1,
        indentLineId: line.indentLineId,
        indentId: line.indentId,
        rfqLineId: line.id,
        boqItemId: line.boqItemId,
        materialId: line.materialId,
        description: line.description,
        uom: line.uom,
        quantity: line.quantity,
        rate: quote.rate,
        taxPercent: quote.taxPercent,
        amount: quote.amount,
        taxAmount: quote.taxAmount,
        total: quote.total,
        boqRate: line.boqRate,
      }));
      const subtotal = sumMoney(poLines.map((line) => line.amount));
      const taxAmount = sumMoney(poLines.map((line) => line.taxAmount));
      const sequence = await transaction.sequences.next(tenantId, 'PO', year);
      const po = await transaction.purchaseOrders.insert(
        {
          tenantId,
          projectId: rfq.projectId,
          rfqId: rfq.id,
          directReason: null,
          vendorId: row.vendorId,
          code: await documentCode(transaction, tenantId, 'PO', year, sequence),
          deliveryLocation: groupIndents[0]?.deliveryLocation ?? 'Site',
          deliveryDate: input.deliveryDate ?? (earliest < today ? today : earliest),
          paymentTerms: row.paymentTerms,
          otherTerms: null,
          freight: row.freight,
          otherCharges: row.otherCharges,
          status: 'DRAFT',
          revision: 0,
          subtotal,
          taxAmount,
          total: sumMoney([subtotal, taxAmount, row.freight, row.otherCharges]),
          round: 0,
          rulesSnapshot: null,
          revisionReason: null,
          closingRemarks: null,
          submittedAt: null,
          approvedAt: null,
          releasedAt: null,
          releasedById: null,
          createdById: actor.userId,
        },
        poLines,
      );
      await replaceCharges(transaction, tenantId, po.id, chargesFromTotals(row.freight, row.otherCharges));
      for (const { line, justification } of group) {
        await transaction.rfqs.updateLine(tenantId, line.id, { awardedVendorId: row.vendorId, justification });
      }
      await auditWrite(transaction, {
        tenantId,
        actorUserId: actor.userId,
        action: 'purchase_order.created',
        entityType: 'purchase_order',
        entityId: po.id,
        code: po.code,
        meta,
        extra: { rfq: rfq.code, total: po.total },
      });
      pos.push({ id: po.id, code: po.code });
    }
    await transaction.rfqs.update(tenantId, id, { status: 'AWARDED', awardedAt: new Date() });
    await auditWrite(transaction, {
      tenantId,
      actorUserId: actor.userId,
      action: 'rfq.awarded',
      entityType: 'rfq',
      entityId: id,
      code: rfq.code,
      meta,
      extra: { purchaseOrders: pos.map((po) => po.code).join(', '), lines: String(awards.length) },
    });
    return pos;
  });
  return { ...(await getRfq(store, tenantId, actor, id)), created };
}
