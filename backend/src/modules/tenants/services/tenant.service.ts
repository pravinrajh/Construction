import {
  BASE_PERMISSIONS,
  COMPANY_ADMIN_ROLE,
  INVITATION_TTL_MS,
  MEMBER_ROLE,
  PERMISSIONS,
} from '../../../shared/constants/security.js';
import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore, TenantProfileInput } from '../../../shared/types/data-store.js';
import type { RequestMeta, TenantRecord } from '../../../shared/types/records.js';
import { createOpaqueToken, hashOpaqueToken, signAccessToken, accessTokenTtlSeconds } from '../../../shared/utils/tokens.js';
import { createTenantCode, slugify } from '../../../shared/utils/tenant-code.js';
import type { CreateTenantInput, InvitationInput, UpdateTenantInput } from '../validators/tenant.schema.js';
import { loadSessionView, type SessionView } from './tenant-context.js';

const DEFAULT_SETTINGS: Record<string, string> = {
  timezone: 'Asia/Kolkata',
  locale: 'en-IN',
  currency: 'INR',
};

async function uniqueCode(store: DataStore, name: string): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = createTenantCode(name);
    if (!(await store.tenants.codeTaken(code))) {
      return code;
    }
  }
  throw new AppError(500, 'CODE_GENERATION_FAILED', 'Could not generate a unique company code.');
}

async function uniqueSlug(store: DataStore, name: string): Promise<string> {
  const base = slugify(name);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const slug = attempt === 0 ? base : `${base}-${createTenantCode(name).slice(-6).toLowerCase()}`;
    if (!(await store.tenants.slugTaken(slug))) {
      return slug;
    }
  }
  throw new AppError(500, 'SLUG_GENERATION_FAILED', 'Could not generate a unique company slug.');
}

function profileOf(input: CreateTenantInput | UpdateTenantInput): TenantProfileInput {
  return {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.email !== undefined ? { email: input.email } : {}),
    ...(input.phone !== undefined ? { phone: input.phone } : {}),
    ...(input.address !== undefined ? { address: input.address } : {}),
    ...(input.registrationNumber !== undefined
      ? { registrationNumber: input.registrationNumber }
      : {}),
    ...(input.settings !== undefined ? { settings: input.settings } : {}),
  };
}

export async function createTenant(
  store: DataStore,
  actorUserId: string,
  sessionId: string,
  input: CreateTenantInput,
  meta: RequestMeta,
): Promise<SessionView & { accessToken: string; expiresIn: number; tenant: TenantRecord }> {
  const actor = await store.users.findById(actorUserId);
  if (!actor || actor.status !== 'ACTIVE') {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }

  const code = await uniqueCode(store, input.name);
  const slug = await uniqueSlug(store, input.name);
  const settings = { ...DEFAULT_SETTINGS, ...input.settings };

  const tenant = await store.transaction(async (transaction) => {
    const created = await transaction.tenants.create({
      ...profileOf(input),
      name: input.name,
      code,
      slug,
    });
    const permissions = [];
    for (const permission of BASE_PERMISSIONS) {
      permissions.push({
        code: permission.code,
        ...(await transaction.access.createPermission({
          tenantId: created.id,
          code: permission.code,
          name: permission.name,
        })),
      });
    }
    const adminRole = await transaction.access.createRole({
      tenantId: created.id,
      code: COMPANY_ADMIN_ROLE,
      name: 'Company Admin',
      isSystem: true,
    });
    const memberRole = await transaction.access.createRole({
      tenantId: created.id,
      code: MEMBER_ROLE,
      name: 'Member',
      isSystem: true,
    });
    for (const permission of permissions) {
      await transaction.access.linkRolePermission({
        tenantId: created.id,
        roleId: adminRole.id,
        permissionId: permission.id,
      });
    }
    const readPermission = permissions.find((permission) => permission.code === PERMISSIONS.companyRead);
    if (readPermission) {
      await transaction.access.linkRolePermission({
        tenantId: created.id,
        roleId: memberRole.id,
        permissionId: readPermission.id,
      });
    }
    const membership = await transaction.memberships.create({
      tenantId: created.id,
      userId: actorUserId,
      status: 'ACTIVE',
      joinedAt: new Date(),
    });
    await transaction.access.assignUserRole({
      tenantId: created.id,
      tenantUserId: membership.id,
      roleId: adminRole.id,
    });
    await transaction.settings.upsert(created.id, settings);
    await transaction.sessions.setActiveTenant(sessionId, created.id);
    await transaction.audit.write({
      tenantId: created.id,
      actorUserId,
      action: 'tenant.created',
      entityType: 'tenant',
      entityId: created.id,
      meta,
    });
    return transaction.tenants.findById(created.id);
  });

  if (!tenant) {
    throw new AppError(500, 'TENANT_CREATE_FAILED', 'Company could not be created.');
  }

  const accessToken = signAccessToken({ sub: actorUserId, sid: sessionId, tid: tenant.id });
  const view = await loadSessionView(store, actorUserId, tenant.id);
  return { ...view, accessToken, expiresIn: accessTokenTtlSeconds(), tenant };
}

