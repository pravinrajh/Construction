import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { AppError } from '../shared/errors/app-error.js';
import type { DataStore } from '../shared/types/data-store.js';
import type {
  PoFields,
  PoLineRecord,
  PoStateFields,
  PurchaseOrderRecord,
  RfqLineRecord,
  RfqQuoteRecord,
  RfqRecord,
  RfqVendorFields,
  RfqVendorRecord,
} from '../shared/types/procurement.js';

type Db = Prisma.TransactionClient | PrismaClient;

const dateOnly = (value: string) => new Date(`${value}T00:00:00.000Z`);
const isoDate = (value: Date) => value.toISOString().slice(0, 10);
const money = (value: Prisma.Decimal) => value.toFixed(2);
const qty = (value: Prisma.Decimal) => value.toFixed(3);

function conflict(error: unknown, label: string): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw new AppError(409, 'CODE_CONFLICT', `That ${label} code is already in use.`);
  }
  throw error;
}

function toRfq(record: Prisma.RfqGetPayload<object>): RfqRecord {
  return { ...record, dueDate: isoDate(record.dueDate) };
}

function toRfqLine(record: Prisma.RfqLineGetPayload<object>): RfqLineRecord {
  return {
    id: record.id,
    rfqId: record.rfqId,
    sortOrder: record.sortOrder,
    indentLineId: record.indentLineId,
    indentId: record.indentId,
    boqItemId: record.boqItemId,
    materialId: record.materialId,
    description: record.description,
    uom: record.uom,
    quantity: qty(record.quantity),
    boqRate: money(record.boqRate),
    awardedVendorId: record.awardedVendorId,
    justification: record.justification,
  };
}

function toRfqVendor(record: Prisma.RfqVendorGetPayload<object>): RfqVendorRecord {
  return {
    id: record.id,
    rfqId: record.rfqId,
    vendorId: record.vendorId,
    status: record.status,
    quoteRef: record.quoteRef,
    quoteDate: record.quoteDate ? isoDate(record.quoteDate) : null,
    freight: money(record.freight),
    otherCharges: money(record.otherCharges),
    deliveryDays: record.deliveryDays,
    paymentTerms: record.paymentTerms,
    validityDays: record.validityDays,
    remarks: record.remarks,
  };
}

function toQuote(record: Prisma.RfqQuoteGetPayload<object>): RfqQuoteRecord {
  return {
    id: record.id,
    rfqVendorId: record.rfqVendorId,
    rfqLineId: record.rfqLineId,
    rate: money(record.rate),
    taxPercent: money(record.taxPercent),
    amount: money(record.amount),
    taxAmount: money(record.taxAmount),
    total: money(record.total),
  };
}

function vendorColumns(patch: Partial<RfqVendorFields>) {
  const { quoteDate, ...rest } = patch;
  return { ...rest, ...(quoteDate !== undefined ? { quoteDate: quoteDate === null ? null : dateOnly(quoteDate) } : {}) };
}

function toPo(record: Prisma.PurchaseOrderGetPayload<object>): PurchaseOrderRecord {
  return {
    ...record,
    deliveryDate: isoDate(record.deliveryDate),
    freight: money(record.freight),
    otherCharges: money(record.otherCharges),
    subtotal: money(record.subtotal),
    taxAmount: money(record.taxAmount),
    total: money(record.total),
  };
}

function poColumns(patch: Partial<PoFields & PoStateFields>) {
  const { deliveryDate, ...rest } = patch;
  return { ...rest, ...(deliveryDate ? { deliveryDate: dateOnly(deliveryDate) } : {}) };
}

