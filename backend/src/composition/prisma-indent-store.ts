import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { AppError } from '../shared/errors/app-error.js';
import type { DataStore } from '../shared/types/data-store.js';
import type { IndentFields, IndentLineRecord, IndentRecord, IndentStateFields } from '../shared/types/indents.js';

type Db = Prisma.TransactionClient | PrismaClient;

const dateOnly = (value: string) => new Date(`${value}T00:00:00.000Z`);
const isoDate = (value: Date) => value.toISOString().slice(0, 10);
const pct = (value: Prisma.Decimal | null) => (value === null ? null : value.toFixed(2));

function toIndent(record: Prisma.IndentGetPayload<object>): IndentRecord {
  return {
    ...record,
    requiredBy: isoDate(record.requiredBy),
    estimatedValue: record.estimatedValue.toFixed(2),
    projectVariancePct: pct(record.projectVariancePct),
    maxLineVariancePct: pct(record.maxLineVariancePct),
  };
}

function indentColumns(patch: Partial<IndentFields & IndentStateFields>) {
  const { requiredBy, ...rest } = patch;
  return { ...rest, ...(requiredBy ? { requiredBy: dateOnly(requiredBy) } : {}) };
}

function toLine(record: Prisma.IndentLineGetPayload<object>): IndentLineRecord {
  return {
    id: record.id,
    indentId: record.indentId,
    sortOrder: record.sortOrder,
    boqItemId: record.boqItemId,
    materialId: record.materialId,
    description: record.description,
    uom: record.uom,
    quantity: record.quantity.toFixed(3),
    rate: record.rate.toFixed(2),
    amount: record.amount.toFixed(2),
    remarks: record.remarks,
    classification: record.classification,
    boqQuantity: record.boqQuantity ? record.boqQuantity.toFixed(3) : null,
    priorQuantity: record.priorQuantity.toFixed(3),
    openQuantity: record.openQuantity.toFixed(3),
    excessQuantity: record.excessQuantity.toFixed(3),
    excessPercent: pct(record.excessPercent),
  };
}

function listWhere(tenantId: string, projectIds: readonly string[] | null): Prisma.IndentWhereInput {
  return { tenantId, ...(projectIds ? { projectId: { in: [...projectIds] } } : {}) };
}

type IndentStore = Pick<DataStore, 'indents' | 'approvals'>;

export function bindIndentStore(db: Db): IndentStore {
  return {
    indents: {
      async insert(input) {
        try {
          return toIndent(await db.indent.create({ data: indentColumns(input) as Prisma.IndentUncheckedCreateInput }));
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw new AppError(409, 'CODE_CONFLICT', 'That indent code is already in use.');
          }
          throw error;
        }
      },
      async update(tenantId, id, patch) {
        const current = await db.indent.findFirst({ where: { tenantId, id } });
        if (!current) {
          return null;
        }
        return toIndent(await db.indent.update({ where: { id }, data: indentColumns(patch) }));
      },
      async findById(tenantId, id) {
        const record = await db.indent.findFirst({ where: { tenantId, id } });
        return record ? toIndent(record) : null;
      },
      async findManyByIds(tenantId, ids) {
        if (ids.length === 0) {
          return [];
        }
        return (await db.indent.findMany({ where: { tenantId, id: { in: [...ids] } } })).map(toIndent);
      },
      async list(tenantId, query) {
        const where: Prisma.IndentWhereInput = {
          ...listWhere(tenantId, query.projectIds),
          ...(query.projectId ? { projectId: query.projectId } : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(query.procurementStatus ? { procurementStatus: query.procurementStatus } : {}),
          ...(query.q
            ? {
                OR: [
                  { code: { contains: query.q } },
                  { purpose: { contains: query.q } },
                  { project: { code: { contains: query.q } } },
                  { project: { name: { contains: query.q } } },
                ],
              }
            : {}),
        };
        const [records, total] = await Promise.all([
          db.indent.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
          db.indent.count({ where }),
        ]);
        return { items: records.map(toIndent), total };
      },
      async statusCounts(tenantId, projectIds) {
        const rows = await db.indent.groupBy({ by: ['status'], where: listWhere(tenantId, projectIds), _count: { _all: true } });
        return Object.fromEntries(rows.map((row) => [row.status, row._count._all]));
      },
      async replaceLines(tenantId, indentId, lines) {
        await db.indentLine.deleteMany({ where: { tenantId, indentId } });
        if (lines.length > 0) {
          await db.indentLine.createMany({ data: lines.map((line) => ({ ...line, tenantId, indentId })) });
        }
      },
      async listLines(tenantId, indentIds) {
        if (indentIds.length === 0) {
          return [];
        }
        const records = await db.indentLine.findMany({
          where: { tenantId, indentId: { in: [...indentIds] } },
          orderBy: [{ indentId: 'asc' }, { sortOrder: 'asc' }],
        });
        return records.map(toLine);
      },
      async committedLines(tenantId, projectId, statuses, excludeIndentId) {
        const records = await db.indentLine.findMany({
          where: {
            tenantId,
            indent: { projectId, status: { in: [...statuses] }, ...(excludeIndentId ? { id: { not: excludeIndentId } } : {}) },
          },
          select: { indentId: true, boqItemId: true, quantity: true, amount: true, indent: { select: { status: true } } },
        });
        return records.map((record) => ({
          indentId: record.indentId,
          indentStatus: record.indent.status,
          boqItemId: record.boqItemId,
          quantity: record.quantity.toFixed(3),
          amount: record.amount.toFixed(2),
        }));
      },
    },
    approvals: {
      async insertMany(steps) {
        if (steps.length > 0) {
          await db.approvalStep.createMany({ data: [...steps] });
        }
      },
      async listForEntity(tenantId, entityType, entityId) {
        return db.approvalStep.findMany({
          where: { tenantId, entityType, entityId },
          orderBy: [{ round: 'asc' }, { sequence: 'asc' }],
        });
      },
      async update(tenantId, id, patch) {
        await db.approvalStep.updateMany({ where: { tenantId, id }, data: patch });
      },
      async listPending(tenantId, entityType) {
        return db.approvalStep.findMany({ where: { tenantId, entityType, status: 'PENDING' }, orderBy: { updatedAt: 'asc' } });
      },
    },
  };
}
