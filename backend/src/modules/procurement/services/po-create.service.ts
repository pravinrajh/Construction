import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { PoTemplateRecord } from '../../../shared/types/office.js';
import { PO_SETTINGS, type PoLineDraft } from '../../../shared/types/procurement.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { compareQuantity, normalizeQuantity, sumMoney } from '../../../shared/utils/decimal.js';
import { localToday } from '../../../shared/utils/people.js';
import { documentCode } from '../../opportunities/services/bd-shared.js';
import type { PoCreateInput, PoTemplateInput } from '../validators/procurement.schema.js';
import { chargeTotals, replaceCharges, type ChargeDraft } from './po-charges.js';
import { getPurchaseOrder } from './po.service.js';
import { assertWithinIndent, auditWrite, ensureManager, ensureReader, priceLine, type ProcurementActor } from './procurement-shared.js';
import { openLines } from './rfq.service.js';

const directAllowed = async (store: DataStore, tenantId: string) => (await store.tenants.findById(tenantId))?.settings[PO_SETTINGS.direct] !== 'false';

async function requireApprovedVendor(store: DataStore, tenantId: string, vendorId: string) {
  const vendor = await store.vendors.findById(tenantId, vendorId);
  if (!vendor) {
    throw new AppError(404, 'VENDOR_NOT_FOUND', 'Vendor was not found.');
  }
  if (vendor.status !== 'APPROVED') {
    throw new AppError(409, 'VENDOR_NOT_APPROVED', `${vendor.legalName} is not an approved vendor.`);
  }
  return vendor;
}

/**
 * A draft PO raised straight from accepted indent lines, without an RFQ (repeat order, rate contract, single source).
 * It keeps every other control: approved vendor, approved indent quantity, and the normal approval route.
 */
export async function createPurchaseOrder(store: DataStore, tenantId: string, actor: ProcurementActor, input: PoCreateInput, meta: RequestMeta) {
  ensureManager(actor);
  if (!(await directAllowed(store, tenantId))) {
    throw new AppError(409, 'DIRECT_PO_OFF', 'Your company requires an RFQ for every purchase order. Raise an RFQ instead.');
  }
  const vendor = await requireApprovedVendor(store, tenantId, input.vendorId);
  const today = localToday();
  if (input.deliveryDate < today) {
    throw new AppError(422, 'DELIVERY_DATE_PAST', 'The delivery date cannot be in the past.');
  }
  const open = new Map((await openLines(store, tenantId, actor, null)).lines.map((line) => [line.indentLineId, line]));
  const seen = new Set<string>();
  const projects = new Set<string>();
  const lines: PoLineDraft[] = input.lines.map((entry, index) => {
    const line = open.get(entry.indentLineId);
    if (!line || !line.project) {
      throw new AppError(409, 'LINE_NOT_AVAILABLE', 'One of the chosen lines is not an open line of an accepted indent.');
    }
    if (seen.has(line.indentLineId)) {
      throw new AppError(422, 'PO_LINE_DUPLICATE', `${line.description} appears twice.`);
    }
    if (line.onRfq) {
      throw new AppError(409, 'LINE_ON_RFQ', `${line.description} is out for quotation on ${line.onRfq.code}. Award or cancel that RFQ first.`);
    }
    const quantity = normalizeQuantity(entry.quantity);
    if (compareQuantity(quantity, line.balance) > 0) {
      throw new AppError(409, 'QUANTITY_EXCEEDS_INDENT', `${line.description}: only ${Number(line.balance)} ${line.uom} is left to order.`);
    }
    seen.add(line.indentLineId);
    projects.add(line.project.id);
    return {
      sortOrder: index + 1, indentLineId: line.indentLineId, indentId: line.indent.id, rfqLineId: null, boqItemId: line.boqItemId, materialId: line.material?.id ?? '',
      description: line.description, uom: line.uom, quantity, boqRate: line.rate, ...priceLine(quantity, entry.rate, entry.taxPercent),
    };
  });
  const projectId = [...projects][0]!;
  if (projects.size > 1) {
    throw new AppError(422, 'ONE_PROJECT', 'A purchase order covers one project. Choose lines of a single project.');
  }
  const project = await store.projects.findById(tenantId, projectId);
  if (project?.status !== 'ACTIVE') {
    throw new AppError(409, 'PROJECT_NOT_ACTIVE', 'Purchase orders can be raised only for an active project.');
  }
  await assertWithinIndent(store, tenantId, lines, null);

  const { freight, otherCharges } = chargeTotals(input.charges);
  const subtotal = sumMoney(lines.map((line) => line.amount));
  const taxAmount = sumMoney(lines.map((line) => line.taxAmount));
  const year = Number(today.slice(0, 4));
  const created = await store.transaction(async (transaction) => {
    const sequence = await transaction.sequences.next(tenantId, 'PO', year);
    const po = await transaction.purchaseOrders.insert(
      {
        tenantId, projectId, rfqId: null, vendorId: vendor.id, code: await documentCode(transaction, tenantId, 'PO', year, sequence), directReason: input.reason,
        deliveryLocation: input.deliveryLocation, deliveryDate: input.deliveryDate, paymentTerms: input.paymentTerms, otherTerms: input.otherTerms, freight, otherCharges,
        status: 'DRAFT', revision: 0, subtotal, taxAmount, total: sumMoney([subtotal, taxAmount, freight, otherCharges]), round: 0, rulesSnapshot: null, revisionReason: null,
        closingRemarks: null, submittedAt: null, approvedAt: null, releasedAt: null, releasedById: null, createdById: actor.userId,
      },
      lines,
    );
    await replaceCharges(transaction, tenantId, po.id, input.charges);
    await auditWrite(transaction, {
      tenantId, actorUserId: actor.userId, action: 'purchase_order.created', entityType: 'purchase_order', entityId: po.id, code: po.code, meta, extra: { rfq: 'none', reason: input.reason, total: po.total },
    });
    return po;
  });
  return getPurchaseOrder(store, tenantId, actor, created.id);
}