function toPoLine(record: Prisma.PoLineGetPayload<object>): PoLineRecord {
  return {
    id: record.id,
    poId: record.poId,
    sortOrder: record.sortOrder,
    indentLineId: record.indentLineId,
    indentId: record.indentId,
    rfqLineId: record.rfqLineId,
    boqItemId: record.boqItemId,
    materialId: record.materialId,
    description: record.description,
    uom: record.uom,
    quantity: qty(record.quantity),
    rate: money(record.rate),
    taxPercent: money(record.taxPercent),
    amount: money(record.amount),
    taxAmount: money(record.taxAmount),
    total: money(record.total),
    boqRate: money(record.boqRate),
  };
}

type ProcurementStore = Pick<DataStore, 'rfqs' | 'purchaseOrders'>;

export function bindProcurementStore(db: Db): ProcurementStore {
  return {
    rfqs: {
      async insert(input, lines, vendorIds) {
        try {
          const { dueDate, ...rest } = input;
          const rfq = await db.rfq.create({ data: { ...rest, dueDate: dateOnly(dueDate) } });
          await db.rfqLine.createMany({ data: lines.map((line) => ({ ...line, tenantId: input.tenantId, rfqId: rfq.id })) });
          await db.rfqVendor.createMany({ data: vendorIds.map((vendorId) => ({ tenantId: input.tenantId, rfqId: rfq.id, vendorId })) });
          return toRfq(rfq);
        } catch (error) {
          return conflict(error, 'RFQ');
        }
      },
      async update(tenantId, id, patch) {
        const current = await db.rfq.findFirst({ where: { tenantId, id } });
        return current ? toRfq(await db.rfq.update({ where: { id }, data: patch })) : null;
      },
      async findById(tenantId, id) {
        const record = await db.rfq.findFirst({ where: { tenantId, id } });
        return record ? toRfq(record) : null;
      },
      async list(tenantId, query) {
        const where: Prisma.RfqWhereInput = {
          tenantId,
          ...(query.status ? { status: query.status } : {}),
          ...(query.projectId ? { projectId: query.projectId } : {}),
          ...(query.q
            ? { OR: [{ code: { contains: query.q } }, { title: { contains: query.q } }, { project: { code: { contains: query.q } } }] }
            : {}),
        };
        const [records, total] = await Promise.all([
          db.rfq.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
          db.rfq.count({ where }),
        ]);
        return { items: records.map(toRfq), total };
      },
      async statusCounts(tenantId) {
        const rows = await db.rfq.groupBy({ by: ['status'], where: { tenantId }, _count: { _all: true } });
        return Object.fromEntries(rows.map((row) => [row.status, row._count._all]));
      },
      async listLines(tenantId, rfqId) {
        return (await db.rfqLine.findMany({ where: { tenantId, rfqId }, orderBy: { sortOrder: 'asc' } })).map(toRfqLine);
      },
      async updateLine(tenantId, lineId, patch) {
        await db.rfqLine.updateMany({ where: { tenantId, id: lineId }, data: patch });
      },
      async listVendors(tenantId, rfqId) {
        return (await db.rfqVendor.findMany({ where: { tenantId, rfqId }, orderBy: { createdAt: 'asc' } })).map(toRfqVendor);
      },
      async updateVendor(tenantId, id, patch) {
        await db.rfqVendor.updateMany({ where: { tenantId, id }, data: vendorColumns(patch) });
      },
      async listQuotes(tenantId, rfqId) {
        return (await db.rfqQuote.findMany({ where: { tenantId, rfqLine: { rfqId } } })).map(toQuote);
      },
      async replaceQuotes(tenantId, rfqVendorId, quotes) {
        await db.rfqQuote.deleteMany({ where: { tenantId, rfqVendorId } });
        if (quotes.length > 0) {
          await db.rfqQuote.createMany({ data: quotes.map((quote) => ({ ...quote, tenantId, rfqVendorId })) });
        }
      },
      async linesForIndentLines(tenantId, indentLineIds) {
        if (indentLineIds.length === 0) {
          return [];
        }
        const records = await db.rfqLine.findMany({
          where: { tenantId, indentLineId: { in: [...indentLineIds] } },
          select: { rfqId: true, indentLineId: true, rfq: { select: { code: true, status: true } } },
        });
        return records.map((record) => ({ rfqId: record.rfqId, rfqCode: record.rfq.code, rfqStatus: record.rfq.status, indentLineId: record.indentLineId }));
      },
    },
    purchaseOrders: {
      async insert(input, lines) {
        try {
          const po = await db.purchaseOrder.create({ data: poColumns(input) as Prisma.PurchaseOrderUncheckedCreateInput });
          await db.poLine.createMany({ data: lines.map((line) => ({ ...line, tenantId: input.tenantId, poId: po.id })) });
          return toPo(po);
        } catch (error) {
          return conflict(error, 'purchase order');
        }
      },
      async update(tenantId, id, patch) {
        const current = await db.purchaseOrder.findFirst({ where: { tenantId, id } });
        return current ? toPo(await db.purchaseOrder.update({ where: { id }, data: poColumns(patch) })) : null;
      },
      async replaceLines(tenantId, poId, lines) {
        await db.poLine.deleteMany({ where: { tenantId, poId } });
        if (lines.length > 0) {
          await db.poLine.createMany({ data: lines.map((line) => ({ ...line, tenantId, poId })) });
        }
      },
      async findById(tenantId, id) {
        const record = await db.purchaseOrder.findFirst({ where: { tenantId, id } });
        return record ? toPo(record) : null;
      },
      async findManyByIds(tenantId, ids) {
        if (ids.length === 0) {
          return [];
        }
        return (await db.purchaseOrder.findMany({ where: { tenantId, id: { in: [...ids] } } })).map(toPo);
      },
      async list(tenantId, query) {
        const where: Prisma.PurchaseOrderWhereInput = {
          tenantId,
          ...(query.status ? { status: query.status } : {}),
          ...(query.projectId ? { projectId: query.projectId } : {}),
          ...(query.vendorId ? { vendorId: query.vendorId } : {}),
          ...(query.rfqId ? { rfqId: query.rfqId } : {}),
          ...(query.q
            ? {
                OR: [
                  { code: { contains: query.q } },
                  { vendor: { legalName: { contains: query.q } } },
                  { project: { code: { contains: query.q } } },
                ],
              }
            : {}),
        };
        const [records, total] = await Promise.all([
          db.purchaseOrder.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
          db.purchaseOrder.count({ where }),
        ]);
        return { items: records.map(toPo), total };
      },
      async statusCounts(tenantId) {
        const rows = await db.purchaseOrder.groupBy({ by: ['status'], where: { tenantId }, _count: { _all: true } });
        return Object.fromEntries(rows.map((row) => [row.status, row._count._all]));
      },
      async listLines(tenantId, poIds) {
        if (poIds.length === 0) {
          return [];
        }
        const records = await db.poLine.findMany({ where: { tenantId, poId: { in: [...poIds] } }, orderBy: [{ poId: 'asc' }, { sortOrder: 'asc' }] });
        return records.map(toPoLine);
      },
      async orderedLines(tenantId, indentLineIds) {
        if (indentLineIds.length === 0) {
          return [];
        }
        const records = await db.poLine.findMany({
          where: { tenantId, indentLineId: { in: [...indentLineIds] }, po: { status: { not: 'CANCELLED' } } },
          select: { poId: true, indentLineId: true, quantity: true, po: { select: { status: true } } },
        });
        return records.map((record) => ({ poId: record.poId, poStatus: record.po.status, indentLineId: record.indentLineId, quantity: qty(record.quantity) }));
      },
      async addRevision(input) {
        await db.poRevision.create({ data: input });
      },
      async listRevisions(tenantId, poId) {
        return db.poRevision.findMany({
          where: { tenantId, poId },
          orderBy: { revision: 'desc' },
          select: { id: true, poId: true, revision: true, snapshot: true, reason: true, createdById: true, createdAt: true },
        });
      },
    },
  };
}
