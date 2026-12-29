import { HR_LABELS, HR_UNIQUE_KEYS, type HrFilter, type HrTable, type HrTableName, type HrTables } from '../../shared/types/hr.js';
import { OFFICE_TABLES, type OfficeTableName, type OfficeTables } from '../../shared/types/office.js';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors/app-error.js';
import type { DataStore, TenantProfileInput } from '../../shared/types/data-store.js';
import type { ApprovalStepRecord, IndentLineRecord, IndentRecord, IndentStatus } from '../../shared/types/indents.js';
import type {
  PoLineRecord,
  PoRevisionRecord,
  PoStatus,
  PurchaseOrderRecord,
  RfqLineRecord,
  RfqQuoteRecord,
  RfqRecord,
  RfqStatus,
  RfqVendorRecord,
} from '../../shared/types/procurement.js';
import type {
  GrnLineRecord,
  GrnRecord,
  GrnStatus,
  InvoiceLineRecord,
  InvoiceRecord,
  InvoiceStatus,
  PaymentRecord,
  PaymentStatus,
} from '../../shared/types/receipts.js';
import type {
  BoqItemRecord,
  BoqLineRecord,
  BoqVersionRecord,
  CategoryRecord,
  MaterialRecord,
  VendorApprovalRecord,
  VendorDocumentRecord,
  VendorRecord,
} from '../../shared/types/masters.js';
import {
  isActiveAssignment,
  type MilestoneRecord,
  type ProjectApprovalRecord,
  type ProjectRecord,
  type ProjectStatus,
  type RiskRecord,
  type TeamMemberRecord,
} from '../../shared/types/projects.js';
import { sumMoney } from '../../shared/utils/decimal.js';
import type { FollowUpRecord, OpportunityRecord, QuotationContent, QuotationRecord, TenderRecord, TenderStatus } from '../../shared/types/bd.js';
import { ACTIVE_LEAD_STATUSES, type AuditEntry, type LeadDocumentRecord, type LeadRecord, type LeadSortField, type LeadSource, type LeadStatus, type LeadStatusEvent } from '../../shared/types/leads.js';
import type {
  InvitationRecord,
  MembershipStatus,
  PlanRecord,
  PublicUser,
  SessionRecord,
  TenantRecord,
  UserWithSecret,
} from '../../shared/types/records.js';

type RoleRow = { id: string; tenantId: string; code: string; name: string; description?: string | null; isSystem: boolean; status: 'ACTIVE' | 'INACTIVE' };
type PermissionRow = { id: string; tenantId: string; code: string; name: string; status: 'ACTIVE' | 'INACTIVE' };
type MembershipRow = { id: string; tenantId: string; userId: string; status: MembershipStatus; joinedAt: Date | null };
type ResetRow = { id: string; userId: string; tokenHash: string; expiresAt: Date; usedAt: Date | null };
type SequenceRow = { tenantId: string; year: number; lastNumber: number };
type StoredAudit = AuditEntry & { tenantId: string | null };

type State = {
  users: UserWithSecret[];
  sessions: SessionRecord[];
  resets: ResetRow[];
  tenants: TenantRecord[];
  memberships: MembershipRow[];
  roles: RoleRow[];
  permissions: PermissionRow[];
  rolePermissions: { tenantId: string; roleId: string; permissionId: string }[];
  userRoles: { tenantId: string; tenantUserId: string; roleId: string }[];
  invitations: InvitationRecord[];
  plans: PlanRecord[];
  leads: LeadRecord[];
  sequences: SequenceRow[];
  statusEvents: LeadStatusEvent[];
  documents: LeadDocumentRecord[];
  audits: StoredAudit[];
  docSequences: { tenantId: string; kind: string; year: number; lastNumber: number }[];
  followUps: FollowUpRecord[];
  opportunities: OpportunityRecord[];
  tenders: TenderRecord[];
  quotations: QuotationRecord[];
  projects: ProjectRecord[];
  team: TeamMemberRecord[];
  projectApprovals: ProjectApprovalRecord[];
  milestones: MilestoneRecord[];
  risks: RiskRecord[];
  categories: CategoryRecord[];
  materials: MaterialRecord[];
  vendors: VendorRecord[];
  vendorDocuments: VendorDocumentRecord[];
  vendorApprovals: VendorApprovalRecord[];
  boqItems: BoqItemRecord[];
  boqVersions: BoqVersionRecord[];
  boqLines: BoqLineRecord[];
  indents: IndentRecord[];
  indentLines: IndentLineRecord[];
  approvalSteps: ApprovalStepRecord[];
  rfqs: RfqRecord[];
  rfqLines: RfqLineRecord[];
  rfqVendors: RfqVendorRecord[];
  rfqQuotes: RfqQuoteRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  poLines: PoLineRecord[];
  poRevisions: (PoRevisionRecord & { tenantId: string })[];
  grns: GrnRecord[];
  grnLines: GrnLineRecord[];
  invoices: InvoiceRecord[];
  invoiceLines: InvoiceLineRecord[];
  payments: PaymentRecord[];
  hr: { [K in HrTableName]: HrTables[K][] };
  office: { [K in OfficeTableName]: OfficeTables[K][] };
};

function emptyState(): State {
  return {
    users: [],
    sessions: [],
    resets: [],
    tenants: [],
    memberships: [],
    roles: [],
    permissions: [],
    rolePermissions: [],
    userRoles: [],
    invitations: [],
    plans: [],
    leads: [],
    sequences: [],
    statusEvents: [],
    documents: [],
    audits: [],
    docSequences: [],
    followUps: [],
    opportunities: [],
    tenders: [],
    quotations: [],
    projects: [],
    team: [],
    projectApprovals: [],
    milestones: [],
    risks: [],
    categories: [],
    materials: [],
    vendors: [],
    vendorDocuments: [],
    vendorApprovals: [],
    boqItems: [],
    boqVersions: [],
    boqLines: [],
    indents: [],
    indentLines: [],
    approvalSteps: [],
    rfqs: [],
    rfqLines: [],
    rfqVendors: [],
    rfqQuotes: [],
    purchaseOrders: [],
    poLines: [],
    poRevisions: [],
    grns: [],
    grnLines: [],
    invoices: [],
    invoiceLines: [],
    payments: [],
    hr: {
      masters: [],
      sites: [],
      employees: [],
      events: [],
      assignments: [],
      punches: [],
      regularisations: [],
      holidays: [],
      leaveTypes: [],
      allocations: [],
      leaveRequests: [],
    },
    office: {
      poCharges: [],
      poTemplates: [],
      payComponents: [],
      salaryStructures: [],
      payrollRuns: [],
      payslips: [],
      notifications: [],
      emails: [],
      documents: [],
      accountingEntries: [],
    },
  };
}

function publicUser(user: UserWithSecret): PublicUser {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    status: user.status,
    platformRole: user.platformRole,
  };
}

function sortValue(lead: LeadRecord, field: LeadSortField): string | number | null {
  if (field === 'expectedValue') {
    return lead.expectedValue === null ? null : Number(lead.expectedValue);
  }
  if (field === 'createdAt') {
    return lead.createdAt.getTime();
  }
  return lead[field];
}

function compareLeads(left: LeadRecord, right: LeadRecord, field: LeadSortField, direction: 'asc' | 'desc'): number {
  const a = sortValue(left, field);
  const b = sortValue(right, field);
  let result = 0;
  if (a === null && b === null) {
    result = 0;
  } else if (a === null) {
    result = 1;
  } else if (b === null) {
    result = -1;
  } else if (typeof a === 'number' && typeof b === 'number') {
    result = a - b;
  } else {
    result = String(a).localeCompare(String(b));
  }
  return direction === 'asc' ? result : -result;
}

function addressFrom(input: TenantProfileInput['address']) {
  return {
    line1: input?.line1 ?? null,
    line2: input?.line2 ?? null,
    city: input?.city ?? null,
    state: input?.state ?? null,
    postalCode: input?.postalCode ?? null,
    country: input?.country ?? null,
  };
}

export class MemoryStore implements DataStore {
  private state: State = emptyState();
  private queue: Promise<unknown> = Promise.resolve();

  /** Test helper: give one permission to a company role, creating the permission row if needed. */
  revokePermission(tenantId: string, roleCode: string, code: string): void {
    const role = this.state.roles.find((item) => item.tenantId === tenantId && item.code === roleCode);
    const permission = this.state.permissions.find((item) => item.tenantId === tenantId && item.code === code);
    this.state.rolePermissions = this.state.rolePermissions.filter((item) => item.roleId !== role?.id || item.permissionId !== permission?.id);
  }

  grantPermission(tenantId: string, roleCode: string, code: string): void {
    const role = this.state.roles.find((item) => item.tenantId === tenantId && item.code === roleCode);
    if (!role) {
      throw new Error('Role was not found.');
    }
    let permission = this.state.permissions.find((item) => item.tenantId === tenantId && item.code === code);
    if (!permission) {
      permission = { id: randomUUID(), tenantId, code, name: code, status: 'ACTIVE' };
      this.state.permissions.push(permission);
    }
    const permissionId = permission.id;
    if (!this.state.rolePermissions.some((item) => item.roleId === role.id && item.permissionId === permissionId)) {
      this.state.rolePermissions.push({ tenantId, roleId: role.id, permissionId });
    }
  }

  grantSuperAdmin(userId: string): void {
    const user = this.state.users.find((item) => item.id === userId);
    if (!user) {
      throw new Error('User was not found.');
    }
    user.platformRole = 'SUPER_ADMIN';
  }