// ---------- templates ----------

/** Terms, tax and charges a purchase team uses again and again. Quantities always come from an indent. */
export async function listPoTemplates(store: DataStore, tenantId: string, actor: ProcurementActor) {
  ensureReader(actor);
  const [rows, direct] = await Promise.all([store.office.poTemplates.list(tenantId), directAllowed(store, tenantId)]);
  const vendors = new Map(
    (await Promise.all([...new Set(rows.flatMap((row) => (row.vendorId ? [row.vendorId] : [])))].map((id) => store.vendors.findById(tenantId, id)))).flatMap((vendor) => (vendor ? [[vendor.id, vendor] as const] : [])),
  );
  return {
    templates: rows
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((row) => {
        const vendor = row.vendorId ? vendors.get(row.vendorId) : undefined;
        return {
          id: row.id, name: row.name, description: row.description, vendor: vendor ? { id: vendor.id, code: vendor.code, name: vendor.tradeName ?? vendor.legalName, status: vendor.status } : null,
          deliveryLocation: row.deliveryLocation, deliveryDays: row.deliveryDays, paymentTerms: row.paymentTerms, otherTerms: row.otherTerms, taxPercent: row.taxPercent,
          charges: JSON.parse(row.charges) as ChargeDraft[], active: row.active,
        };
      }),
    directAllowed: direct,
    can: { manage: actor.manage },
  };
}

async function requireTemplate(store: DataStore, tenantId: string, id: string): Promise<PoTemplateRecord> {
  const template = await store.office.poTemplates.findById(tenantId, id);
  if (!template) {
    throw new AppError(404, 'TEMPLATE_NOT_FOUND', 'Template was not found.');
  }
  return template;
}

export async function savePoTemplate(store: DataStore, tenantId: string, actor: ProcurementActor, id: string | null, input: PoTemplateInput, meta: RequestMeta) {
  ensureManager(actor);
  if (id) {
    await requireTemplate(store, tenantId, id);
  }
  if (input.vendorId) {
    await requireApprovedVendor(store, tenantId, input.vendorId);
  }
  const same = (await store.office.poTemplates.list(tenantId)).find((row) => row.name.toLowerCase() === input.name.toLowerCase() && row.id !== id);
  if (same) {
    throw new AppError(409, 'TEMPLATE_EXISTS', `A template named "${same.name}" already exists.`);
  }
  const fields = { ...input, charges: JSON.stringify(input.charges) };
  await store.transaction(async (transaction) => {
    const saved = id ? await transaction.office.poTemplates.update(tenantId, id, fields) : await transaction.office.poTemplates.insert({ tenantId, createdById: actor.userId, ...fields });
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: id ? 'po_template.updated' : 'po_template.created', entityType: 'po_template', entityId: saved?.id ?? id!, code: input.name, meta });
  });
  return listPoTemplates(store, tenantId, actor);
}

export async function deletePoTemplate(store: DataStore, tenantId: string, actor: ProcurementActor, id: string, meta: RequestMeta) {
  ensureManager(actor);
  const template = await requireTemplate(store, tenantId, id);
  await store.transaction(async (transaction) => {
    await transaction.office.poTemplates.remove(tenantId, id);
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'po_template.deleted', entityType: 'po_template', entityId: id, code: template.name, meta });
  });
  return listPoTemplates(store, tenantId, actor);
}
