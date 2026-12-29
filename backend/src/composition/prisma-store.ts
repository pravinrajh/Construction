import { randomUUID } from 'node:crypto';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { prisma } from '../config/database/index.js';
import { AppError } from '../shared/errors/app-error.js';
import type { DataStore } from '../shared/types/data-store.js';
import { bindBdStore } from './prisma-bd-store.js';
import { bindIndentStore } from './prisma-indent-store.js';
import { bindProcurementStore } from './prisma-procurement-store.js';
import { bindReceiptsStore } from './prisma-receipts-store.js';
import { bindHrStore } from './prisma-hr-store.js';
import { bindMasterStore } from './prisma-master-store.js';
import { bindProjectStore } from './prisma-project-store.js';
import { ACTIVE_LEAD_STATUSES, type LeadDraft, type LeadListQuery, type LeadRecord } from '../shared/types/leads.js';
import type {
  Address,
  PublicUser,
  TenantRecord,
  UserWithSecret,
} from '../shared/types/records.js';

type Db = Prisma.TransactionClient | PrismaClient;

function asUser(record: {
  id: string;
  email: string;
  passwordHash: string | null;
  firstName: string | null;
  lastName: string | null;
  status: UserWithSecret['status'];
  platformRole: UserWithSecret['platformRole'];
}): UserWithSecret {
  return {
    id: record.id,
    email: record.email,
    passwordHash: record.passwordHash,
    firstName: record.firstName,
    lastName: record.lastName,
    status: record.status,
    platformRole: record.platformRole,
  };
}

function toPublicUser(user: UserWithSecret): PublicUser {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    status: user.status,
    platformRole: user.platformRole,
  };
}

function addressOf(record: {
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
}): Address {
  return {
    line1: record.addressLine1,
    line2: record.addressLine2,
    city: record.city,
    state: record.state,
    postalCode: record.postalCode,
    country: record.country,
  };
}

function settingsOf(settings: readonly { key: string; value: string }[]): Record<string, string> {
  return Object.fromEntries(settings.map((setting) => [setting.key, setting.value]));
}

function toTenant(record: {
  id: string;
  code: string;
  slug: string;
  name: string;
  email: string | null;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  registrationNumber: string | null;
  status: TenantRecord['status'];
  createdAt: Date;
  settings: readonly { key: string; value: string }[];
}): TenantRecord {
  return {
    id: record.id,
    code: record.code,
    slug: record.slug,
    name: record.name,
    email: record.email,
    phone: record.phone,
    address: addressOf(record),
    registrationNumber: record.registrationNumber,
    status: record.status,
    settings: settingsOf(record.settings),
    createdAt: record.createdAt,
  };
}

function isUniqueConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function isoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function moneyOf(value: Prisma.Decimal | null): string | null {
  return value ? value.toFixed(2) : null;
}

function metadataOf(value: Prisma.JsonValue | null): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {};
  }
  const metadata: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string') {
      metadata[key] = item;
    }
  }
  return metadata;
}

function leadColumns(input: LeadDraft) {
  return {
    title: input.title,
    source: input.source,
    leadDate: dateOnly(input.leadDate),
    ownerUserId: input.ownerUserId,
    companyName: input.companyName,
    companyNameKey: input.companyNameKey,
    contactPerson: input.contactPerson,
    designation: input.designation,
    email: input.email,
    emailKey: input.emailKey,
    mobile: input.mobile,
    mobileKey: input.mobileKey,
    alternateNumber: input.alternateNumber,
    projectName: input.projectName,
    projectNameKey: input.projectNameKey,
    projectLocation: input.projectLocation,
    city: input.city,
    state: input.state,
    projectType: input.projectType,
    interiorScope: input.interiorScope,
    mepScope: input.mepScope,
    hvacScope: input.hvacScope,
    expectedValue: input.expectedValue === null ? null : new Prisma.Decimal(input.expectedValue),
    scopeDescription: input.scopeDescription,
    expectedClosureDate: input.expectedClosureDate === null ? null : dateOnly(input.expectedClosureDate),
    nextFollowUpDate: input.nextFollowUpDate === null ? null : dateOnly(input.nextFollowUpDate),
    remarks: input.remarks,
  };
}

