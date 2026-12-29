import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { AppError } from '../shared/errors/app-error.js';
import type { DataStore } from '../shared/types/data-store.js';
import type {
  MilestoneFields,
  MilestoneRecord,
  ProjectFields,
  ProjectRecord,
  ProjectStateFields,
  ProjectStatus,
  RiskRecord,
  TeamMemberRecord,
} from '../shared/types/projects.js';
import { sumMoney } from '../shared/utils/decimal.js';

type Db = Prisma.TransactionClient | PrismaClient;

const dateOnly = (value: string) => new Date(`${value}T00:00:00.000Z`);
const isoDate = (value: Date) => value.toISOString().slice(0, 10);
const money = (value: Prisma.Decimal | null) => (value ? value.toFixed(2) : null);

const withPackages = { packages: { orderBy: { package: 'asc' } } } satisfies Prisma.ProjectInclude;

function toProject(record: Prisma.ProjectGetPayload<{ include: typeof withPackages }>): ProjectRecord {
  return {
    id: record.id,
    tenantId: record.tenantId,
    code: record.code,
    tenderId: record.tenderId,
    opportunityId: record.opportunityId,
    leadId: record.leadId,
    finalQuotationId: record.finalQuotationId,
    name: record.name,
    clientName: record.clientName,
    clientContact: record.clientContact,
    clientEmail: record.clientEmail,
    clientMobile: record.clientMobile,
    siteAddress: record.siteAddress,
    city: record.city,
    state: record.state,
    contractValue: record.contractValue.toFixed(2),
    taxPercent: record.taxPercent.toFixed(2),
    startDate: isoDate(record.startDate),
    endDate: isoDate(record.endDate),
    status: record.status,
    paymentTerms: record.paymentTerms,
    advancePercent: money(record.advancePercent),
    retentionPercent: money(record.retentionPercent),
    defectLiabilityMonths: record.defectLiabilityMonths,
    commercialNotes: record.commercialNotes,
    closureNotes: record.closureNotes,
    activatedAt: record.activatedAt,
    completedAt: record.completedAt,
    closedAt: record.closedAt,
    approvalRound: record.approvalRound,
    createdById: record.createdById,
    updatedById: record.updatedById,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    packages: record.packages.map((item) => ({
      package: item.package,
      contractValue: item.contractValue.toFixed(2),
      lineCount: item.lineCount,
      scopeSummary: item.scopeSummary,
    })),
  };
}

function projectColumns(patch: Partial<ProjectFields & ProjectStateFields>) {
  const { startDate, endDate, ...rest } = patch;
  return {
    ...rest,
    ...(startDate ? { startDate: dateOnly(startDate) } : {}),
    ...(endDate ? { endDate: dateOnly(endDate) } : {}),
  };
}

function toMember(record: Prisma.ProjectTeamMemberGetPayload<object>): TeamMemberRecord {
  return {
    id: record.id,
    tenantId: record.tenantId,
    projectId: record.projectId,
    userId: record.userId,
    role: record.role,
    validFrom: isoDate(record.validFrom),
    validTo: record.validTo ? isoDate(record.validTo) : null,
    endedAt: record.endedAt,
    endedById: record.endedById,
    assignedById: record.assignedById,
    createdAt: record.createdAt,
  };
}