export async function listVisibleTenants(
  store: DataStore,
  actorUserId: string,
  page: number,
  pageSize: number,
): Promise<{ tenants: TenantRecord[]; total: number }> {
  const actor = await store.users.findById(actorUserId);
  if (!actor) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }
  if (actor.platformRole === 'SUPER_ADMIN') {
    return store.tenants.list((page - 1) * pageSize, pageSize);
  }
  const companies = await store.memberships.listForUser(actorUserId);
  const tenants = (
    await Promise.all(companies.map((company) => store.tenants.findById(company.tenantId)))
  ).filter((tenant): tenant is TenantRecord => tenant !== null);
  return { tenants, total: tenants.length };
}

export async function getTenant(
  store: DataStore,
  actorUserId: string,
  activeTenantId: string | null,
  tenantId: string,
): Promise<TenantRecord> {
  const actor = await store.users.findById(actorUserId);
  if (!actor) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }
  if (actor.platformRole !== 'SUPER_ADMIN' && activeTenantId !== tenantId) {
    throw new AppError(403, 'CROSS_TENANT', 'You cannot access another company in this session.');
  }
  if (actor.platformRole !== 'SUPER_ADMIN') {
    const membership = await store.memberships.findByUserAndTenant(actorUserId, tenantId);
    if (!membership || membership.status === 'REMOVED') {
      throw new AppError(403, 'TENANT_FORBIDDEN', 'You are not a member of this company.');
    }
  }
  const tenant = await store.tenants.findById(tenantId);
  if (!tenant) {
    throw new AppError(404, 'TENANT_NOT_FOUND', 'Company was not found.');
  }
  return tenant;
}

export async function updateTenant(
  store: DataStore,
  actorUserId: string,
  activeTenantId: string | null,
  tenantId: string,
  input: UpdateTenantInput,
  meta: RequestMeta,
): Promise<TenantRecord> {
  const actor = await store.users.findById(actorUserId);
  if (!actor) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }

  if (actor.platformRole !== 'SUPER_ADMIN') {
    if (activeTenantId !== tenantId) {
      throw new AppError(403, 'CROSS_TENANT', 'You cannot access another company in this session.');
    }
    const membership = await store.memberships.findByUserAndTenant(actorUserId, tenantId);
    if (!membership || membership.status !== 'ACTIVE') {
      throw new AppError(403, 'TENANT_FORBIDDEN', 'You are not an active member of this company.');
    }
    const access = await store.access.permissionsForMembership(tenantId, membership.id);
    if (!access.permissions.includes(PERMISSIONS.companyUpdate)) {
      throw new AppError(403, 'PERMISSION_DENIED', 'You do not have permission to update this company.');
    }
  }

  const updated = await store.transaction(async (transaction) => {
    const tenant = await transaction.tenants.update(tenantId, profileOf(input));
    if (!tenant) {
      return null;
    }
    if (input.settings) {
      await transaction.settings.upsert(tenantId, input.settings);
    }
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: 'tenant.updated',
      entityType: 'tenant',
      entityId: tenantId,
      meta,
    });
    return transaction.tenants.findById(tenantId);
  });

  if (!updated) {
    throw new AppError(404, 'TENANT_NOT_FOUND', 'Company was not found.');
  }
  return updated;
}