function toLead(record: {
  id: string;
  tenantId: string;
  code: string;
  title: string;
  source: LeadRecord['source'];
  leadDate: Date;
  ownerUserId: string;
  status: LeadRecord['status'];
  companyName: string;
  companyNameKey: string;
  contactPerson: string;
  designation: string | null;
  email: string | null;
  emailKey: string | null;
  mobile: string | null;
  mobileKey: string | null;
  alternateNumber: string | null;
  projectName: string;
  projectNameKey: string;
  projectLocation: string | null;
  city: string | null;
  state: string | null;
  projectType: LeadRecord['projectType'];
  interiorScope: string | null;
  mepScope: string | null;
  hvacScope: string | null;
  expectedValue: Prisma.Decimal | null;
  scopeDescription: string | null;
  expectedClosureDate: Date | null;
  nextFollowUpDate: Date | null;
  remarks: string | null;
  archivedAt: Date | null;
  archivedById: string | null;
  createdById: string;
  updatedById: string;
  createdAt: Date;
  updatedAt: Date;
}): LeadRecord {
  return {
    ...record,
    leadDate: isoDate(record.leadDate),
    expectedValue: moneyOf(record.expectedValue),
    expectedClosureDate: record.expectedClosureDate ? isoDate(record.expectedClosureDate) : null,
    nextFollowUpDate: record.nextFollowUpDate ? isoDate(record.nextFollowUpDate) : null,
  };
}

function leadWhere(tenantId: string, query: LeadListQuery): Prisma.LeadWhereInput {
  const leadDate: Prisma.DateTimeFilter = {};
  if (query.leadDateFrom) {
    leadDate.gte = dateOnly(query.leadDateFrom);
  }
  if (query.leadDateTo) {
    leadDate.lte = dateOnly(query.leadDateTo);
  }
  return {
    tenantId,
    ...(query.includeArchived ? {} : { archivedAt: null }),
    ...(query.status ? { status: query.status } : {}),
    ...(query.source ? { source: query.source } : {}),
    ...(query.ownerUserId ? { ownerUserId: query.ownerUserId } : {}),
    ...(query.leadDateFrom || query.leadDateTo ? { leadDate } : {}),
    ...(query.followUpDate ? { nextFollowUpDate: dateOnly(query.followUpDate) } : {}),
    ...(query.q
      ? {
          OR: [
            { code: { contains: query.q } },
            { title: { contains: query.q } },
            { companyName: { contains: query.q } },
            { contactPerson: { contains: query.q } },
            { email: { contains: query.q } },
            { mobile: { contains: query.q } },
            { projectName: { contains: query.q } },
          ],
        }
      : {}),
  };
}

function leadOrder(query: LeadListQuery): Prisma.LeadOrderByWithRelationInput {
  return { [query.sortBy]: query.sortDir };
}