function toMilestone(record: Prisma.ProjectMilestoneGetPayload<object>): MilestoneRecord {
  return {
    id: record.id,
    tenantId: record.tenantId,
    projectId: record.projectId,
    name: record.name,
    plannedStart: isoDate(record.plannedStart),
    plannedEnd: isoDate(record.plannedEnd),
    actualEnd: record.actualEnd ? isoDate(record.actualEnd) : null,
    weight: record.weight,
    progress: record.progress,
    sortOrder: record.sortOrder,
    notes: record.notes,
    updatedById: record.updatedById,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function milestoneColumns(patch: Partial<MilestoneFields>) {
  const { plannedStart, plannedEnd, actualEnd, ...rest } = patch;
  return {
    ...rest,
    ...(plannedStart ? { plannedStart: dateOnly(plannedStart) } : {}),
    ...(plannedEnd ? { plannedEnd: dateOnly(plannedEnd) } : {}),
    ...(actualEnd === undefined ? {} : { actualEnd: actualEnd ? dateOnly(actualEnd) : null }),
  };
}

const toRisk = (record: Prisma.ProjectRiskGetPayload<object>): RiskRecord => ({ ...record });

/** Projects where the user holds an assignment that is active on `today`. */
function visibleWhere(visibleTo: { userId: string; today: string } | null): Prisma.ProjectWhereInput {
  if (!visibleTo) {
    return {};
  }
  const today = dateOnly(visibleTo.today);
  return {
    team: {
      some: {
        userId: visibleTo.userId,
        endedAt: null,
        validFrom: { lte: today },
        OR: [{ validTo: null }, { validTo: { gte: today } }],
      },
    },
  };
}

type ProjectStore = Pick<DataStore, 'projects' | 'projectTeam' | 'projectApprovals' | 'milestones' | 'risks'>;

export function bindProjectStore(db: Db): ProjectStore {
  return {
    projects: {
      async insert(input) {
        const { packages, startDate, endDate, ...rest } = input;
        try {
          const created = await db.project.create({
            data: { ...rest, startDate: dateOnly(startDate), endDate: dateOnly(endDate) },
          });
          if (packages.length > 0) {
            await db.projectPackage.createMany({
              data: packages.map((item) => ({ ...item, tenantId: input.tenantId, projectId: created.id })),
            });
          }
          return toProject(await db.project.findUniqueOrThrow({ where: { id: created.id }, include: withPackages }));
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw new AppError(409, 'PROJECT_EXISTS', 'A project already exists for this tender.');
          }
          throw error;
        }
      },
      async update(tenantId, id, patch) {
        const current = await db.project.findFirst({ where: { id, tenantId } });
        if (!current) {
          return null;
        }
        return toProject(await db.project.update({ where: { id }, data: projectColumns(patch), include: withPackages }));
      },
      async findById(tenantId, id) {
        const record = await db.project.findFirst({ where: { id, tenantId }, include: withPackages });
        return record ? toProject(record) : null;
      },
      async findByTenderId(tenantId, tenderId) {
        const record = await db.project.findFirst({ where: { tenantId, tenderId }, include: withPackages });
        return record ? toProject(record) : null;
      },
      async findManyByIds(tenantId, ids) {
        if (ids.length === 0) {
          return [];
        }
        const records = await db.project.findMany({ where: { tenantId, id: { in: [...ids] } }, include: withPackages });
        return records.map(toProject);
      },
      async list(tenantId, query) {
        const where: Prisma.ProjectWhereInput = {
          tenantId,
          ...(query.status ? { status: query.status } : {}),
          ...visibleWhere(query.visibleTo),
          ...(query.q
            ? {
                OR: [
                  { code: { contains: query.q } },
                  { name: { contains: query.q } },
                  { clientName: { contains: query.q } },
                  { city: { contains: query.q } },
                  { tender: { code: { contains: query.q } } },
                ],
              }
            : {}),
        };
        const [records, total] = await Promise.all([
          db.project.findMany({
            where,
            include: withPackages,
            orderBy: { createdAt: 'desc' },
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          }),
          db.project.count({ where }),
        ]);
        return { items: records.map(toProject), total };
      },
      async statusCounts(tenantId, visibleTo) {
        const rows = await db.project.findMany({
          where: { tenantId, ...visibleWhere(visibleTo) },
          select: { status: true, contractValue: true },
        });
        const counts: Partial<Record<ProjectStatus, { count: number; value: string }>> = {};
        for (const row of rows) {
          const current = counts[row.status] ?? { count: 0, value: '0.00' };
          counts[row.status] = { count: current.count + 1, value: sumMoney([current.value, row.contractValue.toFixed(2)]) };
        }
        return counts;
      },
    },
    projectTeam: {
      async add(input) {
        const record = await db.projectTeamMember.create({
          data: {
            ...input,
            validFrom: dateOnly(input.validFrom),
            validTo: input.validTo ? dateOnly(input.validTo) : null,
          },
        });
        return toMember(record);
      },
      async end(tenantId, id, input) {
        const current = await db.projectTeamMember.findFirst({ where: { id, tenantId } });
        if (!current) {
          return null;
        }
        const record = await db.projectTeamMember.update({
          where: { id },
          data: { endedAt: input.endedAt, endedById: input.endedById, validTo: dateOnly(input.validTo) },
        });
        return toMember(record);
      },
      async listForProject(tenantId, projectId) {
        const records = await db.projectTeamMember.findMany({ where: { tenantId, projectId }, orderBy: { createdAt: 'asc' } });
        return records.map(toMember);
      },
      async listForProjects(tenantId, projectIds) {
        if (projectIds.length === 0) {
          return [];
        }
        const records = await db.projectTeamMember.findMany({
          where: { tenantId, projectId: { in: [...projectIds] } },
          orderBy: { createdAt: 'asc' },
        });
        return records.map(toMember);
      },
      async listOpenForUser(tenantId, userId) {
        const records = await db.projectTeamMember.findMany({ where: { tenantId, userId, endedAt: null } });
        return records.map(toMember);
      },
    },
    projectApprovals: {
      async add(input) {
        return db.projectApproval.create({ data: input });
      },
      async listForProject(tenantId, projectId) {
        return db.projectApproval.findMany({ where: { tenantId, projectId }, orderBy: { decidedAt: 'asc' } });
      },
    },
    milestones: {
      async insert(input) {
        const last = await db.projectMilestone.findFirst({
          where: { tenantId: input.tenantId, projectId: input.projectId },
          orderBy: { sortOrder: 'desc' },
        });
        const record = await db.projectMilestone.create({
          data: {
            ...milestoneColumns(input),
            name: input.name,
            plannedStart: dateOnly(input.plannedStart),
            plannedEnd: dateOnly(input.plannedEnd),
            updatedById: input.updatedById,
            tenantId: input.tenantId,
            projectId: input.projectId,
            sortOrder: (last?.sortOrder ?? 0) + 1,
          },
        });
        return toMilestone(record);
      },
      async update(tenantId, id, patch) {
        const current = await db.projectMilestone.findFirst({ where: { id, tenantId } });
        if (!current) {
          return null;
        }
        return toMilestone(await db.projectMilestone.update({ where: { id }, data: milestoneColumns(patch) }));
      },
      async remove(tenantId, id) {
        const result = await db.projectMilestone.deleteMany({ where: { id, tenantId } });
        return result.count > 0;
      },
      async findById(tenantId, id) {
        const record = await db.projectMilestone.findFirst({ where: { id, tenantId } });
        return record ? toMilestone(record) : null;
      },
      async listForProjects(tenantId, projectIds) {
        if (projectIds.length === 0) {
          return [];
        }
        const records = await db.projectMilestone.findMany({
          where: { tenantId, projectId: { in: [...projectIds] } },
          orderBy: [{ projectId: 'asc' }, { sortOrder: 'asc' }],
        });
        return records.map(toMilestone);
      },
    },
    risks: {
      async insert(input) {
        return toRisk(await db.projectRisk.create({ data: input }));
      },
      async update(tenantId, id, patch) {
        const current = await db.projectRisk.findFirst({ where: { id, tenantId } });
        if (!current) {
          return null;
        }
        return toRisk(await db.projectRisk.update({ where: { id }, data: patch }));
      },
      async findById(tenantId, id) {
        const record = await db.projectRisk.findFirst({ where: { id, tenantId } });
        return record ? toRisk(record) : null;
      },
      async listForProject(tenantId, projectId) {
        const records = await db.projectRisk.findMany({ where: { tenantId, projectId }, orderBy: { createdAt: 'desc' } });
        return records.map(toRisk);
      },
      async openCounts(tenantId, projectIds) {
        if (projectIds.length === 0) {
          return {};
        }
        const rows = await db.projectRisk.groupBy({
          by: ['projectId'],
          where: { tenantId, projectId: { in: [...projectIds] }, status: 'OPEN' },
          _count: { _all: true },
        });
        return Object.fromEntries(rows.map((row) => [row.projectId, row._count._all]));
      },
    },
  };
}