export async function myCompanies(store: DataStore, userId: string) {
  return store.memberships.listForUser(userId);
}

export async function switchTenant(
  store: DataStore,
  actorUserId: string,
  sessionId: string,
  tenantId: string,
  meta: RequestMeta,
): Promise<SessionView & { accessToken: string; expiresIn: number }> {
  const membership = await store.memberships.findByUserAndTenant(actorUserId, tenantId);
  if (!membership || membership.status !== 'ACTIVE') {
    throw new AppError(403, 'TENANT_SWITCH_DENIED', 'You cannot switch to this company.');
  }
  const tenant = await store.tenants.findById(tenantId);
  if (!tenant || tenant.status !== 'ACTIVE') {
    throw new AppError(403, 'TENANT_UNAVAILABLE', 'This company is not active.');
  }

  await store.sessions.setActiveTenant(sessionId, tenantId);
  await store.audit.write({
    tenantId,
    actorUserId,
    action: 'tenant.switched',
    entityType: 'tenant',
    entityId: tenantId,
    meta,
  });

  const accessToken = signAccessToken({ sub: actorUserId, sid: sessionId, tid: tenantId });
  const view = await loadSessionView(store, actorUserId, tenantId);
  return { ...view, accessToken, expiresIn: accessTokenTtlSeconds() };
}

export async function inviteMember(
  store: DataStore,
  actorUserId: string,
  activeTenantId: string | null,
  tenantId: string,
  input: InvitationInput,
  meta: RequestMeta,
): Promise<{ invitationId: string; email: string; expiresAt: Date; invitePath: string }> {
  const actor = await store.users.findById(actorUserId);
  if (!actor) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }
  if (actor.platformRole !== 'SUPER_ADMIN') {
    if (activeTenantId !== tenantId) {
      throw new AppError(403, 'CROSS_TENANT', 'You cannot invite members for another company in this session.');
    }
    const membership = await store.memberships.findByUserAndTenant(actorUserId, tenantId);
    if (!membership || membership.status !== 'ACTIVE') {
      throw new AppError(403, 'TENANT_FORBIDDEN', 'You are not an active member of this company.');
    }
    const access = await store.access.permissionsForMembership(tenantId, membership.id);
    if (!access.permissions.includes(PERMISSIONS.membersInvite)) {
      throw new AppError(403, 'PERMISSION_DENIED', 'You do not have permission to invite members.');
    }
    const wanted = (await store.access.listRoles(tenantId)).find((role) => role.code === (input.roleCode ?? MEMBER_ROLE));
    if (wanted?.permissions.some((code) => !access.permissions.includes(code))) {
      throw new AppError(403, 'CANNOT_GRANT', 'You can only invite people into a role with access you have yourself.');
    }
  }

  const tenant = await store.tenants.findById(tenantId);
  if (!tenant) {
    throw new AppError(404, 'TENANT_NOT_FOUND', 'Company was not found.');
  }
  const roleCode = input.roleCode ?? MEMBER_ROLE;
  const role = await store.access.findRole(tenantId, roleCode);
  if (!role) {
    throw new AppError(400, 'ROLE_NOT_FOUND', 'That company role does not exist.');
  }

  const invitedUser = await store.users.findByEmail(input.email);
  if (invitedUser) {
    const existing = await store.memberships.findByUserAndTenant(invitedUser.id, tenantId);
    if (existing?.status === 'ACTIVE') {
      throw new AppError(409, 'ALREADY_MEMBER', 'This person is already an active member.');
    }
  }

  const token = createOpaqueToken();
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
  const invitation = await store.transaction(async (transaction) => {
    const invitedUser = await transaction.users.findByEmail(input.email);
    if (invitedUser) {
      const membership = await transaction.memberships.findByUserAndTenant(invitedUser.id, tenantId);
      if (!membership) {
        await transaction.memberships.create({
          tenantId,
          userId: invitedUser.id,
          status: 'INVITED',
          joinedAt: null,
        });
      } else if (membership.status === 'REMOVED') {
        await transaction.memberships.updateStatus(membership.id, 'INVITED', null);
      }
    }
    return transaction.invitations.upsertPending({
      tenantId,
      email: input.email,
      roleCode,
      tokenHash: hashOpaqueToken(token),
      invitedById: actorUserId,
      expiresAt,
    });
  });

  await store.audit.write({
    tenantId,
    actorUserId,
    action: 'tenant.invitation_created',
    entityType: 'invitation',
    entityId: invitation.id,
    metadata: { email: input.email },
    meta,
  });

  return {
    invitationId: invitation.id,
    email: invitation.email,
    expiresAt: invitation.expiresAt,
    invitePath: `/invitations?token=${token}`,
  };
}