  readonly users: DataStore['users'] = {
    findByEmail: async (email) => this.state.users.find((user) => user.email === email) ?? null,
    findById: async (id) => this.state.users.find((user) => user.id === id) ?? null,
    findManyByIds: async (ids) => {
      const wanted = new Set(ids);
      return this.state.users.filter((user) => wanted.has(user.id)).map((user) => publicUser(user));
    },
    create: async (input) => {
      if (this.state.users.some((user) => user.email === input.email)) {
        throw new AppError(409, 'EMAIL_IN_USE', 'An account with this email already exists.');
      }
      const user: UserWithSecret = { id: randomUUID(), ...input };
      this.state.users.push(user);
      return user;
    },
    updatePassword: async (id, passwordHash, activateInvited) => {
      const user = this.state.users.find((item) => item.id === id);
      if (!user) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User was not found.');
      }
      user.passwordHash = passwordHash;
      if (activateInvited && user.status === 'INVITED') {
        user.status = 'ACTIVE';
      }
    },
    list: async (skip, take) => {
      const users = this.state.users.slice(skip, skip + take).map((user) => ({
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        status: user.status,
        platformRole: user.platformRole,
      }));
      return { users, total: this.state.users.length };
    },
  };

  readonly sessions: DataStore['sessions'] = {
    create: async (input) => {
      const session: SessionRecord = {
        id: randomUUID(),
        userId: input.userId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
        revokedAt: null,
        replacedById: null,
        activeTenantId: input.activeTenantId,
      };
      this.state.sessions.push(session);
      return session;
    },
    findById: async (id) => this.state.sessions.find((session) => session.id === id) ?? null,
    findByTokenHash: async (tokenHash) =>
      this.state.sessions.find((session) => session.tokenHash === tokenHash) ?? null,
    revoke: async (id, revokedAt) => {
      const session = this.state.sessions.find((item) => item.id === id);
      if (session) {
        session.revokedAt = revokedAt;
      }
    },
    revokeAllForUser: async (userId, revokedAt) => {
      for (const session of this.state.sessions) {
        if (session.userId === userId && !session.revokedAt) {
          session.revokedAt = revokedAt;
        }
      }
    },
    markReplaced: async (id, replacedById, revokedAt) => {
      const session = this.state.sessions.find((item) => item.id === id);
      if (session) {
        session.replacedById = replacedById;
        session.revokedAt = revokedAt;
      }
    },
    setActiveTenant: async (id, tenantId) => {
      const session = this.state.sessions.find((item) => item.id === id);
      if (session) {
        session.activeTenantId = tenantId;
      }
    },
  };

  readonly resets: DataStore['resets'] = {
    invalidateActive: async (userId, usedAt) => {
      for (const reset of this.state.resets) {
        if (reset.userId === userId && !reset.usedAt) {
          reset.usedAt = usedAt;
        }
      }
    },
    create: async (input) => {
      this.state.resets.push({ id: randomUUID(), usedAt: null, ...input });
    },
    findValid: async (tokenHash, now) => {
      const reset = this.state.resets.find((item) => item.tokenHash === tokenHash);
      if (!reset || reset.usedAt || reset.expiresAt <= now) {
        return null;
      }
      return { id: reset.id, userId: reset.userId };
    },
    markUsed: async (id, usedAt) => {
      const reset = this.state.resets.find((item) => item.id === id);
      if (reset) {
        reset.usedAt = usedAt;
      }
    },
  };

  readonly tenants: DataStore['tenants'] = {
    create: async (input) => {
      const tenant: TenantRecord = {
        id: randomUUID(),
        code: input.code,
        slug: input.slug,
        name: input.name,
        email: input.email ?? null,
        phone: input.phone ?? null,
        address: addressFrom(input.address),
        registrationNumber: input.registrationNumber ?? null,
        status: 'ACTIVE',
        settings: { ...(input.settings ?? {}) },
        createdAt: new Date(),
      };
      this.state.tenants.push(tenant);
      return tenant;
    },
    update: async (id, input) => {
      const tenant = this.state.tenants.find((item) => item.id === id);
      if (!tenant) {
        return null;
      }
      if (input.name !== undefined) {
        tenant.name = input.name;
      }
      if (input.email !== undefined) {
        tenant.email = input.email;
      }
      if (input.phone !== undefined) {
        tenant.phone = input.phone;
      }
      if (input.registrationNumber !== undefined) {
        tenant.registrationNumber = input.registrationNumber;
      }
      if (input.address) {
        tenant.address = {
          line1: input.address.line1 ?? tenant.address.line1,
          line2: input.address.line2 ?? tenant.address.line2,
          city: input.address.city ?? tenant.address.city,
          state: input.address.state ?? tenant.address.state,
          postalCode: input.address.postalCode ?? tenant.address.postalCode,
          country: input.address.country ?? tenant.address.country,
        };
      }
      return tenant;
    },
    findById: async (id) => this.state.tenants.find((tenant) => tenant.id === id) ?? null,
    codeTaken: async (code) => this.state.tenants.some((tenant) => tenant.code === code),
    slugTaken: async (slug) => this.state.tenants.some((tenant) => tenant.slug === slug),
    list: async (skip, take) => ({
      tenants: this.state.tenants.slice(skip, skip + take),
      total: this.state.tenants.length,
    }),
    setStatus: async (id, status) => {
      const tenant = this.state.tenants.find((item) => item.id === id);
      if (!tenant) {
        return null;
      }
      tenant.status = status;
      return tenant;
    },
  };

  readonly memberships: DataStore['memberships'] = {
    create: async (input) => {
      const membership: MembershipRow = { id: randomUUID(), ...input };
      this.state.memberships.push(membership);
      return { id: membership.id, status: membership.status };
    },
    findByUserAndTenant: async (userId, tenantId) => {
      const membership = this.state.memberships.find(
        (item) => item.userId === userId && item.tenantId === tenantId,
      );
      return membership ? { id: membership.id, status: membership.status } : null;
    },
    updateStatus: async (id, status, joinedAt) => {
      const membership = this.state.memberships.find((item) => item.id === id);
      if (!membership) {
        return;
      }
      membership.status = status;
      if (joinedAt) {
        membership.joinedAt = joinedAt;
      }
    },
    listForUser: async (userId) =>
      this.state.memberships
        .filter((membership) => membership.userId === userId && membership.status !== 'REMOVED')
        .map((membership) => {
          const tenant = this.state.tenants.find((item) => item.id === membership.tenantId);
          const roles = this.state.userRoles
            .filter((assignment) => assignment.tenantUserId === membership.id)
            .map((assignment) => this.state.roles.find((role) => role.id === assignment.roleId)?.code)
            .filter((code): code is string => Boolean(code));
          return {
            tenantId: membership.tenantId,
            code: tenant?.code ?? '',
            name: tenant?.name ?? '',
            tenantStatus: tenant?.status ?? 'ACTIVE',
            membershipId: membership.id,
            membershipStatus: membership.status,
            roles,
          };
        }),
    listForTenant: async (tenantId) =>
      this.state.memberships
        .filter((membership) => membership.tenantId === tenantId && membership.status !== 'REMOVED')
        .map((membership) => ({
          membershipId: membership.id,
          userId: membership.userId,
          status: membership.status,
          joinedAt: membership.joinedAt,
          roleIds: this.state.userRoles.filter((item) => item.tenantUserId === membership.id).map((item) => item.roleId),
        })),
  };

  readonly access: DataStore['access'] = {
    createRole: async (input) => {
      const role: RoleRow = { id: randomUUID(), status: 'ACTIVE', ...input };
      this.state.roles.push(role);
      return { id: role.id };
    },
    createPermission: async (input) => {
      const permission: PermissionRow = { id: randomUUID(), status: 'ACTIVE', ...input };
      this.state.permissions.push(permission);
      return { id: permission.id };
    },
    linkRolePermission: async (input) => {
      this.state.rolePermissions.push(input);
    },
    assignUserRole: async (input) => {
      const exists = this.state.userRoles.some(
        (assignment) =>
          assignment.tenantUserId === input.tenantUserId && assignment.roleId === input.roleId,
      );
      if (!exists) {
        this.state.userRoles.push(input);
      }
    },
    findRole: async (tenantId, code) => {
      const role = this.state.roles.find((item) => item.tenantId === tenantId && item.code === code);
      return role ? { id: role.id } : null;
    },
    listRoles: async (tenantId) =>
      this.state.roles
        .filter((role) => role.tenantId === tenantId && role.status === 'ACTIVE')
        .map((role) => ({
          id: role.id,
          code: role.code,
          name: role.name,
          description: role.description ?? null,
          isSystem: role.isSystem,
          permissions: this.state.rolePermissions
            .filter((grant) => grant.roleId === role.id)
            .flatMap((grant) => this.state.permissions.filter((permission) => permission.id === grant.permissionId).map((permission) => permission.code)),
          memberCount: this.state.userRoles.filter(
            (item) => item.roleId === role.id && this.state.memberships.some((member) => member.id === item.tenantUserId && member.status !== 'REMOVED'),
          ).length,
        })),
    updateRole: async (tenantId, roleId, input) => {
      const role = this.state.roles.find((item) => item.tenantId === tenantId && item.id === roleId);
      if (role) {
        Object.assign(role, input);
      }
    },
    deleteRole: async (tenantId, roleId) => {
      this.state.roles = this.state.roles.filter((role) => !(role.tenantId === tenantId && role.id === roleId));
      this.state.rolePermissions = this.state.rolePermissions.filter((grant) => grant.roleId !== roleId);
      this.state.userRoles = this.state.userRoles.filter((item) => item.roleId !== roleId);
    },
    setRolePermissions: async (tenantId, roleId, codes) => {
      this.state.rolePermissions = this.state.rolePermissions.filter((grant) => grant.roleId !== roleId);
      for (const permission of this.state.permissions.filter((item) => item.tenantId === tenantId && codes.includes(item.code))) {
        this.state.rolePermissions.push({ tenantId, roleId, permissionId: permission.id });
      }
    },
    setMemberRoles: async (tenantId, membershipId, roleIds) => {
      this.state.userRoles = this.state.userRoles.filter((item) => item.tenantUserId !== membershipId);
      for (const roleId of roleIds) {
        this.state.userRoles.push({ tenantId, tenantUserId: membershipId, roleId });
      }
    },
    permissionsForMembership: async (tenantId, membershipId) => {
      const assignments = this.state.userRoles.filter(
        (assignment) => assignment.tenantId === tenantId && assignment.tenantUserId === membershipId,
      );
      const roles = assignments
        .map((assignment) => this.state.roles.find((role) => role.id === assignment.roleId))
        .filter((role): role is RoleRow => Boolean(role && role.status === 'ACTIVE'))
        .map((role) => role.code);
      const permissions = [
        ...new Set(
          assignments.flatMap((assignment) => {
            const role = this.state.roles.find((item) => item.id === assignment.roleId);
            if (!role || role.status !== 'ACTIVE') {
              return [];
            }
            return this.state.rolePermissions
              .filter((grant) => grant.roleId === role.id)
              .map((grant) => this.state.permissions.find((permission) => permission.id === grant.permissionId))
              .filter((permission): permission is PermissionRow => Boolean(permission && permission.status === 'ACTIVE'))
              .map((permission) => permission.code);
          }),
        ),
      ];
      return { roles, permissions };
    },
  };

  readonly invitations: DataStore['invitations'] = {
    upsertPending: async (input) => {
      const tenant = this.state.tenants.find((item) => item.id === input.tenantId);
      const existing = this.state.invitations.find(
        (invitation) =>
          invitation.tenantId === input.tenantId &&
          invitation.email === input.email &&
          invitation.status === 'PENDING',
      );
      if (existing) {
        existing.roleCode = input.roleCode;
        existing.tokenHash = input.tokenHash;
        existing.invitedById = input.invitedById;
        existing.expiresAt = input.expiresAt;
        return existing;
      }
      const invitation: InvitationRecord = {
        id: randomUUID(),
        tenantId: input.tenantId,
        tenantName: tenant?.name ?? '',
        email: input.email,
        roleCode: input.roleCode,
        tokenHash: input.tokenHash,
        status: 'PENDING',
        expiresAt: input.expiresAt,
        invitedById: input.invitedById,
      };
      this.state.invitations.push(invitation);
      return invitation;
    },
    findByHash: async (tokenHash) =>
      this.state.invitations.find((invitation) => invitation.tokenHash === tokenHash) ?? null,
    setStatus: async (id, status, _respondedAt) => {
      const invitation = this.state.invitations.find((item) => item.id === id);
      if (invitation) {
        invitation.status = status;
      }
    },
    listPending: async (tenantId) => this.state.invitations.filter((item) => item.tenantId === tenantId && item.status === 'PENDING'),
  };

  readonly settings: DataStore['settings'] = {
    upsert: async (tenantId, settings) => {
      const tenant = this.state.tenants.find((item) => item.id === tenantId);
      if (tenant) {
        tenant.settings = { ...tenant.settings, ...settings };
      }
    },
  };

  readonly plans: DataStore['plans'] = {
    list: async () => this.state.plans,
    findById: async (id) => this.state.plans.find((plan) => plan.id === id) ?? null,
    findByCode: async (code) => this.state.plans.find((plan) => plan.code === code) ?? null,
    create: async (input) => {
      if (this.state.plans.some((plan) => plan.code === input.code)) {
        throw new AppError(409, 'PLAN_CODE_IN_USE', 'A plan with this code already exists.');
      }
      const plan: PlanRecord = { id: randomUUID(), status: 'ACTIVE', ...input };
      this.state.plans.push(plan);
      return plan;
    },
    update: async (id, input) => {
      const plan = this.state.plans.find((item) => item.id === id);
      if (!plan) {
        return null;
      }
      if (input.name !== undefined) {
        plan.name = input.name;
      }
      if (input.description !== undefined) {
        plan.description = input.description;
      }
      if (input.billingInterval !== undefined) {
        plan.billingInterval = input.billingInterval;
      }
      if (input.priceAmount !== undefined) {
        plan.priceAmount = input.priceAmount;
      }
      if (input.currency !== undefined) {
        plan.currency = input.currency;
      }
      if (input.status !== undefined) {
        plan.status = input.status;
      }
      return plan;
    },
  };

  readonly audit: DataStore['audit'] = {
    write: async (input) => {
      this.state.audits.push({
        id: randomUUID(),
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        metadata: input.metadata ?? {},
        createdAt: new Date(),
      });
    },
    listForEntity: async (tenantId, entityType, entityId) =>
      this.state.audits
        .filter((entry) => entry.tenantId === tenantId && entry.entityType === entityType && entry.entityId === entityId)
        .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
        .slice(0, 100)
        .map(({ tenantId: _tenantId, ...entry }) => entry),
    list: async (tenantId, query) => {
      const matches = this.state.audits
        .filter(
          (entry) =>
            entry.tenantId === tenantId &&
            (!query.entityType || entry.entityType === query.entityType) &&
            (!query.actorUserId || entry.actorUserId === query.actorUserId) &&
            (!query.from || entry.createdAt >= query.from) &&
            (!query.to || entry.createdAt < query.to),
        )
        .reverse()
        .map(({ tenantId: _tenantId, ...entry }) => entry);
      const start = (query.page - 1) * query.pageSize;
      return { items: matches.slice(start, start + query.pageSize), total: matches.length };
    },
  };

  readonly leads: DataStore['leads'] = {
    allocateNumber: async (tenantId, year) => {
      let row = this.state.sequences.find((item) => item.tenantId === tenantId && item.year === year);
      if (!row) {
        row = { tenantId, year, lastNumber: 0 };
        this.state.sequences.push(row);
      }
      row.lastNumber += 1;
      return row.lastNumber;
    },
    insert: async (input) => {
      if (this.state.leads.some((lead) => lead.tenantId === input.tenantId && lead.code === input.code)) {
        throw new AppError(409, 'LEAD_CODE_CONFLICT', 'That lead code is already in use.');
      }
      const now = new Date();
      const record: LeadRecord = {
        ...input,
        id: randomUUID(),
        archivedAt: null,
        archivedById: null,
        createdAt: now,
        updatedAt: now,
      };
      this.state.leads.push(record);
      this.state.statusEvents.push({
        id: randomUUID(),
        tenantId: record.tenantId,
        leadId: record.id,
        fromStatus: null,
        toStatus: record.status,
        remarks: null,
        changedById: record.createdById,
        createdAt: now,
      });
      return record;
    },
    update: async (tenantId, id, input) => {
      const lead = this.state.leads.find((item) => item.tenantId === tenantId && item.id === id);
      if (!lead) {
        return null;
      }
      Object.assign(lead, input, { updatedAt: new Date() });
      return lead;
    },
    findById: async (tenantId, id) => this.state.leads.find((lead) => lead.tenantId === tenantId && lead.id === id) ?? null,
    list: async (tenantId, query) => {
      const filtered = this.state.leads.filter((lead) => {
        if (lead.tenantId !== tenantId) {
          return false;
        }
        if (!query.includeArchived && lead.archivedAt) {
          return false;
        }
        if (query.status && lead.status !== query.status) {
          return false;
        }
        if (query.source && lead.source !== query.source) {
          return false;
        }
        if (query.ownerUserId && lead.ownerUserId !== query.ownerUserId) {
          return false;
        }
        if (query.leadDateFrom && lead.leadDate < query.leadDateFrom) {
          return false;
        }
        if (query.leadDateTo && lead.leadDate > query.leadDateTo) {
          return false;
        }
        if (query.followUpDate && lead.nextFollowUpDate !== query.followUpDate) {
          return false;
        }
        if (query.q) {
          const needle = query.q.toLowerCase();
          const haystack = [lead.code, lead.title, lead.companyName, lead.contactPerson, lead.email, lead.mobile, lead.projectName];
          if (!haystack.some((value) => value?.toLowerCase().includes(needle))) {
            return false;
          }
        }
        return true;
      });
      const sorted = [...filtered].sort((left, right) => compareLeads(left, right, query.sortBy, query.sortDir));
      const start = (query.page - 1) * query.pageSize;
      return { items: sorted.slice(start, start + query.pageSize), total: sorted.length };
    },
    summary: async (tenantId) => {
      const open = this.state.leads.filter((lead) => lead.tenantId === tenantId && !lead.archivedAt);
      return {
        total: open.length,
        fresh: open.filter((lead) => lead.status === 'NEW').length,
        active: open.filter((lead) => ACTIVE_LEAD_STATUSES.includes(lead.status)).length,
        qualified: open.filter((lead) => lead.status === 'QUALIFIED').length,
      };
    },
    breakdown: async (tenantId, today) => {
      const open = this.state.leads.filter((lead) => lead.tenantId === tenantId && !lead.archivedAt);
      const byStatus: Partial<Record<LeadStatus, number>> = {};
      const bySource: Partial<Record<LeadSource, number>> = {};
      for (const lead of open) {
        byStatus[lead.status] = (byStatus[lead.status] ?? 0) + 1;
        bySource[lead.source] = (bySource[lead.source] ?? 0) + 1;
      }
      return { byStatus, bySource, followUpsToday: open.filter((lead) => lead.nextFollowUpDate === today).length };
    },
    findDuplicates: async (tenantId, keys, excludeId) =>
      this.state.leads
        .filter((lead) => {
          if (lead.tenantId !== tenantId || lead.id === excludeId) {
            return false;
          }
          return (
            lead.companyNameKey === keys.companyNameKey ||
            (keys.emailKey !== null && lead.emailKey === keys.emailKey) ||
            (keys.mobileKey !== null && lead.mobileKey === keys.mobileKey) ||
            lead.projectNameKey === keys.projectNameKey
          );
        })
        .slice(0, 10),
    setStatus: async (input) => {
      const lead = this.state.leads.find((item) => item.tenantId === input.tenantId && item.id === input.leadId);
      if (!lead) {
        return null;
      }
      const fromStatus = lead.status;
      lead.status = input.status;
      lead.updatedById = input.changedById;
      lead.updatedAt = new Date();
      this.state.statusEvents.push({
        id: randomUUID(),
        tenantId: input.tenantId,
        leadId: input.leadId,
        fromStatus,
        toStatus: input.status,
        remarks: input.remarks,
        changedById: input.changedById,
        createdAt: lead.updatedAt,
      });
      return lead;
    },
    archive: async (tenantId, id, archivedById) => {
      const lead = this.state.leads.find((item) => item.tenantId === tenantId && item.id === id);
      if (!lead) {
        return null;
      }
      lead.archivedAt = new Date();
      lead.archivedById = archivedById;
      lead.updatedById = archivedById;
      lead.updatedAt = lead.archivedAt;
      return lead;
    },
    listStatusHistory: async (tenantId, leadId) =>
      this.state.statusEvents
        .filter((event) => event.tenantId === tenantId && event.leadId === leadId)
        .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime()),
    countDocuments: async (tenantId, leadId) =>
      this.state.documents.filter((document) => document.tenantId === tenantId && document.leadId === leadId).length,
    addDocument: async (input) => {
      const record: LeadDocumentRecord = { ...input, id: randomUUID(), createdAt: new Date() };
      this.state.documents.push(record);
      return record;
    },
    listDocuments: async (tenantId, leadId) =>
      this.state.documents
        .filter((document) => document.tenantId === tenantId && document.leadId === leadId)
        .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime()),
    findDocument: async (tenantId, leadId, documentId) =>
      this.state.documents.find(
        (document) => document.tenantId === tenantId && document.leadId === leadId && document.id === documentId,
      ) ?? null,
    listOwners: async (tenantId) =>
      this.state.memberships
        .filter((membership) => membership.tenantId === tenantId && membership.status === 'ACTIVE')
        .flatMap((membership) => {
          const user = this.state.users.find((item) => item.id === membership.userId && item.status === 'ACTIVE');
          return user ? [{ id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email }] : [];
        }),
    setNextFollowUp: async (tenantId, leadId, date, updatedById) => {
      const lead = this.state.leads.find((item) => item.tenantId === tenantId && item.id === leadId);
      if (lead) {
        lead.nextFollowUpDate = date;
        lead.updatedById = updatedById;
        lead.updatedAt = new Date();
      }
    },
    listFollowUpsDue: async (tenantId, range) =>
      this.state.leads
        .filter(
          (lead) =>
            lead.tenantId === tenantId &&
            !lead.archivedAt &&
            !['WON', 'LOST', 'UNQUALIFIED'].includes(lead.status) &&
            lead.nextFollowUpDate !== null &&
            (!range.from || lead.nextFollowUpDate >= range.from) &&
            (!range.to || lead.nextFollowUpDate <= range.to) &&
            (!range.ownerUserId || lead.ownerUserId === range.ownerUserId),
        )
        .sort((a, b) => (a.nextFollowUpDate ?? '').localeCompare(b.nextFollowUpDate ?? '') || a.code.localeCompare(b.code))
        .slice(0, range.limit),
    findManyByIds: async (tenantId, ids) => this.state.leads.filter((lead) => lead.tenantId === tenantId && ids.includes(lead.id)),
  };

  readonly sequences: DataStore['sequences'] = {
    next: async (tenantId, kind, year) => {
      let row = this.state.docSequences.find((item) => item.tenantId === tenantId && item.kind === kind && item.year === year);
      if (!row) {
        row = { tenantId, kind, year, lastNumber: 0 };
        this.state.docSequences.push(row);
      }
      row.lastNumber += 1;
      return row.lastNumber;
    },
  };

  readonly followUps: DataStore['followUps'] = {
    insert: async (input) => {
      const record: FollowUpRecord = { ...input, id: randomUUID(), createdAt: new Date() };
      this.state.followUps.push(record);
      return structuredClone(record);
    },
    listForLead: async (tenantId, leadId) =>
      structuredClone(
        this.state.followUps
          .filter((item) => item.tenantId === tenantId && item.leadId === leadId)
          .sort((a, b) => b.followUpAt.getTime() - a.followUpAt.getTime() || b.createdAt.getTime() - a.createdAt.getTime()),
      ),
  };

  private leadMatches(leadId: string, needle: string): boolean {
    const lead = this.state.leads.find((item) => item.id === leadId);
    return Boolean(lead && [lead.code, lead.companyName, lead.projectName].some((value) => value.toLowerCase().includes(needle)));
  }

  readonly opportunities: DataStore['opportunities'] = {
    insert: async (input) => {
      if (this.state.opportunities.some((item) => item.tenantId === input.tenantId && item.code === input.code)) {
        throw new AppError(409, 'CODE_CONFLICT', 'That opportunity code is already in use.');
      }
      const now = new Date();
      const record: OpportunityRecord = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
      this.state.opportunities.push(record);
      return structuredClone(record);
    },
    update: async (tenantId, id, patch) => {
      const record = this.state.opportunities.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      Object.assign(record, patch, { updatedAt: new Date() });
      return structuredClone(record);
    },
    findById: async (tenantId, id) =>
      structuredClone(this.state.opportunities.find((item) => item.tenantId === tenantId && item.id === id) ?? null),
    findManyByIds: async (tenantId, ids) =>
      structuredClone(this.state.opportunities.filter((item) => item.tenantId === tenantId && ids.includes(item.id))),
    list: async (tenantId, query) => {
      const needle = query.q?.toLowerCase() ?? null;
      const rows = this.state.opportunities
        .filter(
          (item) =>
            item.tenantId === tenantId &&
            (!query.stage || item.stage === query.stage) &&
            (!query.ownerUserId || item.ownerUserId === query.ownerUserId) &&
            (!query.leadId || item.leadId === query.leadId) &&
            (!needle ||
              item.code.toLowerCase().includes(needle) ||
              item.title.toLowerCase().includes(needle) ||
              this.leadMatches(item.leadId, needle)),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      const start = (query.page - 1) * query.pageSize;
      return { items: structuredClone(rows.slice(start, start + query.pageSize)), total: rows.length };
    },
    listForLead: async (tenantId, leadId) =>
      structuredClone(this.state.opportunities.filter((item) => item.tenantId === tenantId && item.leadId === leadId)),
    pipeline: async (tenantId) =>
      this.state.opportunities
        .filter((item) => item.tenantId === tenantId)
        .map((item) => ({ stage: item.stage, estimatedValue: item.estimatedValue, probability: item.probability })),
  };

  readonly tenders: DataStore['tenders'] = {
    insert: async (input) => {
      if (this.state.tenders.some((item) => item.tenantId === input.tenantId && item.code === input.code)) {
        throw new AppError(409, 'CODE_CONFLICT', 'That tender code is already in use.');
      }
      const now = new Date();
      const record: TenderRecord = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
      this.state.tenders.push(record);
      return structuredClone(record);
    },
    update: async (tenantId, id, patch) => {
      const record = this.state.tenders.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      Object.assign(record, patch, { updatedAt: new Date() });
      return structuredClone(record);
    },
    findById: async (tenantId, id) =>
      structuredClone(this.state.tenders.find((item) => item.tenantId === tenantId && item.id === id) ?? null),
    list: async (tenantId, query) => {
      const needle = query.q?.toLowerCase() ?? null;
      const rows = this.state.tenders
        .filter(
          (item) =>
            item.tenantId === tenantId &&
            (!query.status || item.status === query.status) &&
            (!query.ownerUserId || item.ownerUserId === query.ownerUserId) &&
            (!query.opportunityId || item.opportunityId === query.opportunityId) &&
            (!needle ||
              item.code.toLowerCase().includes(needle) ||
              item.title.toLowerCase().includes(needle) ||
              (item.clientReference ?? '').toLowerCase().includes(needle) ||
              this.leadMatches(item.leadId, needle)),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      const start = (query.page - 1) * query.pageSize;
      return { items: structuredClone(rows.slice(start, start + query.pageSize)), total: rows.length };
    },
    listForOpportunity: async (tenantId, opportunityId) =>
      structuredClone(this.state.tenders.filter((item) => item.tenantId === tenantId && item.opportunityId === opportunityId)),
    statusCounts: async (tenantId) => {
      const counts: Partial<Record<TenderStatus, number>> = {};
      for (const item of this.state.tenders.filter((row) => row.tenantId === tenantId)) {
        counts[item.status] = (counts[item.status] ?? 0) + 1;
      }
      return counts;
    },
  };

  private quotationLines(content: QuotationContent): QuotationRecord['lines'] {
    return content.lines.map((line) => ({ ...line, id: randomUUID() }));
  }

  readonly quotations: DataStore['quotations'] = {
    insert: async (input) => {
      if (this.state.quotations.some((item) => item.tenderId === input.tenderId && item.versionNumber === input.versionNumber)) {
        throw new AppError(409, 'QUOTATION_VERSION_CONFLICT', 'Another version was saved at the same time. Reload and try again.');
      }
      const now = new Date();
      const { lines: _lines, ...rest } = input;
      const record: QuotationRecord = {
        ...rest,
        id: randomUUID(),
        status: 'DRAFT',
        submittedAt: null,
        submittedById: null,
        createdAt: now,
        updatedAt: now,
        lines: this.quotationLines(input),
      };
      this.state.quotations.push(record);
      return structuredClone(record);
    },
    replaceDraft: async (tenantId, id, content) => {
      const record = this.state.quotations.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      const { lines: _lines, ...rest } = content;
      Object.assign(record, rest, { lines: this.quotationLines(content), updatedAt: new Date() });
      return structuredClone(record);
    },
    markSubmitted: async (tenantId, id, submittedById, submittedAt) => {
      const record = this.state.quotations.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      Object.assign(record, { status: 'SUBMITTED', submittedById, submittedAt, updatedAt: new Date() });
      return structuredClone(record);
    },
    findById: async (tenantId, id) =>
      structuredClone(this.state.quotations.find((item) => item.tenantId === tenantId && item.id === id) ?? null),
    listForTender: async (tenantId, tenderId) =>
      structuredClone(
        this.state.quotations
          .filter((item) => item.tenantId === tenantId && item.tenderId === tenderId)
          .sort((a, b) => a.versionNumber - b.versionNumber),
      ),
    latestForTenders: async (tenantId, tenderIds) => {
      const latest = new Map<string, QuotationRecord>();
      for (const item of this.state.quotations) {
        if (item.tenantId !== tenantId || !tenderIds.includes(item.tenderId)) {
          continue;
        }
        const current = latest.get(item.tenderId);
        if (!current || current.versionNumber < item.versionNumber) {
          latest.set(item.tenderId, item);
        }
      }
      return structuredClone([...latest.values()]);
    },
  };

  private visibleProject(project: ProjectRecord, visibleTo: { userId: string; today: string } | null): boolean {
    if (!visibleTo) {
      return true;
    }
    return this.state.team.some(
      (member) => member.projectId === project.id && member.userId === visibleTo.userId && isActiveAssignment(member, visibleTo.today),
    );
  }

  readonly projects: DataStore['projects'] = {
    insert: async (input) => {
      if (this.state.projects.some((item) => item.tenderId === input.tenderId)) {
        throw new AppError(409, 'PROJECT_EXISTS', 'A project already exists for this tender.');
      }
      const now = new Date();
      const record: ProjectRecord = { ...structuredClone(input), id: randomUUID(), createdAt: now, updatedAt: now };
      this.state.projects.push(record);
      return structuredClone(record);
    },
    update: async (tenantId, id, patch) => {
      const record = this.state.projects.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      Object.assign(record, patch, { updatedAt: new Date() });
      return structuredClone(record);
    },
    findById: async (tenantId, id) =>
      structuredClone(this.state.projects.find((item) => item.tenantId === tenantId && item.id === id) ?? null),
    findByTenderId: async (tenantId, tenderId) =>
      structuredClone(this.state.projects.find((item) => item.tenantId === tenantId && item.tenderId === tenderId) ?? null),
    findManyByIds: async (tenantId, ids) =>
      structuredClone(this.state.projects.filter((item) => item.tenantId === tenantId && ids.includes(item.id))),
    list: async (tenantId, query) => {
      const needle = query.q?.toLowerCase() ?? null;
      const rows = this.state.projects
        .filter(
          (item) =>
            item.tenantId === tenantId &&
            (!query.status || item.status === query.status) &&
            this.visibleProject(item, query.visibleTo) &&
            (!needle || [item.code, item.name, item.clientName, item.city ?? ''].some((value) => value.toLowerCase().includes(needle))),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      const start = (query.page - 1) * query.pageSize;
      return { items: structuredClone(rows.slice(start, start + query.pageSize)), total: rows.length };
    },
    statusCounts: async (tenantId, visibleTo) => {
      const counts: Partial<Record<ProjectStatus, { count: number; value: string }>> = {};
      for (const item of this.state.projects) {
        if (item.tenantId !== tenantId || !this.visibleProject(item, visibleTo)) {
          continue;
        }
        const current = counts[item.status] ?? { count: 0, value: '0.00' };
        counts[item.status] = { count: current.count + 1, value: sumMoney([current.value, item.contractValue]) };
      }
      return counts;
    },
  };

  readonly projectTeam: DataStore['projectTeam'] = {
    add: async (input) => {
      const record: TeamMemberRecord = { ...input, id: randomUUID(), endedAt: null, endedById: null, createdAt: new Date() };
      this.state.team.push(record);
      return structuredClone(record);
    },
    end: async (tenantId, id, input) => {
      const record = this.state.team.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      Object.assign(record, input);
      return structuredClone(record);
    },
    listForProject: async (tenantId, projectId) =>
      structuredClone(this.state.team.filter((item) => item.tenantId === tenantId && item.projectId === projectId)),
    listForProjects: async (tenantId, projectIds) =>
      structuredClone(this.state.team.filter((item) => item.tenantId === tenantId && projectIds.includes(item.projectId))),
    listOpenForUser: async (tenantId, userId) =>
      structuredClone(this.state.team.filter((item) => item.tenantId === tenantId && item.userId === userId && item.endedAt === null)),
  };

  readonly projectApprovals: DataStore['projectApprovals'] = {
    add: async (input) => {
      const record: ProjectApprovalRecord = { ...input, id: randomUUID() };
      this.state.projectApprovals.push(record);
      return structuredClone(record);
    },
    listForProject: async (tenantId, projectId) =>
      structuredClone(this.state.projectApprovals.filter((item) => item.tenantId === tenantId && item.projectId === projectId)),
  };

  readonly milestones: DataStore['milestones'] = {
    insert: async (input) => {
      const siblings = this.state.milestones.filter((item) => item.projectId === input.projectId);
      const now = new Date();
      const record: MilestoneRecord = {
        ...input,
        id: randomUUID(),
        sortOrder: siblings.reduce((max, item) => Math.max(max, item.sortOrder), 0) + 1,
        createdAt: now,
        updatedAt: now,
      };
      this.state.milestones.push(record);
      return structuredClone(record);
    },
    update: async (tenantId, id, patch) => {
      const record = this.state.milestones.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      Object.assign(record, patch, { updatedAt: new Date() });
      return structuredClone(record);
    },
    remove: async (tenantId, id) => {
      const before = this.state.milestones.length;
      this.state.milestones = this.state.milestones.filter((item) => !(item.tenantId === tenantId && item.id === id));
      return this.state.milestones.length < before;
    },
    findById: async (tenantId, id) =>
      structuredClone(this.state.milestones.find((item) => item.tenantId === tenantId && item.id === id) ?? null),
    listForProjects: async (tenantId, projectIds) =>
      structuredClone(
        this.state.milestones
          .filter((item) => item.tenantId === tenantId && projectIds.includes(item.projectId))
          .sort((a, b) => a.sortOrder - b.sortOrder),
      ),
  };

  readonly risks: DataStore['risks'] = {
    insert: async (input) => {
      const now = new Date();
      const record: RiskRecord = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
      this.state.risks.push(record);
      return structuredClone(record);
    },
    update: async (tenantId, id, patch) => {
      const record = this.state.risks.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      Object.assign(record, patch, { updatedAt: new Date() });
      return structuredClone(record);
    },
    findById: async (tenantId, id) =>
      structuredClone(this.state.risks.find((item) => item.tenantId === tenantId && item.id === id) ?? null),
    listForProject: async (tenantId, projectId) =>
      structuredClone(
        this.state.risks
          .filter((item) => item.tenantId === tenantId && item.projectId === projectId)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
      ),
    openCounts: async (tenantId, projectIds) => {
      const counts: Record<string, number> = {};
      for (const item of this.state.risks) {
        if (item.tenantId === tenantId && projectIds.includes(item.projectId) && item.status === 'OPEN') {
          counts[item.projectId] = (counts[item.projectId] ?? 0) + 1;
        }
      }
      return counts;
    },
  };

  readonly materialCategories: DataStore['materialCategories'] = {
    list: async (tenantId) =>
      structuredClone(this.state.categories.filter((item) => item.tenantId === tenantId).sort((a, b) => a.name.localeCompare(b.name))),
    findByKey: async (tenantId, nameKey) =>
      structuredClone(this.state.categories.find((item) => item.tenantId === tenantId && item.nameKey === nameKey) ?? null),
    insert: async (input) => {
      if (this.state.categories.some((item) => item.tenantId === input.tenantId && item.nameKey === input.nameKey)) {
        throw new AppError(409, 'CATEGORY_EXISTS', 'This category already exists.');
      }
      const record = { ...input, id: randomUUID() };
      this.state.categories.push(record);
      return structuredClone(record);
    },
  };

  readonly materials: DataStore['materials'] = {
    insert: async (input) => {
      if (
        this.state.materials.some(
          (item) =>
            item.tenantId === input.tenantId &&
            item.descriptionKey === input.descriptionKey &&
            item.specKey === input.specKey &&
            item.uom === input.uom,
        )
      ) {
        throw new AppError(409, 'MATERIAL_DUPLICATE', 'This material already exists in the catalogue.');
      }
      const now = new Date();
      const record: MaterialRecord = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
      this.state.materials.push(record);
      return structuredClone(record);
    },
    update: async (tenantId, id, patch) => {
      const record = this.state.materials.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      Object.assign(record, patch, { updatedAt: new Date() });
      return structuredClone(record);
    },
    findById: async (tenantId, id) => structuredClone(this.state.materials.find((item) => item.tenantId === tenantId && item.id === id) ?? null),
    findManyByIds: async (tenantId, ids) => structuredClone(this.state.materials.filter((item) => item.tenantId === tenantId && ids.includes(item.id))),
    findDuplicate: async (tenantId, key, excludeId) =>
      structuredClone(
        this.state.materials.find(
          (item) =>
            item.tenantId === tenantId &&
            item.id !== excludeId &&
            item.descriptionKey === key.descriptionKey &&
            item.specKey === key.specKey &&
            item.uom === key.uom,
        ) ?? null,
      ),
    findSimilar: async (tenantId, descriptionKey, excludeId) =>
      structuredClone(
        this.state.materials.filter((item) => item.tenantId === tenantId && item.id !== excludeId && item.descriptionKey === descriptionKey).slice(0, 10),
      ),
    list: async (tenantId, query) => {
      const needle = query.q?.toLowerCase() ?? null;
      const rows = this.state.materials
        .filter(
          (item) =>
            item.tenantId === tenantId &&
            (!query.categoryId || item.categoryId === query.categoryId) &&
            (!query.status || item.status === query.status) &&
            (!needle ||
              [item.code, item.description, item.specification ?? '', item.aliases ?? '', item.hsnCode ?? ''].some((value) =>
                value.toLowerCase().includes(needle),
              )),
        )
        .sort((a, b) => a.code.localeCompare(b.code));
      const start = (query.page - 1) * query.pageSize;
      return { items: structuredClone(rows.slice(start, start + query.pageSize)), total: rows.length };
    },
  };

  readonly vendors: DataStore['vendors'] = {
    insert: async (input) => {
      if (input.gstin && this.state.vendors.some((item) => item.tenantId === input.tenantId && item.gstin === input.gstin)) {
        throw new AppError(409, 'VENDOR_GSTIN_EXISTS', 'A vendor with this GSTIN already exists.');
      }
      const now = new Date();
      const record: VendorRecord = { ...structuredClone(input), id: randomUUID(), createdAt: now, updatedAt: now };
      this.state.vendors.push(record);
      return structuredClone(record);
    },
    update: async (tenantId, id, patch) => {
      const record = this.state.vendors.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      Object.assign(record, structuredClone(patch), { updatedAt: new Date() });
      return structuredClone(record);
    },
    findById: async (tenantId, id) => structuredClone(this.state.vendors.find((item) => item.tenantId === tenantId && item.id === id) ?? null),
    findByGstin: async (tenantId, gstin, excludeId) =>
      structuredClone(this.state.vendors.find((item) => item.tenantId === tenantId && item.gstin === gstin && item.id !== excludeId) ?? null),
    findByPan: async (tenantId, pan, excludeId) =>
      structuredClone(this.state.vendors.filter((item) => item.tenantId === tenantId && item.pan === pan && item.id !== excludeId)),
    list: async (tenantId, query) => {
      const needle = query.q?.toLowerCase() ?? null;
      const rows = this.state.vendors
        .filter(
          (item) =>
            item.tenantId === tenantId &&
            (!query.status || item.status === query.status) &&
            (!query.categoryId || item.categoryIds.includes(query.categoryId)) &&
            (!needle ||
              [item.code, item.legalName, item.tradeName ?? '', item.gstin ?? '', item.city ?? ''].some((value) =>
                value.toLowerCase().includes(needle),
              )),
        )
        .sort((a, b) => a.legalName.localeCompare(b.legalName));
      const start = (query.page - 1) * query.pageSize;
      return { items: structuredClone(rows.slice(start, start + query.pageSize)), total: rows.length };
    },
    statusCounts: async (tenantId) => {
      const counts: Record<string, number> = {};
      for (const item of this.state.vendors.filter((row) => row.tenantId === tenantId)) {
        counts[item.status] = (counts[item.status] ?? 0) + 1;
      }
      return counts;
    },
    addDocument: async (input) => {
      const record: VendorDocumentRecord = { ...input, id: randomUUID(), createdAt: new Date() };
      this.state.vendorDocuments.push(record);
      return structuredClone(record);
    },
    removeDocument: async (tenantId, vendorId, documentId) => {
      const before = this.state.vendorDocuments.length;
      this.state.vendorDocuments = this.state.vendorDocuments.filter(
        (item) => !(item.tenantId === tenantId && item.vendorId === vendorId && item.id === documentId),
      );
      return this.state.vendorDocuments.length < before;
    },
    listDocuments: async (tenantId, vendorIds) =>
      structuredClone(this.state.vendorDocuments.filter((item) => item.tenantId === tenantId && vendorIds.includes(item.vendorId))),
    addApproval: async (input) => {
      const record: VendorApprovalRecord = { ...input, id: randomUUID(), createdAt: new Date() };
      this.state.vendorApprovals.push(record);
      return structuredClone(record);
    },
    listApprovals: async (tenantId, vendorId) =>
      structuredClone(this.state.vendorApprovals.filter((item) => item.tenantId === tenantId && item.vendorId === vendorId)),
  };

  readonly boq: DataStore['boq'] = {
    listItems: async (tenantId, projectId) =>
      structuredClone(
        this.state.boqItems.filter((item) => item.tenantId === tenantId && item.projectId === projectId).sort((a, b) => a.itemNo - b.itemNo),
      ),
    insertItem: async (input) => {
      const siblings = this.state.boqItems.filter((item) => item.projectId === input.projectId);
      const record: BoqItemRecord = { ...input, id: randomUUID(), itemNo: siblings.reduce((max, item) => Math.max(max, item.itemNo), 0) + 1 };
      this.state.boqItems.push(record);
      return structuredClone(record);
    },
    removeItem: async (tenantId, itemId) => {
      this.state.boqItems = this.state.boqItems.filter((item) => !(item.tenantId === tenantId && item.id === itemId));
    },
    listVersions: async (tenantId, projectId) =>
      structuredClone(
        this.state.boqVersions
          .filter((item) => item.tenantId === tenantId && item.projectId === projectId)
          .sort((a, b) => a.versionNumber - b.versionNumber),
      ),
    findVersion: async (tenantId, versionId) =>
      structuredClone(this.state.boqVersions.find((item) => item.tenantId === tenantId && item.id === versionId) ?? null),
    insertVersion: async (input, lines) => {
      if (this.state.boqVersions.some((item) => item.projectId === input.projectId && item.versionNumber === input.versionNumber)) {
        throw new AppError(409, 'BOQ_VERSION_CONFLICT', 'Another BOQ version was created at the same time. Reload and try again.');
      }
      const now = new Date();
      const record: BoqVersionRecord = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
      this.state.boqVersions.push(record);
      for (const line of lines) {
        this.state.boqLines.push({ ...line, id: randomUUID(), versionId: record.id });
      }
      return structuredClone(record);
    },
    updateVersion: async (tenantId, versionId, patch) => {
      const record = this.state.boqVersions.find((item) => item.tenantId === tenantId && item.id === versionId);
      if (!record) {
        return null;
      }
      Object.assign(record, patch, { updatedAt: new Date() });
      return structuredClone(record);
    },
    listLines: async (_tenantId, versionIds) => structuredClone(this.state.boqLines.filter((item) => versionIds.includes(item.versionId))),
    upsertLine: async (_tenantId, versionId, line) => {
      const existing = this.state.boqLines.find((item) => item.versionId === versionId && item.itemId === line.itemId);
      if (existing) {
        Object.assign(existing, line);
        return structuredClone(existing);
      }
      const record: BoqLineRecord = { ...line, id: randomUUID(), versionId };
      this.state.boqLines.push(record);
      return structuredClone(record);
    },
    removeLine: async (_tenantId, versionId, itemId) => {
      this.state.boqLines = this.state.boqLines.filter((item) => !(item.versionId === versionId && item.itemId === itemId));
    },
  };

  readonly indents: DataStore['indents'] = {
    insert: async (input) => {
      if (this.state.indents.some((item) => item.tenantId === input.tenantId && item.code === input.code)) {
        throw new AppError(409, 'CODE_CONFLICT', 'That indent code is already in use.');
      }
      const now = new Date();
      const record: IndentRecord = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
      this.state.indents.push(record);
      return structuredClone(record);
    },
    update: async (tenantId, id, patch) => {
      const record = this.state.indents.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      Object.assign(record, patch, { updatedAt: new Date() });
      return structuredClone(record);
    },
    findById: async (tenantId, id) => structuredClone(this.state.indents.find((item) => item.tenantId === tenantId && item.id === id) ?? null),
    findManyByIds: async (tenantId, ids) => structuredClone(this.state.indents.filter((item) => item.tenantId === tenantId && ids.includes(item.id))),
    list: async (tenantId, query) => {
      const needle = query.q?.toLowerCase() ?? null;
      const rows = this.state.indents
        .filter(
          (item) =>
            item.tenantId === tenantId &&
            (!query.projectIds || query.projectIds.includes(item.projectId)) &&
            (!query.projectId || item.projectId === query.projectId) &&
            (!query.status || item.status === query.status) &&
            (!query.procurementStatus || item.procurementStatus === query.procurementStatus) &&
            (!needle || [item.code, item.purpose].some((value) => value.toLowerCase().includes(needle))),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      const start = (query.page - 1) * query.pageSize;
      return { items: structuredClone(rows.slice(start, start + query.pageSize)), total: rows.length };
    },
    statusCounts: async (tenantId, projectIds) => {
      const counts: Partial<Record<IndentStatus, number>> = {};
      for (const item of this.state.indents) {
        if (item.tenantId === tenantId && (!projectIds || projectIds.includes(item.projectId))) {
          counts[item.status] = (counts[item.status] ?? 0) + 1;
        }
      }
      return counts;
    },
    replaceLines: async (_tenantId, indentId, lines) => {
      this.state.indentLines = this.state.indentLines.filter((item) => item.indentId !== indentId);
      for (const line of lines) {
        this.state.indentLines.push({ ...line, id: randomUUID(), indentId });
      }
    },
    listLines: async (_tenantId, indentIds) =>
      structuredClone(this.state.indentLines.filter((item) => indentIds.includes(item.indentId)).sort((a, b) => a.sortOrder - b.sortOrder)),
    committedLines: async (tenantId, projectId, statuses, excludeIndentId) => {
      const indents = new Map(
        this.state.indents
          .filter((item) => item.tenantId === tenantId && item.projectId === projectId && statuses.includes(item.status) && item.id !== excludeIndentId)
          .map((item) => [item.id, item]),
      );
      return this.state.indentLines
        .filter((line) => indents.has(line.indentId))
        .map((line) => ({
          indentId: line.indentId,
          indentStatus: indents.get(line.indentId)?.status ?? 'DRAFT',
          boqItemId: line.boqItemId,
          quantity: line.quantity,
          amount: line.amount,
        }));
    },
  };

  readonly approvals: DataStore['approvals'] = {
    insertMany: async (steps) => {
      for (const step of steps) {
        this.state.approvalSteps.push({ ...step, id: randomUUID(), createdAt: new Date() });
      }
    },
    listForEntity: async (tenantId, entityType, entityId) =>
      structuredClone(
        this.state.approvalSteps
          .filter((item) => item.tenantId === tenantId && item.entityType === entityType && item.entityId === entityId)
          .sort((a, b) => a.round - b.round || a.sequence - b.sequence),
      ),
    update: async (tenantId, id, patch) => {
      const record = this.state.approvalSteps.find((item) => item.tenantId === tenantId && item.id === id);
      if (record) {
        Object.assign(record, patch);
      }
    },
    listPending: async (tenantId, entityType) =>
      structuredClone(this.state.approvalSteps.filter((item) => item.tenantId === tenantId && item.entityType === entityType && item.status === 'PENDING')),
  };

  readonly rfqs: DataStore['rfqs'] = {
    insert: async (input, lines, vendorIds) => {
      if (this.state.rfqs.some((item) => item.tenantId === input.tenantId && item.code === input.code)) {
        throw new AppError(409, 'CODE_CONFLICT', 'That RFQ code is already in use.');
      }
      const now = new Date();
      const record: RfqRecord = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
      this.state.rfqs.push(record);
      for (const line of lines) {
        this.state.rfqLines.push({ ...line, id: randomUUID(), rfqId: record.id, awardedVendorId: null, justification: null });
      }
      for (const vendorId of vendorIds) {
        this.state.rfqVendors.push({
          id: randomUUID(),
          rfqId: record.id,
          vendorId,
          status: 'INVITED',
          quoteRef: null,
          quoteDate: null,
          freight: '0.00',
          otherCharges: '0.00',
          deliveryDays: null,
          paymentTerms: null,
          validityDays: null,
          remarks: null,
        });
      }
      return structuredClone(record);
    },
    update: async (tenantId, id, patch) => {
      const record = this.state.rfqs.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      Object.assign(record, patch, { updatedAt: new Date() });
      return structuredClone(record);
    },
    findById: async (tenantId, id) => structuredClone(this.state.rfqs.find((item) => item.tenantId === tenantId && item.id === id) ?? null),
    list: async (tenantId, query) => {
      const needle = query.q?.toLowerCase() ?? null;
      const rows = this.state.rfqs
        .filter(
          (item) =>
            item.tenantId === tenantId &&
            (!query.status || item.status === query.status) &&
            (!query.projectId || item.projectId === query.projectId) &&
            (!needle || [item.code, item.title].some((value) => value.toLowerCase().includes(needle))),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      const start = (query.page - 1) * query.pageSize;
      return { items: structuredClone(rows.slice(start, start + query.pageSize)), total: rows.length };
    },
    statusCounts: async (tenantId) => {
      const counts: Partial<Record<RfqStatus, number>> = {};
      for (const item of this.state.rfqs.filter((row) => row.tenantId === tenantId)) {
        counts[item.status] = (counts[item.status] ?? 0) + 1;
      }
      return counts;
    },
    listLines: async (_tenantId, rfqId) =>
      structuredClone(this.state.rfqLines.filter((item) => item.rfqId === rfqId).sort((a, b) => a.sortOrder - b.sortOrder)),
    updateLine: async (_tenantId, lineId, patch) => {
      const record = this.state.rfqLines.find((item) => item.id === lineId);
      if (record) {
        Object.assign(record, patch);
      }
    },
    listVendors: async (_tenantId, rfqId) => structuredClone(this.state.rfqVendors.filter((item) => item.rfqId === rfqId)),
    updateVendor: async (_tenantId, id, patch) => {
      const record = this.state.rfqVendors.find((item) => item.id === id);
      if (record) {
        Object.assign(record, patch);
      }
    },
    listQuotes: async (_tenantId, rfqId) => {
      const lineIds = new Set(this.state.rfqLines.filter((item) => item.rfqId === rfqId).map((item) => item.id));
      return structuredClone(this.state.rfqQuotes.filter((item) => lineIds.has(item.rfqLineId)));
    },
    replaceQuotes: async (_tenantId, rfqVendorId, quotes) => {
      this.state.rfqQuotes = this.state.rfqQuotes.filter((item) => item.rfqVendorId !== rfqVendorId);
      for (const quote of quotes) {
        this.state.rfqQuotes.push({ ...quote, id: randomUUID(), rfqVendorId });
      }
    },
    linesForIndentLines: async (tenantId, indentLineIds) =>
      this.state.rfqLines
        .filter((line) => indentLineIds.includes(line.indentLineId))
        .flatMap((line) => {
          const rfq = this.state.rfqs.find((item) => item.tenantId === tenantId && item.id === line.rfqId);
          return rfq ? [{ rfqId: rfq.id, rfqCode: rfq.code, rfqStatus: rfq.status, indentLineId: line.indentLineId }] : [];
        }),
  };

  readonly purchaseOrders: DataStore['purchaseOrders'] = {
    insert: async (input, lines) => {
      if (this.state.purchaseOrders.some((item) => item.tenantId === input.tenantId && item.code === input.code)) {
        throw new AppError(409, 'CODE_CONFLICT', 'That purchase order code is already in use.');
      }
      const now = new Date();
      const record: PurchaseOrderRecord = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
      this.state.purchaseOrders.push(record);
      for (const line of lines) {
        this.state.poLines.push({ ...line, id: randomUUID(), poId: record.id });
      }
      return structuredClone(record);
    },
    update: async (tenantId, id, patch) => {
      const record = this.state.purchaseOrders.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      Object.assign(record, patch, { updatedAt: new Date() });
      return structuredClone(record);
    },
    replaceLines: async (_tenantId, poId, lines) => {
      this.state.poLines = this.state.poLines.filter((item) => item.poId !== poId);
      for (const line of lines) {
        this.state.poLines.push({ ...line, id: randomUUID(), poId });
      }
    },
    findById: async (tenantId, id) => structuredClone(this.state.purchaseOrders.find((item) => item.tenantId === tenantId && item.id === id) ?? null),
    findManyByIds: async (tenantId, ids) => structuredClone(this.state.purchaseOrders.filter((item) => item.tenantId === tenantId && ids.includes(item.id))),
    list: async (tenantId, query) => {
      const needle = query.q?.toLowerCase() ?? null;
      const rows = this.state.purchaseOrders
        .filter(
          (item) =>
            item.tenantId === tenantId &&
            (!query.status || item.status === query.status) &&
            (!query.projectId || item.projectId === query.projectId) &&
            (!query.vendorId || item.vendorId === query.vendorId) &&
            (!query.rfqId || item.rfqId === query.rfqId) &&
            (!needle || item.code.toLowerCase().includes(needle)),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      const start = (query.page - 1) * query.pageSize;
      return { items: structuredClone(rows.slice(start, start + query.pageSize)), total: rows.length };
    },
    statusCounts: async (tenantId) => {
      const counts: Partial<Record<PoStatus, number>> = {};
      for (const item of this.state.purchaseOrders.filter((row) => row.tenantId === tenantId)) {
        counts[item.status] = (counts[item.status] ?? 0) + 1;
      }
      return counts;
    },
    listLines: async (_tenantId, poIds) =>
      structuredClone(this.state.poLines.filter((item) => poIds.includes(item.poId)).sort((a, b) => a.sortOrder - b.sortOrder)),
    orderedLines: async (tenantId, indentLineIds) =>
      this.state.poLines
        .filter((line) => indentLineIds.includes(line.indentLineId))
        .flatMap((line) => {
          const po = this.state.purchaseOrders.find((item) => item.tenantId === tenantId && item.id === line.poId);
          return po && po.status !== 'CANCELLED' ? [{ poId: po.id, poStatus: po.status, indentLineId: line.indentLineId, quantity: line.quantity }] : [];
        }),
    addRevision: async (input) => {
      if (this.state.poRevisions.some((item) => item.poId === input.poId && item.revision === input.revision)) {
        throw new AppError(409, 'REVISION_CONFLICT', 'That revision already exists.');
      }
      this.state.poRevisions.push({ ...input, id: randomUUID(), createdAt: new Date() });
    },
    listRevisions: async (tenantId, poId) =>
      structuredClone(
        this.state.poRevisions
          .filter((item) => item.tenantId === tenantId && item.poId === poId)
          .sort((a, b) => b.revision - a.revision)
          .map(({ tenantId: _tenantId, ...rest }) => rest),
      ),
  };

  private page<T>(rows: T[], query: { page: number; pageSize: number }) {
    const start = (query.page - 1) * query.pageSize;
    return { items: structuredClone(rows.slice(start, start + query.pageSize)), total: rows.length };
  }

  readonly grns: DataStore['grns'] = {
    insert: async (input, lines) => {
      if (this.state.grns.some((item) => item.tenantId === input.tenantId && item.code === input.code)) {
        throw new AppError(409, 'CODE_CONFLICT', 'That GRN code is already in use.');
      }
      const now = new Date();
      const record: GrnRecord = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
      this.state.grns.push(record);
      for (const line of lines) {
        this.state.grnLines.push({ ...line, id: randomUUID(), grnId: record.id });
      }
      return structuredClone(record);
    },
    update: async (tenantId, id, patch) => {
      const record = this.state.grns.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      Object.assign(record, patch, { updatedAt: new Date() });
      return structuredClone(record);
    },
    replaceLines: async (_tenantId, grnId, lines) => {
      this.state.grnLines = this.state.grnLines.filter((item) => item.grnId !== grnId);
      for (const line of lines) {
        this.state.grnLines.push({ ...line, id: randomUUID(), grnId });
      }
    },
    findById: async (tenantId, id) => structuredClone(this.state.grns.find((item) => item.tenantId === tenantId && item.id === id) ?? null),
    findManyByIds: async (tenantId, ids) => structuredClone(this.state.grns.filter((item) => item.tenantId === tenantId && ids.includes(item.id))),
    list: async (tenantId, query) => {
      const needle = query.q?.toLowerCase() ?? null;
      const rows = this.state.grns
        .filter(
          (item) =>
            item.tenantId === tenantId &&
            (!query.status || item.status === query.status) &&
            (!query.projectId || item.projectId === query.projectId) &&
            (!query.projectIds || query.projectIds.includes(item.projectId)) &&
            (!query.poId || item.poId === query.poId) &&
            (!needle || item.code.toLowerCase().includes(needle) || item.deliveryNote.toLowerCase().includes(needle)),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return this.page(rows, query);
    },
    statusCounts: async (tenantId, projectIds) => {
      const counts: Partial<Record<GrnStatus, number>> = {};
      for (const item of this.state.grns.filter((row) => row.tenantId === tenantId && (!projectIds || projectIds.includes(row.projectId)))) {
        counts[item.status] = (counts[item.status] ?? 0) + 1;
      }
      return counts;
    },
    listForPos: async (tenantId, poIds) =>
      structuredClone(this.state.grns.filter((item) => item.tenantId === tenantId && poIds.includes(item.poId)).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())),
    listLines: async (_tenantId, grnIds) =>
      structuredClone(this.state.grnLines.filter((item) => grnIds.includes(item.grnId)).sort((a, b) => a.sortOrder - b.sortOrder)),
    findLinesByIds: async (_tenantId, lineIds) => structuredClone(this.state.grnLines.filter((item) => lineIds.includes(item.id))),
    receivedLines: async (tenantId, poIds) =>
      this.state.grnLines.flatMap((line) => {
        const grn = this.state.grns.find((item) => item.tenantId === tenantId && item.id === line.grnId);
        return grn && poIds.includes(grn.poId) && (grn.status === 'PENDING_APPROVAL' || grn.status === 'APPROVED')
          ? [
              {
                grnId: grn.id,
                grnStatus: grn.status,
                poId: grn.poId,
                grnLineId: line.id,
                indentLineId: line.indentLineId,
                receivedQty: line.receivedQty,
                acceptedQty: line.acceptedQty,
                rejectedQty: line.rejectedQty,
              },
            ]
          : [];
      }),
  };

  readonly invoices: DataStore['invoices'] = {
    insert: async (input, lines) => {
      if (this.state.invoices.some((item) => item.tenantId === input.tenantId && item.code === input.code)) {
        throw new AppError(409, 'CODE_CONFLICT', 'That invoice code is already in use.');
      }
      if (this.state.invoices.some((item) => item.tenantId === input.tenantId && item.vendorId === input.vendorId && item.invoiceNo === input.invoiceNo)) {
        throw new AppError(409, 'DUPLICATE_INVOICE', 'This vendor invoice number is already registered.');
      }
      const now = new Date();
      const record: InvoiceRecord = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
      this.state.invoices.push(record);
      for (const line of lines) {
        this.state.invoiceLines.push({ ...line, id: randomUUID(), invoiceId: record.id });
      }
      return structuredClone(record);
    },
    update: async (tenantId, id, patch) => {
      const record = this.state.invoices.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      if (
        patch.invoiceNo !== undefined &&
        this.state.invoices.some((item) => item.id !== id && item.tenantId === tenantId && item.vendorId === record.vendorId && item.invoiceNo === patch.invoiceNo)
      ) {
        throw new AppError(409, 'DUPLICATE_INVOICE', 'This vendor invoice number is already registered.');
      }
      Object.assign(record, patch, { updatedAt: new Date() });
      return structuredClone(record);
    },
    replaceLines: async (_tenantId, invoiceId, lines) => {
      this.state.invoiceLines = this.state.invoiceLines.filter((item) => item.invoiceId !== invoiceId);
      for (const line of lines) {
        this.state.invoiceLines.push({ ...line, id: randomUUID(), invoiceId });
      }
    },
    findById: async (tenantId, id) => structuredClone(this.state.invoices.find((item) => item.tenantId === tenantId && item.id === id) ?? null),
    findManyByIds: async (tenantId, ids) => structuredClone(this.state.invoices.filter((item) => item.tenantId === tenantId && ids.includes(item.id))),
    findByVendorInvoiceNo: async (tenantId, vendorId, invoiceNo) =>
      structuredClone(this.state.invoices.find((item) => item.tenantId === tenantId && item.vendorId === vendorId && item.invoiceNo === invoiceNo) ?? null),
    list: async (tenantId, query) => {
      const needle = query.q?.toLowerCase() ?? null;
      const rows = this.state.invoices
        .filter(
          (item) =>
            item.tenantId === tenantId &&
            (!query.status || item.status === query.status) &&
            (!query.matchStatus || item.matchStatus === query.matchStatus) &&
            (!query.projectId || item.projectId === query.projectId) &&
            (!query.poId || item.poId === query.poId) &&
            (!query.vendorId || item.vendorId === query.vendorId) &&
            (!needle || item.code.toLowerCase().includes(needle) || item.invoiceNo.toLowerCase().includes(needle)),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return this.page(rows, query);
    },
    statusCounts: async (tenantId) => {
      const counts: Partial<Record<InvoiceStatus, number>> = {};
      for (const item of this.state.invoices.filter((row) => row.tenantId === tenantId)) {
        counts[item.status] = (counts[item.status] ?? 0) + 1;
      }
      return counts;
    },
    listForPos: async (tenantId, poIds) =>
      structuredClone(
        this.state.invoices.filter((item) => item.tenantId === tenantId && poIds.includes(item.poId)).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
      ),
    listLines: async (_tenantId, invoiceIds) =>
      structuredClone(this.state.invoiceLines.filter((item) => invoiceIds.includes(item.invoiceId)).sort((a, b) => a.sortOrder - b.sortOrder)),
    billedLines: async (tenantId, grnIds) =>
      this.state.invoiceLines.flatMap((line) => {
        const invoice = this.state.invoices.find((item) => item.tenantId === tenantId && item.id === line.invoiceId);
        return invoice && grnIds.includes(line.grnId) && invoice.status !== 'REJECTED' && invoice.status !== 'CANCELLED'
          ? [{ invoiceId: invoice.id, invoiceStatus: invoice.status, grnId: line.grnId, grnLineId: line.grnLineId, quantity: line.quantity }]
          : [];
      }),
  };

  readonly payments: DataStore['payments'] = {
    insert: async (input) => {
      if (this.state.payments.some((item) => item.tenantId === input.tenantId && item.code === input.code)) {
        throw new AppError(409, 'CODE_CONFLICT', 'That payment code is already in use.');
      }
      const now = new Date();
      const record: PaymentRecord = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
      this.state.payments.push(record);
      return structuredClone(record);
    },
    update: async (tenantId, id, patch) => {
      const record = this.state.payments.find((item) => item.tenantId === tenantId && item.id === id);
      if (!record) {
        return null;
      }
      Object.assign(record, patch, { updatedAt: new Date() });
      return structuredClone(record);
    },
    findById: async (tenantId, id) => structuredClone(this.state.payments.find((item) => item.tenantId === tenantId && item.id === id) ?? null),
    list: async (tenantId, query) => {
      const needle = query.q?.toLowerCase() ?? null;
      const rows = this.state.payments
        .filter(
          (item) =>
            item.tenantId === tenantId &&
            (!query.status || item.status === query.status) &&
            (!query.projectId || item.projectId === query.projectId) &&
            (!query.vendorId || item.vendorId === query.vendorId) &&
            (!query.invoiceId || item.invoiceId === query.invoiceId) &&
            (!needle || item.code.toLowerCase().includes(needle) || (item.reference ?? '').toLowerCase().includes(needle)),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return this.page(rows, query);
    },
    statusCounts: async (tenantId) => {
      const counts: Partial<Record<PaymentStatus, number>> = {};
      for (const item of this.state.payments.filter((row) => row.tenantId === tenantId)) {
        counts[item.status] = (counts[item.status] ?? 0) + 1;
      }
      return counts;
    },
    listForInvoices: async (tenantId, invoiceIds) =>
      structuredClone(
        this.state.payments.filter((item) => item.tenantId === tenantId && invoiceIds.includes(item.invoiceId)).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
      ),
  };

  readonly hr: DataStore['hr'] = Object.fromEntries(
    (Object.keys(HR_UNIQUE_KEYS) as HrTableName[]).map((name) => [name, this.table(() => this.state.hr[name], HR_UNIQUE_KEYS[name], HR_LABELS[name])]),
  ) as DataStore['hr'];

  readonly office: DataStore['office'] = Object.fromEntries(
    (Object.keys(OFFICE_TABLES) as OfficeTableName[]).map((name) => [name, this.table(() => this.state.office[name], OFFICE_TABLES[name].unique, OFFICE_TABLES[name].label)]),
  ) as unknown as DataStore['office'];

  private table<R>(source: () => unknown[], uniqueKeys: readonly (readonly string[])[], label: string): HrTable<R> {
    const rows = () => source() as R[];
    const field = (record: R, key: string) => (record as Record<string, unknown>)[key];
    const comparable = (value: unknown) => (value instanceof Date ? value.getTime() : value);
    const assertUnique = (candidate: R) => {
      for (const key of uniqueKeys) {
        if (key.some((part) => field(candidate, part) === null || field(candidate, part) === undefined)) {
          continue;
        }
        const clash = rows().some(
          (row) =>
            (row as { id: string }).id !== (candidate as { id: string }).id &&
            (row as { tenantId: string }).tenantId === (candidate as { tenantId: string }).tenantId &&
            key.every((part) => field(row, part) === field(candidate, part)),
        );
        if (clash) {
          throw new AppError(409, 'DUPLICATE', `${label} already exists.`);
        }
      }
    };
    const matches = (record: R, tenantId: string, filter: HrFilter<R> | undefined) => {
      if ((record as { tenantId: string }).tenantId !== tenantId) {
        return false;
      }
      for (const [key, expected] of Object.entries((filter?.where ?? {}) as Record<string, unknown>)) {
        if (expected === undefined) {
          continue;
        }
        const actual = field(record, key);
        if (Array.isArray(expected) ? !expected.includes(actual) : actual !== expected) {
          return false;
        }
      }
      const range = filter?.range;
      if (range) {
        const actual = comparable(field(record, range.field));
        if (range.from && (actual === null || (actual as number | string) < (comparable(range.from) as number | string))) {
          return false;
        }
        if (range.to && (actual === null || (actual as number | string) > (comparable(range.to) as number | string))) {
          return false;
        }
      }
      return true;
    };
    return {
      insert: async (input) => {
        const now = new Date();
        const record = { ...input, id: randomUUID(), createdAt: now, updatedAt: now } as R;
        assertUnique(record);
        rows().push(record);
        return structuredClone(record);
      },
      update: async (tenantId, id, patch) => {
        const record = rows().find((row) => (row as { tenantId: string }).tenantId === tenantId && (row as { id: string }).id === id);
        if (!record) {
          return null;
        }
        const defined = Object.fromEntries(Object.entries(patch as Record<string, unknown>).filter(([, value]) => value !== undefined));
        const next = { ...record, ...defined, updatedAt: new Date() } as R;
        assertUnique(next);
        Object.assign(record as object, next);
        return structuredClone(record);
      },
      findById: async (tenantId, id) =>
        structuredClone(rows().find((row) => (row as { tenantId: string }).tenantId === tenantId && (row as { id: string }).id === id) ?? null),
      list: async (tenantId, filter) => structuredClone(rows().filter((row) => matches(row, tenantId, filter))),
      remove: async (tenantId, id) => {
        const index = rows().findIndex((row) => (row as { tenantId: string }).tenantId === tenantId && (row as { id: string }).id === id);
        if (index < 0) {
          return false;
        }
        rows().splice(index, 1);
        return true;
      },
    };
  }

  async transaction<T>(work: (store: DataStore) => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const snapshot = structuredClone(this.state);
      try {
        return await work(this);
      } catch (error) {
        this.state = snapshot;
        throw error;
      }
    });
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}
