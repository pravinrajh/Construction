import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { AppError } from '../shared/errors/app-error.js';
import type { DataStore } from '../shared/types/data-store.js';
import type {
  GrnFields,
  GrnLineRecord,
  GrnRecord,
  GrnStateFields,
  InvoiceFields,
  InvoiceLineRecord,
  InvoiceRecord,
  InvoiceStateFields,
  PaymentFields,
  PaymentRecord,
  PaymentStateFields,
} from '../shared/types/receipts.js';

type Db = Prisma.TransactionClient | PrismaClient;

const dateOnly = (value: string) => new Date(`${value}T00:00:00.000Z`);
const isoDate = (value: Date) => value.toISOString().slice(0, 10);
const money = (value: Prisma.Decimal) => value.toFixed(2);
const qty = (value: Prisma.Decimal) => value.toFixed(3);

function conflict(error: unknown, label: string): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    const target = String((error.meta as { target?: unknown } | undefined)?.target ?? '');
    if (target.includes('invoice_no')) {
      throw new AppError(409, 'DUPLICATE_INVOICE', 'This vendor invoice number is already registered.');
    }
    throw new AppError(409, 'CODE_CONFLICT', `That ${label} code is already in use.`);
  }
  throw error;
}

// ---------- mapping ----------

function toGrn(record: Prisma.GrnGetPayload<object>): GrnRecord {
  return {
    ...record,
    receiptDate: isoDate(record.receiptDate),
    deliveryNoteDate: record.deliveryNoteDate ? isoDate(record.deliveryNoteDate) : null,
  };
}

function grnColumns(patch: Partial<GrnFields & GrnStateFields>) {
  const { receiptDate, deliveryNoteDate, ...rest } = patch;
  return {
    ...rest,
    ...(receiptDate ? { receiptDate: dateOnly(receiptDate) } : {}),
    ...(deliveryNoteDate !== undefined ? { deliveryNoteDate: deliveryNoteDate === null ? null : dateOnly(deliveryNoteDate) } : {}),
  };
}

function toGrnLine(record: Prisma.GrnLineGetPayload<object>): GrnLineRecord {
  return {
    id: record.id,
    grnId: record.grnId,
    sortOrder: record.sortOrder,
    indentLineId: record.indentLineId,
    boqItemId: record.boqItemId,
    materialId: record.materialId,
    description: record.description,
    uom: record.uom,
    orderedQty: qty(record.orderedQty),
    challanQty: qty(record.challanQty),
    receivedQty: qty(record.receivedQty),
    acceptedQty: qty(record.acceptedQty),
    rejectedQty: qty(record.rejectedQty),
    rate: money(record.rate),
    taxPercent: money(record.taxPercent),
    rejectionReason: record.rejectionReason,
  };
}

function toInvoice(record: Prisma.InvoiceGetPayload<object>): InvoiceRecord {
  return {
    ...record,
    invoiceDate: isoDate(record.invoiceDate),
    dueDate: isoDate(record.dueDate),
    subtotal: money(record.subtotal),
    taxAmount: money(record.taxAmount),
    freight: money(record.freight),
    otherCharges: money(record.otherCharges),
    total: money(record.total),
  };
}

function invoiceColumns(patch: Partial<InvoiceFields & InvoiceStateFields>) {
  const { invoiceDate, dueDate, ...rest } = patch;
  return { ...rest, ...(invoiceDate ? { invoiceDate: dateOnly(invoiceDate) } : {}), ...(dueDate ? { dueDate: dateOnly(dueDate) } : {}) };
}

function toInvoiceLine(record: Prisma.InvoiceLineGetPayload<object>): InvoiceLineRecord {
  return {
    id: record.id,
    invoiceId: record.invoiceId,
    sortOrder: record.sortOrder,
    grnId: record.grnId,
    grnLineId: record.grnLineId,
    indentLineId: record.indentLineId,
    description: record.description,
    uom: record.uom,
    quantity: qty(record.quantity),
    rate: money(record.rate),
    taxPercent: money(record.taxPercent),
    amount: money(record.amount),
    taxAmount: money(record.taxAmount),
    total: money(record.total),
    poRate: money(record.poRate),
    poTaxPercent: money(record.poTaxPercent),
  };
}