export async function previewInvitation(store: DataStore, token: string) {
  const invitation = await store.invitations.findByHash(hashOpaqueToken(token));
  if (!invitation) {
    throw new AppError(404, 'INVITATION_NOT_FOUND', 'Invitation was not found.');
  }
  return {
    tenantId: invitation.tenantId,
    tenantName: invitation.tenantName,
    email: invitation.email,
    roleCode: invitation.roleCode,
    status: invitation.status,
    expiresAt: invitation.expiresAt,
  };
}

export async function respondToInvitation(
  store: DataStore,
  actorUserId: string,
  token: string,
  decision: 'ACCEPTED' | 'REJECTED',
  meta: RequestMeta,
): Promise<{ status: 'ACCEPTED' | 'REJECTED'; tenantId: string }> {
  const invitation = await store.invitations.findByHash(hashOpaqueToken(token));
  if (!invitation || invitation.status !== 'PENDING' || invitation.expiresAt <= new Date()) {
    throw new AppError(400, 'INVITATION_INVALID', 'This invitation is no longer valid.');
  }
  const actor = await store.users.findById(actorUserId);
  if (!actor || actor.email !== invitation.email) {
    throw new AppError(403, 'INVITATION_FORBIDDEN', 'This invitation was sent to a different email.');
  }

  await store.transaction(async (transaction) => {
    if (decision === 'ACCEPTED') {
      const role = await transaction.access.findRole(invitation.tenantId, invitation.roleCode);
      if (!role) {
        throw new AppError(400, 'ROLE_NOT_FOUND', 'The invited role no longer exists.');
      }
      let membership = await transaction.memberships.findByUserAndTenant(actorUserId, invitation.tenantId);
      if (!membership) {
        membership = await transaction.memberships.create({
          tenantId: invitation.tenantId,
          userId: actorUserId,
          status: 'ACTIVE',
          joinedAt: new Date(),
        });
      } else if (membership.status === 'SUSPENDED') {
        throw new AppError(403, 'MEMBERSHIP_SUSPENDED', 'Your membership in this company is suspended.');
      } else if (membership.status !== 'ACTIVE') {
        await transaction.memberships.updateStatus(membership.id, 'ACTIVE', new Date());
      }
      await transaction.access.assignUserRole({
        tenantId: invitation.tenantId,
        tenantUserId: membership.id,
        roleId: role.id,
      });
    } else {
      const membership = await transaction.memberships.findByUserAndTenant(actorUserId, invitation.tenantId);
      if (membership && membership.status === 'INVITED') {
        await transaction.memberships.updateStatus(membership.id, 'REMOVED', null);
      }
    }
    await transaction.invitations.setStatus(invitation.id, decision, new Date());
    await transaction.audit.write({
      tenantId: invitation.tenantId,
      actorUserId,
      action: decision === 'ACCEPTED' ? 'tenant.invitation_accepted' : 'tenant.invitation_rejected',
      entityType: 'invitation',
      entityId: invitation.id,
      meta,
    });
  });

  return { status: decision, tenantId: invitation.tenantId };
}