function bind(db: Db, root: PrismaClient): DataStore {
  const store: DataStore = {
    users: {
      async findByEmail(email) {
        const record = await db.user.findUnique({ where: { email } });
        return record ? asUser(record) : null;
      },
      async findById(id) {
        const record = await db.user.findUnique({ where: { id } });
        return record ? asUser(record) : null;
      },
      async findManyByIds(ids) {
        if (ids.length === 0) {
          return [];
        }
        const records = await db.user.findMany({ where: { id: { in: [...ids] } } });
        return records.map((record) => toPublicUser(asUser(record)));
      },
      async create(input) {
        try {
          const record = await db.user.create({ data: input });
          return asUser(record);
        } catch (error) {
          if (isUniqueConflict(error)) {
            throw new AppError(409, 'EMAIL_IN_USE', 'An account with this email already exists.');
          }
          throw error;
        }
      },
      async updatePassword(id, passwordHash, activateInvited) {
        const current = await db.user.findUnique({ where: { id } });
        if (!current) {
          throw new AppError(404, 'USER_NOT_FOUND', 'User was not found.');
        }
        await db.user.update({
          where: { id },
          data: {
            passwordHash,
            ...(activateInvited && current.status === 'INVITED' ? { status: 'ACTIVE' } : {}),
          },
        });
      },
      async list(skip, take) {
        const [records, total] = await Promise.all([
          db.user.findMany({ skip, take, orderBy: { createdAt: 'desc' } }),
          db.user.count(),
        ]);
        return { users: records.map((record) => toPublicUser(asUser(record))), total };
      },
    },
    sessions: {
      async create(input) {
        const record = await db.refreshSession.create({
          data: {
            userId: input.userId,
            tokenHash: input.tokenHash,
            expiresAt: input.expiresAt,
            activeTenantId: input.activeTenantId,
            ipAddress: input.meta.ipAddress,
            userAgent: input.meta.userAgent,
          },
        });
        return {
          id: record.id,
          userId: record.userId,
          tokenHash: record.tokenHash,
          expiresAt: record.expiresAt,
          revokedAt: record.revokedAt,
          replacedById: record.replacedById,
          activeTenantId: record.activeTenantId,
        };
      },
      async findById(id) {
        const record = await db.refreshSession.findUnique({ where: { id } });
        return record
          ? {
              id: record.id,
              userId: record.userId,
              tokenHash: record.tokenHash,
              expiresAt: record.expiresAt,
              revokedAt: record.revokedAt,
              replacedById: record.replacedById,
              activeTenantId: record.activeTenantId,
            }
          : null;
      },
      async findByTokenHash(tokenHash) {
        const record = await db.refreshSession.findUnique({ where: { tokenHash } });
        return record
          ? {
              id: record.id,
              userId: record.userId,
              tokenHash: record.tokenHash,
              expiresAt: record.expiresAt,
              revokedAt: record.revokedAt,
              replacedById: record.replacedById,
              activeTenantId: record.activeTenantId,
            }
          : null;
      },
      async revoke(id, revokedAt) {
        await db.refreshSession.update({ where: { id }, data: { revokedAt } });
      },
      async revokeAllForUser(userId, revokedAt) {
        await db.refreshSession.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt },
        });
      },
      async markReplaced(id, replacedById, revokedAt) {
        await db.refreshSession.update({
          where: { id },
          data: { replacedById, revokedAt },
        });
      },
      async setActiveTenant(id, tenantId) {
        await db.refreshSession.update({ where: { id }, data: { activeTenantId: tenantId } });
      },
    },
    resets: {
      async invalidateActive(userId, usedAt) {
        await db.passwordResetToken.updateMany({
          where: { userId, usedAt: null },
          data: { usedAt },
        });
      },
      async create(input) {
        await db.passwordResetToken.create({ data: input });
      },
      async findValid(tokenHash, now) {
        const record = await db.passwordResetToken.findUnique({ where: { tokenHash } });
        if (!record || record.usedAt || record.expiresAt <= now) {
          return null;
        }
        return { id: record.id, userId: record.userId };
      },
      async markUsed(id, usedAt) {
        await db.passwordResetToken.update({ where: { id }, data: { usedAt } });
      },
    },
    tenants: {
      async create(input) {
        const record = await db.tenant.create({
          data: {
            code: input.code,
            slug: input.slug,
            name: input.name,
            email: input.email ?? null,
            phone: input.phone ?? null,
            addressLine1: input.address?.line1 ?? null,
            addressLine2: input.address?.line2 ?? null,
            city: input.address?.city ?? null,
            state: input.address?.state ?? null,
            postalCode: input.address?.postalCode ?? null,
            country: input.address?.country ?? null,
            registrationNumber: input.registrationNumber ?? null,
          },
          include: { settings: true },
        });
        return toTenant(record);
      },
      async update(id, input) {
        try {
          const record = await db.tenant.update({
            where: { id },
            data: {
              ...(input.name !== undefined ? { name: input.name } : {}),
              ...(input.email !== undefined ? { email: input.email } : {}),
              ...(input.phone !== undefined ? { phone: input.phone } : {}),
              ...(input.registrationNumber !== undefined
                ? { registrationNumber: input.registrationNumber }
                : {}),
              ...(input.address?.line1 !== undefined ? { addressLine1: input.address.line1 } : {}),
              ...(input.address?.line2 !== undefined ? { addressLine2: input.address.line2 } : {}),
              ...(input.address?.city !== undefined ? { city: input.address.city } : {}),
              ...(input.address?.state !== undefined ? { state: input.address.state } : {}),
              ...(input.address?.postalCode !== undefined
                ? { postalCode: input.address.postalCode }
                : {}),
              ...(input.address?.country !== undefined ? { country: input.address.country } : {}),
            },
            include: { settings: true },
          });
          return toTenant(record);
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
            return null;
          }
          throw error;
        }
      },
      async findById(id) {
        const record = await db.tenant.findUnique({ where: { id }, include: { settings: true } });
        return record ? toTenant(record) : null;
      },
      async codeTaken(code) {
        const record = await db.tenant.findUnique({ where: { code }, select: { id: true } });
        return record !== null;
      },
      async slugTaken(slug) {
        const record = await db.tenant.findUnique({ where: { slug }, select: { id: true } });
        return record !== null;
      },
      async list(skip, take) {
        const [records, total] = await Promise.all([
          db.tenant.findMany({
            skip,
            take,
            orderBy: { createdAt: 'desc' },
            include: { settings: true },
          }),
          db.tenant.count(),
        ]);
        return { tenants: records.map(toTenant), total };
      },
      async setStatus(id, status) {
        try {
          const record = await db.tenant.update({
            where: { id },
            data: { status },
            include: { settings: true },
          });
          return toTenant(record);
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
            return null;
          }
          throw error;
        }
      },
    },
    memberships: {
      async create(input) {
        const record = await db.tenantUser.create({ data: input });
        return { id: record.id, status: record.status };
      },
      async findByUserAndTenant(userId, tenantId) {
        const record = await db.tenantUser.findUnique({
          where: { tenantId_userId: { tenantId, userId } },
        });
        return record ? { id: record.id, status: record.status } : null;
      },
      async updateStatus(id, status, joinedAt) {
        await db.tenantUser.update({
          where: { id },
          data: { status, ...(joinedAt ? { joinedAt } : {}) },
        });
      },
      async listForUser(userId) {
        const records = await db.tenantUser.findMany({
          where: { userId, status: { not: 'REMOVED' } },
          include: {
            tenant: true,
            userRoles: { include: { role: true } },
          },
          orderBy: { createdAt: 'asc' },
        });
        return records.map((record) => ({
          tenantId: record.tenantId,
          code: record.tenant.code,
          name: record.tenant.name,
          tenantStatus: record.tenant.status,
          membershipId: record.id,
          membershipStatus: record.status,
          roles: record.userRoles.map((assignment) => assignment.role.code),
        }));
      },
      async listForTenant(tenantId) {
        const records = await db.tenantUser.findMany({
          where: { tenantId, status: { not: 'REMOVED' } },
          include: { userRoles: true },
          orderBy: { createdAt: 'asc' },
        });
        return records.map((record) => ({
          membershipId: record.id,
          userId: record.userId,
          status: record.status,
          joinedAt: record.joinedAt,
          roleIds: record.userRoles.map((assignment) => assignment.roleId),
        }));
      },
    },
    access: {
      async createRole(input) {
        const record = await db.role.create({
          data: {
            tenantId: input.tenantId,
            code: input.code,
            name: input.name,
            isSystem: input.isSystem,
          },
        });
        return { id: record.id };
      },
      async createPermission(input) {
        const record = await db.permission.create({
          data: { tenantId: input.tenantId, code: input.code, name: input.name, isSystem: true },
        });
        return { id: record.id };
      },
      async linkRolePermission(input) {
        await db.rolePermission.create({ data: input });
      },
      async assignUserRole(input) {
        const existing = await db.userRole.findFirst({
          where: { tenantUserId: input.tenantUserId, roleId: input.roleId },
        });
        if (!existing) {
          await db.userRole.create({ data: input });
        }
      },
      async findRole(tenantId, code) {
        const record = await db.role.findUnique({
          where: { tenantId_code: { tenantId, code } },
        });
        return record ? { id: record.id } : null;
      },
      async listRoles(tenantId) {
        const records = await db.role.findMany({
          where: { tenantId, status: 'ACTIVE' },
          include: { rolePermissions: { include: { permission: true } }, userRoles: { include: { membership: true } } },
          orderBy: { createdAt: 'asc' },
        });
        return records.map((record) => ({
          id: record.id,
          code: record.code,
          name: record.name,
          description: record.description,
          isSystem: record.isSystem,
          permissions: record.rolePermissions.filter((grant) => grant.permission.status === 'ACTIVE').map((grant) => grant.permission.code),
          memberCount: record.userRoles.filter((assignment) => assignment.membership.status !== 'REMOVED').length,
        }));
      },
      async updateRole(tenantId, roleId, input) {
        await db.role.updateMany({ where: { id: roleId, tenantId }, data: input });
      },
      async deleteRole(tenantId, roleId) {
        await db.role.deleteMany({ where: { id: roleId, tenantId } });
      },
      async setRolePermissions(tenantId, roleId, codes) {
        const permissions = await db.permission.findMany({ where: { tenantId, code: { in: [...codes] } } });
        await db.rolePermission.deleteMany({ where: { tenantId, roleId } });
        if (permissions.length > 0) {
          await db.rolePermission.createMany({ data: permissions.map((permission) => ({ tenantId, roleId, permissionId: permission.id })) });
        }
      },
      async setMemberRoles(tenantId, membershipId, roleIds) {
        await db.userRole.deleteMany({ where: { tenantId, tenantUserId: membershipId } });
        if (roleIds.length > 0) {
          await db.userRole.createMany({ data: roleIds.map((roleId) => ({ tenantId, tenantUserId: membershipId, roleId })) });
        }
      },
      async permissionsForMembership(tenantId, membershipId) {
        const assignments = await db.userRole.findMany({
          where: { tenantId, tenantUserId: membershipId },
          include: {
            role: {
              include: {
                rolePermissions: { include: { permission: true } },
              },
            },
          },
        });
        const roles = assignments
          .filter((assignment) => assignment.role.status === 'ACTIVE')
          .map((assignment) => assignment.role.code);
        const permissions = [
          ...new Set(
            assignments
              .filter((assignment) => assignment.role.status === 'ACTIVE')
              .flatMap((assignment) =>
                assignment.role.rolePermissions
                  .filter((grant) => grant.permission.status === 'ACTIVE')
                  .map((grant) => grant.permission.code),
              ),
          ),
        ];
        return { roles, permissions };
      },
    },
    invitations: {
      async upsertPending(input) {
        const existing = await db.tenantInvitation.findFirst({
          where: { tenantId: input.tenantId, email: input.email, status: 'PENDING' },
        });
        const record = existing
          ? await db.tenantInvitation.update({
              where: { id: existing.id },
              data: {
                roleCode: input.roleCode,
                tokenHash: input.tokenHash,
                invitedById: input.invitedById,
                expiresAt: input.expiresAt,
              },
              include: { tenant: true },
            })
          : await db.tenantInvitation.create({
              data: input,
              include: { tenant: true },
            });
        return {
          id: record.id,
          tenantId: record.tenantId,
          tenantName: record.tenant.name,
          email: record.email,
          roleCode: record.roleCode,
          tokenHash: record.tokenHash,
          status: record.status,
          expiresAt: record.expiresAt,
          invitedById: record.invitedById,
        };
      },
      async findByHash(tokenHash) {
        const record = await db.tenantInvitation.findUnique({
          where: { tokenHash },
          include: { tenant: true },
        });
        return record
          ? {
              id: record.id,
              tenantId: record.tenantId,
              tenantName: record.tenant.name,
              email: record.email,
              roleCode: record.roleCode,
              tokenHash: record.tokenHash,
              status: record.status,
              expiresAt: record.expiresAt,
              invitedById: record.invitedById,
            }
          : null;
      },
      async setStatus(id, status, respondedAt) {
        await db.tenantInvitation.update({
          where: { id },
          data: { status, respondedAt },
        });
      },
      async listPending(tenantId) {
        const records = await db.tenantInvitation.findMany({
          where: { tenantId, status: 'PENDING' },
          include: { tenant: true },
          orderBy: { createdAt: 'desc' },
        });
        return records.map((record) => ({
          id: record.id,
          tenantId: record.tenantId,
          tenantName: record.tenant.name,
          email: record.email,
          roleCode: record.roleCode,
          tokenHash: record.tokenHash,
          status: record.status,
          expiresAt: record.expiresAt,
          invitedById: record.invitedById,
        }));
      },
    },
    settings: {
      async upsert(tenantId, settings) {
        await Promise.all(
          Object.entries(settings).map(([key, value]) =>
            db.tenantSetting.upsert({
              where: { tenantId_key: { tenantId, key } },
              create: { tenantId, key, value },
              update: { value },
            }),
          ),
        );
      },
    },
    plans: {
      async list() {
        const records = await db.subscriptionPlan.findMany({ orderBy: { createdAt: 'desc' } });
        return records.map((record) => ({
          id: record.id,
          code: record.code,
          name: record.name,
          description: record.description,
          billingInterval: record.billingInterval,
          priceAmount: record.priceAmount.toFixed(2),
          currency: record.currency,
          status: record.status,
        }));
      },
      async findById(id) {
        const record = await db.subscriptionPlan.findUnique({ where: { id } });
        return record
          ? {
              id: record.id,
              code: record.code,
              name: record.name,
              description: record.description,
              billingInterval: record.billingInterval,
              priceAmount: record.priceAmount.toFixed(2),
              currency: record.currency,
              status: record.status,
            }
          : null;
      },
      async findByCode(code) {
        const record = await db.subscriptionPlan.findUnique({ where: { code } });
        return record
          ? {
              id: record.id,
              code: record.code,
              name: record.name,
              description: record.description,
              billingInterval: record.billingInterval,
              priceAmount: record.priceAmount.toFixed(2),
              currency: record.currency,
              status: record.status,
            }
          : null;
      },
      async create(input) {
        try {
          const record = await db.subscriptionPlan.create({
            data: {
              ...input,
              priceAmount: new Prisma.Decimal(input.priceAmount),
            },
          });
          return {
            id: record.id,
            code: record.code,
            name: record.name,
            description: record.description,
            billingInterval: record.billingInterval,
            priceAmount: record.priceAmount.toFixed(2),
            currency: record.currency,
            status: record.status,
          };
        } catch (error) {
          if (isUniqueConflict(error)) {
            throw new AppError(409, 'PLAN_CODE_IN_USE', 'A plan with this code already exists.');
          }
          throw error;
        }
      },
      async update(id, input) {
        try {
          const record = await db.subscriptionPlan.update({
            where: { id },
            data: {
              ...(input.name !== undefined ? { name: input.name } : {}),
              ...(input.description !== undefined ? { description: input.description } : {}),
              ...(input.billingInterval !== undefined
                ? { billingInterval: input.billingInterval }
                : {}),
              ...(input.priceAmount !== undefined
                ? { priceAmount: new Prisma.Decimal(input.priceAmount) }
                : {}),
              ...(input.currency !== undefined ? { currency: input.currency } : {}),
              ...(input.status !== undefined ? { status: input.status } : {}),
            },
          });
          return {
            id: record.id,
            code: record.code,
            name: record.name,
            description: record.description,
            billingInterval: record.billingInterval,
            priceAmount: record.priceAmount.toFixed(2),
            currency: record.currency,
            status: record.status,
          };
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
            return null;
          }
          throw error;
        }
      },
    },
    leads: {
      async allocateNumber(tenantId, year) {
        const id = randomUUID();
        await db.$executeRaw`
          INSERT INTO lead_sequences (id, tenant_id, sequence_year, last_number, created_at, updated_at)
          VALUES (${id}, ${tenantId}, ${year}, LAST_INSERT_ID(1), NOW(3), NOW(3))
          ON DUPLICATE KEY UPDATE last_number = LAST_INSERT_ID(last_number + 1), updated_at = NOW(3)
        `;
        const rows = await db.$queryRaw<Array<{ value: bigint | number }>>`SELECT LAST_INSERT_ID() AS value`;
        const value = Number(rows[0]?.value ?? 0);
        if (!Number.isInteger(value) || value < 1) {
          throw new AppError(500, 'LEAD_CODE_FAILED', 'A lead code could not be reserved.');
        }
        return value;
      },
      async insert(input) {
        try {
          const record = await db.lead.create({
            data: {
              tenantId: input.tenantId,
              code: input.code,
              status: input.status,
              createdById: input.createdById,
              updatedById: input.updatedById,
              ...leadColumns(input),
              statusEvents: {
                create: {
                  fromStatus: null,
                  toStatus: input.status,
                  changedById: input.createdById,
                },
              },
            },
          });
          return toLead(record);
        } catch (error) {
          if (isUniqueConflict(error)) {
            throw new AppError(409, 'LEAD_CODE_CONFLICT', 'That lead code is already in use.');
          }
          throw error;
        }
      },
      async update(tenantId, id, input) {
        const current = await db.lead.findFirst({ where: { id, tenantId } });
        if (!current) {
          return null;
        }
        const record = await db.lead.update({
          where: { id },
          data: {
            ...leadColumns(input),
            updatedById: input.updatedById,
          },
        });
        return toLead(record);
      },
      async findById(tenantId, id) {
        const record = await db.lead.findFirst({ where: { id, tenantId } });
        return record ? toLead(record) : null;
      },
      async list(tenantId, query) {
        const where = leadWhere(tenantId, query);
        const [records, total] = await Promise.all([
          db.lead.findMany({
            where,
            orderBy: leadOrder(query),
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          }),
          db.lead.count({ where }),
        ]);
        return { items: records.map((record) => toLead(record)), total };
      },
      async summary(tenantId) {
        const open = { tenantId, archivedAt: null } as const;
        const [total, fresh, active, qualified] = await Promise.all([
          db.lead.count({ where: open }),
          db.lead.count({ where: { ...open, status: 'NEW' } }),
          db.lead.count({ where: { ...open, status: { in: [...ACTIVE_LEAD_STATUSES] } } }),
          db.lead.count({ where: { ...open, status: 'QUALIFIED' } }),
        ]);
        return { total, fresh, active, qualified };
      },
      async breakdown(tenantId, today) {
        const open = { tenantId, archivedAt: null } as const;
        const [statusRows, sourceRows, followUpsToday] = await Promise.all([
          db.lead.groupBy({ by: ['status'], where: open, _count: { _all: true } }),
          db.lead.groupBy({ by: ['source'], where: open, _count: { _all: true } }),
          db.lead.count({ where: { ...open, nextFollowUpDate: dateOnly(today) } }),
        ]);
        return {
          byStatus: Object.fromEntries(statusRows.map((row) => [row.status, row._count._all])),
          bySource: Object.fromEntries(sourceRows.map((row) => [row.source, row._count._all])),
          followUpsToday,
        };
      },
      async findDuplicates(tenantId, keys, excludeId) {
        const matches: Prisma.LeadWhereInput[] = [
          { companyNameKey: keys.companyNameKey },
          { projectNameKey: keys.projectNameKey },
        ];
        if (keys.emailKey) {
          matches.push({ emailKey: keys.emailKey });
        }
        if (keys.mobileKey) {
          matches.push({ mobileKey: keys.mobileKey });
        }
        const records = await db.lead.findMany({
          where: {
            tenantId,
            ...(excludeId ? { id: { not: excludeId } } : {}),
            OR: matches,
          },
          take: 10,
          orderBy: { createdAt: 'desc' },
        });
        return records.map((record) => toLead(record));
      },
      async setStatus(input) {
        try {
          const current = await db.lead.findFirst({ where: { id: input.leadId, tenantId: input.tenantId } });
          if (!current) {
            return null;
          }
          const record = await db.lead.update({
            where: { id: input.leadId },
            data: {
              status: input.status,
              updatedById: input.changedById,
              statusEvents: {
                create: {
                  fromStatus: current.status,
                  toStatus: input.status,
                  remarks: input.remarks,
                  changedById: input.changedById,
                },
              },
            },
          });
          return toLead(record);
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
            return null;
          }
          throw error;
        }
      },
      async archive(tenantId, id, archivedById) {
        const current = await db.lead.findFirst({ where: { id, tenantId } });
        if (!current) {
          return null;
        }
        const record = await db.lead.update({
          where: { id },
          data: { archivedAt: new Date(), archivedById, updatedById: archivedById },
        });
        return toLead(record);
      },
      async listStatusHistory(tenantId, leadId) {
        const records = await db.leadStatusHistory.findMany({
          where: { tenantId, leadId },
          orderBy: { createdAt: 'asc' },
        });
        return records.map((record) => ({
          id: record.id,
          tenantId: record.tenantId,
          leadId: record.leadId,
          fromStatus: record.fromStatus,
          toStatus: record.toStatus,
          remarks: record.remarks,
          changedById: record.changedById,
          createdAt: record.createdAt,
        }));
      },
      async countDocuments(tenantId, leadId) {
        return db.leadDocument.count({ where: { tenantId, leadId } });
      },
      async addDocument(input) {
        return db.leadDocument.create({ data: input });
      },
      async listDocuments(tenantId, leadId) {
        return db.leadDocument.findMany({
          where: { tenantId, leadId },
          orderBy: { createdAt: 'desc' },
        });
      },
      async findDocument(tenantId, leadId, documentId) {
        return db.leadDocument.findFirst({ where: { id: documentId, tenantId, leadId } });
      },
      async listOwners(tenantId) {
        const memberships = await db.tenantUser.findMany({
          where: { tenantId, status: 'ACTIVE', user: { status: 'ACTIVE' } },
          include: { user: true },
        });
        return memberships
          .map((membership) => ({
            id: membership.user.id,
            firstName: membership.user.firstName,
            lastName: membership.user.lastName,
            email: membership.user.email,
          }))
          .sort((left, right) => left.email.localeCompare(right.email));
      },
      async setNextFollowUp(tenantId, leadId, date, updatedById) {
        await db.lead.updateMany({
          where: { id: leadId, tenantId },
          data: { nextFollowUpDate: date ? dateOnly(date) : null, updatedById },
        });
      },
      async listFollowUpsDue(tenantId, range) {
        const due: Prisma.DateTimeNullableFilter = { not: null };
        if (range.from) {
          due.gte = dateOnly(range.from);
        }
        if (range.to) {
          due.lte = dateOnly(range.to);
        }
        const records = await db.lead.findMany({
          where: {
            tenantId,
            archivedAt: null,
            status: { notIn: ['WON', 'LOST', 'UNQUALIFIED'] },
            nextFollowUpDate: due,
            ...(range.ownerUserId ? { ownerUserId: range.ownerUserId } : {}),
          },
          orderBy: [{ nextFollowUpDate: 'asc' }, { code: 'asc' }],
          take: range.limit,
        });
        return records.map((record) => toLead(record));
      },
      async findManyByIds(tenantId, ids) {
        if (ids.length === 0) {
          return [];
        }
        const records = await db.lead.findMany({ where: { tenantId, id: { in: [...ids] } } });
        return records.map((record) => toLead(record));
      },
    },
    ...bindBdStore(db),
    ...bindProjectStore(db),
    ...bindMasterStore(db),
    ...bindIndentStore(db),
    ...bindProcurementStore(db),
    ...bindReceiptsStore(db),
    ...bindHrStore(db),
    audit: {
      async write(input) {
        await db.auditLog.create({
          data: {
            tenantId: input.tenantId,
            actorUserId: input.actorUserId,
            action: input.action,
            entityType: input.entityType,
            entityId: input.entityId,
            metadata: input.metadata ?? Prisma.JsonNull,
            ipAddress: input.meta.ipAddress,
            userAgent: input.meta.userAgent,
          },
        });
      },
      async listForEntity(tenantId, entityType, entityId) {
        const records = await db.auditLog.findMany({
          where: { tenantId, entityType, entityId },
          orderBy: { createdAt: 'desc' },
          take: 100,
        });
        return records.map((record) => ({
          id: record.id,
          action: record.action,
          entityType: record.entityType,
          entityId: record.entityId,
          actorUserId: record.actorUserId,
          metadata: metadataOf(record.metadata),
          createdAt: record.createdAt,
        }));
      },
      async list(tenantId, query) {
        const where: Prisma.AuditLogWhereInput = {
          tenantId,
          ...(query.entityType ? { entityType: query.entityType } : {}),
          ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
          ...(query.from || query.to ? { createdAt: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lt: query.to } : {}) } } : {}),
        };
        const [records, total] = await Promise.all([
          db.auditLog.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
          db.auditLog.count({ where }),
        ]);
        return {
          items: records.map((record) => ({
            id: record.id,
            action: record.action,
            entityType: record.entityType,
            entityId: record.entityId,
            actorUserId: record.actorUserId,
            metadata: metadataOf(record.metadata),
            createdAt: record.createdAt,
          })),
          total,
        };
      },
    },
    transaction(work) {
      if (db !== root) {
        return work(store);
      }
      return root.$transaction((transaction) => work(bind(transaction, root)));
    },
  };

  return store;
}

export function createPrismaStore(): DataStore {
  return bind(prisma, prisma);
}
