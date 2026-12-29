import { randomUUID } from 'node:crypto';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { AppError } from '../shared/errors/app-error.js';
import type {
  FollowUpRecord,
  OpportunityFields,
  OpportunityRecord,
  QuotationContent,
  QuotationRecord,
  TenderFields,
  TenderRecord,
} from '../shared/types/bd.js';
import type { DataStore } from '../shared/types/data-store.js';

type Db = Prisma.TransactionClient | PrismaClient;

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function isoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function optionalDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  return value === null ? null : dateOnly(value);
}

function money(value: Prisma.Decimal | null): string | null {
  return value ? value.toFixed(2) : null;
}

function isUniqueConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function toFollowUp(record: Prisma.LeadFollowUpGetPayload<object>): FollowUpRecord {
  return {
    id: record.id,
    tenantId: record.tenantId,
    leadId: record.leadId,
    opportunityId: record.opportunityId,
    followUpAt: record.followUpAt,
    method: record.method,
    summary: record.summary,
    nextAction: record.nextAction,
    nextFollowUpDate: record.nextFollowUpDate ? isoDate(record.nextFollowUpDate) : null,
    ownerUserId: record.ownerUserId,
    createdById: record.createdById,
    createdAt: record.createdAt,
  };
}

function toOpportunity(record: Prisma.OpportunityGetPayload<object>): OpportunityRecord {
  return {
    id: record.id,
    tenantId: record.tenantId,
    leadId: record.leadId,
    code: record.code,
    title: record.title,
    stage: record.stage,
    estimatedValue: money(record.estimatedValue),
    probability: record.probability,
    expectedClosureDate: record.expectedClosureDate ? isoDate(record.expectedClosureDate) : null,
    competition: record.competition,
    notes: record.notes,
    lossReason: record.lossReason,
    closureNotes: record.closureNotes,
    closedAt: record.closedAt,
    ownerUserId: record.ownerUserId,
    createdById: record.createdById,
    updatedById: record.updatedById,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function opportunityColumns(patch: Partial<OpportunityFields>) {
  const { expectedClosureDate, ...rest } = patch;
  const closure = optionalDate(expectedClosureDate);
  return {
    ...rest,
    ...(closure === undefined ? {} : { expectedClosureDate: closure }),
  };
}

function toTender(record: Prisma.TenderGetPayload<object>): TenderRecord {
  return {
    id: record.id,
    tenantId: record.tenantId,
    opportunityId: record.opportunityId,
    leadId: record.leadId,
    code: record.code,
    title: record.title,
    clientReference: record.clientReference,
    receivedDate: isoDate(record.receivedDate),
    submissionDueDate: record.submissionDueDate ? isoDate(record.submissionDueDate) : null,
    hasInterior: record.hasInterior,
    hasMep: record.hasMep,
    hasHvac: record.hasHvac,
    status: record.status,
    clarifications: record.clarifications,
    negotiationNotes: record.negotiationNotes,
    exclusions: record.exclusions,
    validityDays: record.validityDays,
    taxNotes: record.taxNotes,
    lossReason: record.lossReason,
    closureNotes: record.closureNotes,
    outcomeAt: record.outcomeAt,
    outcomeById: record.outcomeById,
    ownerUserId: record.ownerUserId,
    createdById: record.createdById,
    updatedById: record.updatedById,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function tenderColumns(patch: Partial<TenderFields>) {
  const { receivedDate, submissionDueDate, ...rest } = patch;
  const received = optionalDate(receivedDate);
  const due = optionalDate(submissionDueDate);
  return {
    ...rest,
    ...(received ? { receivedDate: received } : {}),
    ...(due === undefined ? {} : { submissionDueDate: due }),
  };
}

const withLines = { lines: { orderBy: { sortOrder: 'asc' } } } satisfies Prisma.QuotationInclude;

function toQuotation(record: Prisma.QuotationGetPayload<{ include: typeof withLines }>): QuotationRecord {
  return {
    id: record.id,
    tenantId: record.tenantId,
    tenderId: record.tenderId,
    versionNumber: record.versionNumber,
    isFinal: record.isFinal,
    status: record.status,
    quotationDate: isoDate(record.quotationDate),
    changeSummary: record.changeSummary,
    taxPercent: record.taxPercent.toFixed(2),
    subtotal: record.subtotal.toFixed(2),
    taxAmount: record.taxAmount.toFixed(2),
    total: record.total.toFixed(2),
    submittedAt: record.submittedAt,
    submittedById: record.submittedById,
    authorId: record.authorId,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    lines: record.lines.map((line) => ({
      id: line.id,
      sortOrder: line.sortOrder,
      package: line.package,
      description: line.description,
      uom: line.uom,
      quantity: line.quantity.toFixed(3),
      rate: line.rate.toFixed(2),
      amount: line.amount.toFixed(2),
      assumptions: line.assumptions,
    })),
  };
}

function quotationColumns(content: QuotationContent) {
  return {
    quotationDate: dateOnly(content.quotationDate),
    changeSummary: content.changeSummary,
    taxPercent: content.taxPercent,
    subtotal: content.subtotal,
    taxAmount: content.taxAmount,
    total: content.total,
  };
}

function lineRows(tenantId: string, content: QuotationContent) {
  return content.lines.map((line) => ({ ...line, tenantId }));
}

type BdStore = Pick<DataStore, 'sequences' | 'followUps' | 'opportunities' | 'tenders' | 'quotations'>;

export function bindBdStore(db: Db): BdStore {
  return {
    sequences: {
      async next(tenantId, kind, year) {
        const id = randomUUID();
        await db.$executeRaw`
          INSERT INTO document_sequences (id, tenant_id, kind, sequence_year, last_number, created_at, updated_at)
          VALUES (${id}, ${tenantId}, ${kind}, ${year}, LAST_INSERT_ID(1), NOW(3), NOW(3))
          ON DUPLICATE KEY UPDATE last_number = LAST_INSERT_ID(last_number + 1), updated_at = NOW(3)
        `;
        const rows = await db.$queryRaw<Array<{ value: bigint | number }>>`SELECT LAST_INSERT_ID() AS value`;
        const value = Number(rows[0]?.value ?? 0);
        if (!Number.isInteger(value) || value < 1) {
          throw new AppError(500, 'SEQUENCE_FAILED', 'A document number could not be reserved.');
        }
        return value;
      },
    },
    followUps: {
      async insert(input) {
        const record = await db.leadFollowUp.create({
          data: {
            ...input,
            nextFollowUpDate: input.nextFollowUpDate ? dateOnly(input.nextFollowUpDate) : null,
          },
        });
        return toFollowUp(record);
      },
      async listForLead(tenantId, leadId) {
        const records = await db.leadFollowUp.findMany({
          where: { tenantId, leadId },
          orderBy: [{ followUpAt: 'desc' }, { createdAt: 'desc' }],
          take: 200,
        });
        return records.map(toFollowUp);
      },
    },
    opportunities: {
      async insert(input) {
        try {
          const record = await db.opportunity.create({
            data: {
              ...opportunityColumns(input),
              title: input.title,
              ownerUserId: input.ownerUserId,
              updatedById: input.updatedById,
              tenantId: input.tenantId,
              leadId: input.leadId,
              code: input.code,
              createdById: input.createdById,
            },
          });
          return toOpportunity(record);
        } catch (error) {
          if (isUniqueConflict(error)) {
            throw new AppError(409, 'CODE_CONFLICT', 'That opportunity code is already in use.');
          }
          throw error;
        }
      },
      async update(tenantId, id, patch) {
        const current = await db.opportunity.findFirst({ where: { id, tenantId } });
        if (!current) {
          return null;
        }
        const record = await db.opportunity.update({ where: { id }, data: opportunityColumns(patch) });
        return toOpportunity(record);
      },
      async findById(tenantId, id) {
        const record = await db.opportunity.findFirst({ where: { id, tenantId } });
        return record ? toOpportunity(record) : null;
      },
      async findManyByIds(tenantId, ids) {
        if (ids.length === 0) {
          return [];
        }
        const records = await db.opportunity.findMany({ where: { tenantId, id: { in: [...ids] } } });
        return records.map(toOpportunity);
      },
      async list(tenantId, query) {
        const where: Prisma.OpportunityWhereInput = {
          tenantId,
          ...(query.stage ? { stage: query.stage } : {}),
          ...(query.ownerUserId ? { ownerUserId: query.ownerUserId } : {}),
          ...(query.leadId ? { leadId: query.leadId } : {}),
          ...(query.q
            ? {
                OR: [
                  { code: { contains: query.q } },
                  { title: { contains: query.q } },
                  { lead: { code: { contains: query.q } } },
                  { lead: { companyName: { contains: query.q } } },
                  { lead: { projectName: { contains: query.q } } },
                ],
              }
            : {}),
        };
        const [records, total] = await Promise.all([
          db.opportunity.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          }),
          db.opportunity.count({ where }),
        ]);
        return { items: records.map(toOpportunity), total };
      },
      async listForLead(tenantId, leadId) {
        const records = await db.opportunity.findMany({ where: { tenantId, leadId }, orderBy: { createdAt: 'asc' } });
        return records.map(toOpportunity);
      },
      async pipeline(tenantId) {
        const records = await db.opportunity.findMany({
          where: { tenantId },
          select: { stage: true, estimatedValue: true, probability: true },
        });
        return records.map((record) => ({
          stage: record.stage,
          estimatedValue: money(record.estimatedValue),
          probability: record.probability,
        }));
      },
    },
    tenders: {
      async insert(input) {
        try {
          const record = await db.tender.create({
            data: {
              ...tenderColumns(input),
              title: input.title,
              receivedDate: dateOnly(input.receivedDate),
              status: input.status,
              ownerUserId: input.ownerUserId,
              updatedById: input.updatedById,
              tenantId: input.tenantId,
              opportunityId: input.opportunityId,
              leadId: input.leadId,
              code: input.code,
              createdById: input.createdById,
            },
          });
          return toTender(record);
        } catch (error) {
          if (isUniqueConflict(error)) {
            throw new AppError(409, 'CODE_CONFLICT', 'That tender code is already in use.');
          }
          throw error;
        }
      },
      async update(tenantId, id, patch) {
        const current = await db.tender.findFirst({ where: { id, tenantId } });
        if (!current) {
          return null;
        }
        const record = await db.tender.update({ where: { id }, data: tenderColumns(patch) });
        return toTender(record);
      },
      async findById(tenantId, id) {
        const record = await db.tender.findFirst({ where: { id, tenantId } });
        return record ? toTender(record) : null;
      },
      async list(tenantId, query) {
        const where: Prisma.TenderWhereInput = {
          tenantId,
          ...(query.status ? { status: query.status } : {}),
          ...(query.ownerUserId ? { ownerUserId: query.ownerUserId } : {}),
          ...(query.opportunityId ? { opportunityId: query.opportunityId } : {}),
          ...(query.q
            ? {
                OR: [
                  { code: { contains: query.q } },
                  { title: { contains: query.q } },
                  { clientReference: { contains: query.q } },
                  { lead: { code: { contains: query.q } } },
                  { lead: { companyName: { contains: query.q } } },
                ],
              }
            : {}),
        };
        const [records, total] = await Promise.all([
          db.tender.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          }),
          db.tender.count({ where }),
        ]);
        return { items: records.map(toTender), total };
      },
      async listForOpportunity(tenantId, opportunityId) {
        const records = await db.tender.findMany({ where: { tenantId, opportunityId }, orderBy: { createdAt: 'asc' } });
        return records.map(toTender);
      },
      async statusCounts(tenantId) {
        const rows = await db.tender.groupBy({ by: ['status'], where: { tenantId }, _count: { _all: true } });
        return Object.fromEntries(rows.map((row) => [row.status, row._count._all]));
      },
    },
    quotations: {
      async insert(input) {
        try {
          const created = await db.quotation.create({
            data: {
              ...quotationColumns(input),
              tenantId: input.tenantId,
              tenderId: input.tenderId,
              versionNumber: input.versionNumber,
              isFinal: input.isFinal,
              authorId: input.authorId,
            },
          });
          if (input.lines.length > 0) {
            await db.quotationLine.createMany({
              data: lineRows(input.tenantId, input).map((line) => ({ ...line, quotationId: created.id })),
            });
          }
          const record = await db.quotation.findUniqueOrThrow({ where: { id: created.id }, include: withLines });
          return toQuotation(record);
        } catch (error) {
          if (isUniqueConflict(error)) {
            throw new AppError(409, 'QUOTATION_VERSION_CONFLICT', 'Another version was saved at the same time. Reload and try again.');
          }
          throw error;
        }
      },
      async replaceDraft(tenantId, id, content) {
        const current = await db.quotation.findFirst({ where: { id, tenantId } });
        if (!current) {
          return null;
        }
        await db.quotationLine.deleteMany({ where: { tenantId, quotationId: id } });
        if (content.lines.length > 0) {
          await db.quotationLine.createMany({ data: lineRows(tenantId, content).map((line) => ({ ...line, quotationId: id })) });
        }
        const record = await db.quotation.update({
          where: { id },
          data: { ...quotationColumns(content), isFinal: content.isFinal },
          include: withLines,
        });
        return toQuotation(record);
      },
      async markSubmitted(tenantId, id, submittedById, submittedAt) {
        const current = await db.quotation.findFirst({ where: { id, tenantId } });
        if (!current) {
          return null;
        }
        const record = await db.quotation.update({
          where: { id },
          data: { status: 'SUBMITTED', submittedById, submittedAt },
          include: withLines,
        });
        return toQuotation(record);
      },
      async findById(tenantId, id) {
        const record = await db.quotation.findFirst({ where: { id, tenantId }, include: withLines });
        return record ? toQuotation(record) : null;
      },
      async listForTender(tenantId, tenderId) {
        const records = await db.quotation.findMany({
          where: { tenantId, tenderId },
          orderBy: { versionNumber: 'asc' },
          include: withLines,
        });
        return records.map(toQuotation);
      },
      async latestForTenders(tenantId, tenderIds) {
        if (tenderIds.length === 0) {
          return [];
        }
        const records = await db.quotation.findMany({
          where: { tenantId, tenderId: { in: [...tenderIds] } },
          orderBy: { versionNumber: 'desc' },
          include: withLines,
        });
        const latest = new Map<string, QuotationRecord>();
        for (const record of records) {
          if (!latest.has(record.tenderId)) {
            latest.set(record.tenderId, toQuotation(record));
          }
        }
        return [...latest.values()];
      },
    },
  };
}