function toPayment(record: Prisma.PaymentGetPayload<object>): PaymentRecord {
  return {
    ...record,
    amount: money(record.amount),
    plannedDate: isoDate(record.plannedDate),
    paidDate: record.paidDate ? isoDate(record.paidDate) : null,
  };
}

function paymentColumns(patch: Partial<PaymentFields & PaymentStateFields>) {
  const { plannedDate, paidDate, ...rest } = patch;
  return {
    ...rest,
    ...(plannedDate ? { plannedDate: dateOnly(plannedDate) } : {}),
    ...(paidDate !== undefined ? { paidDate: paidDate === null ? null : dateOnly(paidDate) } : {}),
  };
}

const page = (query: { page: number; pageSize: number }) => ({ skip: (query.page - 1) * query.pageSize, take: query.pageSize });

type ReceiptsStore = Pick<DataStore, 'grns' | 'invoices' | 'payments'>;

export function bindReceiptsStore(db: Db): ReceiptsStore {
  return {
    grns: {
      async insert(input, lines) {
        try {
          const grn = await db.grn.create({ data: grnColumns(input) as Prisma.GrnUncheckedCreateInput });
          await db.grnLine.createMany({ data: lines.map((line) => ({ ...line, tenantId: input.tenantId, grnId: grn.id })) });
          return toGrn(grn);
        } catch (error) {
          return conflict(error, 'GRN');
        }
      },
      async update(tenantId, id, patch) {
        const current = await db.grn.findFirst({ where: { tenantId, id } });
        return current ? toGrn(await db.grn.update({ where: { id }, data: grnColumns(patch) })) : null;
      },
      async replaceLines(tenantId, grnId, lines) {
        await db.grnLine.deleteMany({ where: { tenantId, grnId } });
        if (lines.length > 0) {
          await db.grnLine.createMany({ data: lines.map((line) => ({ ...line, tenantId, grnId })) });
        }
      },
      async findById(tenantId, id) {
        const record = await db.grn.findFirst({ where: { tenantId, id } });
        return record ? toGrn(record) : null;
      },
      async findManyByIds(tenantId, ids) {
        if (ids.length === 0) {
          return [];
        }
        return (await db.grn.findMany({ where: { tenantId, id: { in: [...ids] } } })).map(toGrn);
      },
      async list(tenantId, query) {
        const where: Prisma.GrnWhereInput = {
          tenantId,
          ...(query.status ? { status: query.status } : {}),
          ...(query.projectId ? { projectId: query.projectId } : {}),
          ...(query.projectIds ? { projectId: { in: [...query.projectIds] } } : {}),
          ...(query.poId ? { poId: query.poId } : {}),
          ...(query.q
            ? {
                OR: [
                  { code: { contains: query.q } },
                  { deliveryNote: { contains: query.q } },
                  { po: { code: { contains: query.q } } },
                  { vendor: { legalName: { contains: query.q } } },
                ],
              }
            : {}),
        };
        const [records, total] = await Promise.all([
          db.grn.findMany({ where, orderBy: { createdAt: 'desc' }, ...page(query) }),
          db.grn.count({ where }),
        ]);
        return { items: records.map(toGrn), total };
      },
      async statusCounts(tenantId, projectIds) {
        const rows = await db.grn.groupBy({
          by: ['status'],
          where: { tenantId, ...(projectIds ? { projectId: { in: [...projectIds] } } : {}) },
          _count: { _all: true },
        });
        return Object.fromEntries(rows.map((row) => [row.status, row._count._all]));
      },
      async listForPos(tenantId, poIds) {
        if (poIds.length === 0) {
          return [];
        }
        return (await db.grn.findMany({ where: { tenantId, poId: { in: [...poIds] } }, orderBy: { createdAt: 'asc' } })).map(toGrn);
      },
      async listLines(tenantId, grnIds) {
        if (grnIds.length === 0) {
          return [];
        }
        return (await db.grnLine.findMany({ where: { tenantId, grnId: { in: [...grnIds] } }, orderBy: [{ grnId: 'asc' }, { sortOrder: 'asc' }] })).map(toGrnLine);
      },
      async findLinesByIds(tenantId, lineIds) {
        if (lineIds.length === 0) {
          return [];
        }
        return (await db.grnLine.findMany({ where: { tenantId, id: { in: [...lineIds] } } })).map(toGrnLine);
      },
      async receivedLines(tenantId, poIds) {
        if (poIds.length === 0) {
          return [];
        }
        const records = await db.grnLine.findMany({
          where: { tenantId, grn: { poId: { in: [...poIds] }, status: { in: ['PENDING_APPROVAL', 'APPROVED'] } } },
          select: { id: true, grnId: true, indentLineId: true, receivedQty: true, acceptedQty: true, rejectedQty: true, grn: { select: { status: true, poId: true } } },
        });
        return records.map((record) => ({
          grnId: record.grnId,
          grnStatus: record.grn.status,
          poId: record.grn.poId,
          grnLineId: record.id,
          indentLineId: record.indentLineId,
          receivedQty: qty(record.receivedQty),
          acceptedQty: qty(record.acceptedQty),
          rejectedQty: qty(record.rejectedQty),
        }));
      },
    },
    invoices: {
      async insert(input, lines) {
        try {
          const invoice = await db.invoice.create({ data: invoiceColumns(input) as Prisma.InvoiceUncheckedCreateInput });
          await db.invoiceLine.createMany({ data: lines.map((line) => ({ ...line, tenantId: input.tenantId, invoiceId: invoice.id })) });
          return toInvoice(invoice);
        } catch (error) {
          return conflict(error, 'invoice');
        }
      },
      async update(tenantId, id, patch) {
        const current = await db.invoice.findFirst({ where: { tenantId, id } });
        if (!current) {
          return null;
        }
        try {
          return toInvoice(await db.invoice.update({ where: { id }, data: invoiceColumns(patch) }));
        } catch (error) {
          return conflict(error, 'invoice');
        }
      },
      async replaceLines(tenantId, invoiceId, lines) {
        await db.invoiceLine.deleteMany({ where: { tenantId, invoiceId } });
        if (lines.length > 0) {
          await db.invoiceLine.createMany({ data: lines.map((line) => ({ ...line, tenantId, invoiceId })) });
        }
      },
      async findById(tenantId, id) {
        const record = await db.invoice.findFirst({ where: { tenantId, id } });
        return record ? toInvoice(record) : null;
      },
      async findManyByIds(tenantId, ids) {
        if (ids.length === 0) {
          return [];
        }
        return (await db.invoice.findMany({ where: { tenantId, id: { in: [...ids] } } })).map(toInvoice);
      },
      async findByVendorInvoiceNo(tenantId, vendorId, invoiceNo) {
        const record = await db.invoice.findFirst({ where: { tenantId, vendorId, invoiceNo } });
        return record ? toInvoice(record) : null;
      },
      async list(tenantId, query) {
        const where: Prisma.InvoiceWhereInput = {
          tenantId,
          ...(query.status ? { status: query.status } : {}),
          ...(query.matchStatus ? { matchStatus: query.matchStatus } : {}),
          ...(query.projectId ? { projectId: query.projectId } : {}),
          ...(query.poId ? { poId: query.poId } : {}),
          ...(query.vendorId ? { vendorId: query.vendorId } : {}),
          ...(query.q
            ? {
                OR: [
                  { code: { contains: query.q } },
                  { invoiceNo: { contains: query.q } },
                  { po: { code: { contains: query.q } } },
                  { vendor: { legalName: { contains: query.q } } },
                ],
              }
            : {}),
        };
        const [records, total] = await Promise.all([
          db.invoice.findMany({ where, orderBy: { createdAt: 'desc' }, ...page(query) }),
          db.invoice.count({ where }),
        ]);
        return { items: records.map(toInvoice), total };
      },
      async statusCounts(tenantId) {
        const rows = await db.invoice.groupBy({ by: ['status'], where: { tenantId }, _count: { _all: true } });
        return Object.fromEntries(rows.map((row) => [row.status, row._count._all]));
      },
      async listForPos(tenantId, poIds) {
        if (poIds.length === 0) {
          return [];
        }
        return (await db.invoice.findMany({ where: { tenantId, poId: { in: [...poIds] } }, orderBy: { createdAt: 'asc' } })).map(toInvoice);
      },
      async listLines(tenantId, invoiceIds) {
        if (invoiceIds.length === 0) {
          return [];
        }
        return (
          await db.invoiceLine.findMany({ where: { tenantId, invoiceId: { in: [...invoiceIds] } }, orderBy: [{ invoiceId: 'asc' }, { sortOrder: 'asc' }] })
        ).map(toInvoiceLine);
      },
      async billedLines(tenantId, grnIds) {
        if (grnIds.length === 0) {
          return [];
        }
        const records = await db.invoiceLine.findMany({
          where: { tenantId, grnId: { in: [...grnIds] }, invoice: { status: { notIn: ['REJECTED', 'CANCELLED'] } } },
          select: { invoiceId: true, grnId: true, grnLineId: true, quantity: true, invoice: { select: { status: true } } },
        });
        return records.map((record) => ({
          invoiceId: record.invoiceId,
          invoiceStatus: record.invoice.status,
          grnId: record.grnId,
          grnLineId: record.grnLineId,
          quantity: qty(record.quantity),
        }));
      },
    },
    payments: {
      async insert(input) {
        try {
          return toPayment(await db.payment.create({ data: paymentColumns(input) as Prisma.PaymentUncheckedCreateInput }));
        } catch (error) {
          return conflict(error, 'payment');
        }
      },
      async update(tenantId, id, patch) {
        const current = await db.payment.findFirst({ where: { tenantId, id } });
        return current ? toPayment(await db.payment.update({ where: { id }, data: paymentColumns(patch) })) : null;
      },
      async findById(tenantId, id) {
        const record = await db.payment.findFirst({ where: { tenantId, id } });
        return record ? toPayment(record) : null;
      },
      async list(tenantId, query) {
        const where: Prisma.PaymentWhereInput = {
          tenantId,
          ...(query.status ? { status: query.status } : {}),
          ...(query.projectId ? { projectId: query.projectId } : {}),
          ...(query.vendorId ? { vendorId: query.vendorId } : {}),
          ...(query.invoiceId ? { invoiceId: query.invoiceId } : {}),
          ...(query.q
            ? {
                OR: [
                  { code: { contains: query.q } },
                  { reference: { contains: query.q } },
                  { invoice: { invoiceNo: { contains: query.q } } },
                  { vendor: { legalName: { contains: query.q } } },
                ],
              }
            : {}),
        };
        const [records, total] = await Promise.all([
          db.payment.findMany({ where, orderBy: { createdAt: 'desc' }, ...page(query) }),
          db.payment.count({ where }),
        ]);
        return { items: records.map(toPayment), total };
      },
      async statusCounts(tenantId) {
        const rows = await db.payment.groupBy({ by: ['status'], where: { tenantId }, _count: { _all: true } });
        return Object.fromEntries(rows.map((row) => [row.status, row._count._all]));
      },
      async listForInvoices(tenantId, invoiceIds) {
        if (invoiceIds.length === 0) {
          return [];
        }
        return (await db.payment.findMany({ where: { tenantId, invoiceId: { in: [...invoiceIds] } }, orderBy: { createdAt: 'asc' } })).map(toPayment);
      },
    },
  };
}
