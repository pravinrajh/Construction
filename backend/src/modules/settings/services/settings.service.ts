import { randomBytes } from 'node:crypto';
import { BASE_PERMISSIONS, COMPANY_ADMIN_ROLE } from '../../../shared/constants/security.js';
import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { RequestMeta, RoleRecord } from '../../../shared/types/records.js';
import { numberingOf, SLA_SETTINGS } from '../../../shared/utils/company-settings.js';
import { addDays, loadPeople, maybePerson, personOf } from '../../../shared/utils/people.js';
import type { AuditListInput, RoleInput } from '../validators/settings.schema.js';
import { PO_SETTINGS } from '../../../shared/types/procurement.js';
import { INDENT_SETTINGS } from '../../../shared/types/indents.js';
import { RULE_FIELDS, RULE_GROUPS, ruleProblem, ruleValue } from './rule-catalog.js';

export type SettingsActor = {
  userId: string;
  superAdmin: boolean;
  permissions: readonly string[];
  /** company.update */
  editCompany: boolean;
  /** members.read */
  readMembers: boolean;
  /** members.invite */
  invite: boolean;
  /** roles.manage */
  manageRoles: boolean;
  /** audit.read */
  readAudit: boolean;
};

function ensure(allowed: boolean, message: string): void {
  if (!allowed) {
    throw new AppError(403, 'PERMISSION_DENIED', message);
  }
}

// ---------- company rules ----------

export async function getRules(store: DataStore, tenantId: string, actor: SettingsActor) {
  const settings = (await store.tenants.findById(tenantId))?.settings ?? {};
  const { prefix, digits } = numberingOf(settings);
  return {
    groups: RULE_GROUPS.map((group) => ({
      ...group,
      fields: group.fields.map((field) => ({ ...field, value: ruleValue(field, settings) })),
    })),
    sampleCode: `${prefix}-PO-${new Date().getFullYear()}-${'1'.padStart(digits, '0')}`,
    can: { edit: actor.editCompany },
  };
}

export async function updateRules(store: DataStore, tenantId: string, actor: SettingsActor, values: Record<string, string>, meta: RequestMeta) {
  ensure(actor.editCompany, 'You do not have permission to change company rules.');
  const settings = (await store.tenants.findById(tenantId))?.settings ?? {};
  const changes: Record<string, string> = {};
  const metadata: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    const field = RULE_FIELDS.get(key);
    if (!field) {
      throw new AppError(422, 'UNKNOWN_SETTING', `"${key}" is not a company rule.`);
    }
    const problem = ruleProblem(field, value);
    if (problem) {
      throw new AppError(422, 'INVALID_SETTING', problem);
    }
    const before = ruleValue(field, settings);
    if (before !== value) {
      changes[key] = value;
      metadata[key] = `${before} → ${value}`;
    }
  }
  const next = (key: string) => changes[key] ?? ruleValue(RULE_FIELDS.get(key)!, settings);
  if (Number(next(PO_SETTINGS.mdLimit)) < Number(next(PO_SETTINGS.approverLimit))) {
    throw new AppError(422, 'INVALID_SETTING', 'The Director limit cannot be below the purchase approver limit.');
  }
  if (Number(next(INDENT_SETTINGS.major)) < Number(next(INDENT_SETTINGS.threshold))) {
    throw new AppError(422, 'INVALID_SETTING', 'The major exception % cannot be below the BOQ variance %.');
  }
  if (next(SLA_SETTINGS.end) <= next(SLA_SETTINGS.start)) {
    throw new AppError(422, 'INVALID_SETTING', 'The working day must end after it starts.');
  }
  if (Object.keys(changes).length > 0) {
    await store.transaction(async (transaction) => {
      await transaction.settings.upsert(tenantId, changes);
      await transaction.audit.write({ tenantId, actorUserId: actor.userId, action: 'settings.updated', entityType: 'settings', entityId: tenantId, metadata, meta });
    });
  }
  return getRules(store, tenantId, actor);
}

// ---------- roles ----------

/** Nobody can hand out access they do not have themselves. */
function ensureHolds(actor: SettingsActor, codes: readonly string[]): void {
  const missing = actor.superAdmin ? [] : codes.filter((code) => !actor.permissions.includes(code));
  if (missing.length > 0) {
    throw new AppError(403, 'CANNOT_GRANT', `You can only give access you have yourself. Missing: ${missing.join(', ')}.`);
  }
}

export async function listRoles(store: DataStore, tenantId: string, actor: SettingsActor) {
  ensure(actor.readMembers || actor.manageRoles, 'You do not have access to roles.');
  return { roles: await store.access.listRoles(tenantId), permissions: BASE_PERMISSIONS.map((item) => ({ ...item })), can: { manage: actor.manageRoles } };
}

async function requireRole(store: DataStore, tenantId: string, roleId: string): Promise<RoleRecord> {
  const role = (await store.access.listRoles(tenantId)).find((item) => item.id === roleId);
  if (!role) {
    throw new AppError(404, 'ROLE_NOT_FOUND', 'That role was not found.');
  }
  return role;
}

async function checkRole(store: DataStore, tenantId: string, input: RoleInput, exceptId: string | null): Promise<void> {
  const known = new Set<string>(BASE_PERMISSIONS.map((item) => item.code));
  const unknown = input.permissions.find((code) => !known.has(code));
  if (unknown) {
    throw new AppError(422, 'UNKNOWN_PERMISSION', `"${unknown}" is not a permission.`);
  }
  const name = input.name.toLowerCase();
  if ((await store.access.listRoles(tenantId)).some((role) => role.id !== exceptId && role.name.toLowerCase() === name)) {
    throw new AppError(409, 'DUPLICATE', 'A role with this name already exists.');
  }
}

function codeFor(name: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80);
  return base || `role_${randomBytes(3).toString('hex')}`;
}

export async function createRole(store: DataStore, tenantId: string, actor: SettingsActor, input: RoleInput, meta: RequestMeta) {
  ensure(actor.manageRoles, 'You do not have permission to manage roles.');
  await checkRole(store, tenantId, input, null);
  ensureHolds(actor, input.permissions);
  await store.transaction(async (transaction) => {
    let code = codeFor(input.name);
    if (await transaction.access.findRole(tenantId, code)) {
      code = `${code}_${randomBytes(3).toString('hex')}`;
    }
    const role = await transaction.access.createRole({ tenantId, code, name: input.name, isSystem: false });
    await transaction.access.updateRole(tenantId, role.id, { name: input.name, description: input.description });
    await transaction.access.setRolePermissions(tenantId, role.id, input.permissions);
    await transaction.audit.write({
      tenantId, actorUserId: actor.userId, action: 'role.created', entityType: 'role', entityId: role.id,
      metadata: { name: input.name, permissions: input.permissions.join(', ') }, meta,
    });
  });
  return listRoles(store, tenantId, actor);
}

export async function updateRole(store: DataStore, tenantId: string, actor: SettingsActor, roleId: string, input: RoleInput, meta: RequestMeta) {
  ensure(actor.manageRoles, 'You do not have permission to manage roles.');
  const role = await requireRole(store, tenantId, roleId);
  if (role.code === COMPANY_ADMIN_ROLE) {
    throw new AppError(409, 'ROLE_LOCKED', 'Company Admin always has full access and cannot be changed.');
  }
  await checkRole(store, tenantId, input, roleId);
  const added = input.permissions.filter((code) => !role.permissions.includes(code));
  const removed = role.permissions.filter((code) => !input.permissions.includes(code));
  ensureHolds(actor, added);
  await store.transaction(async (transaction) => {
    await transaction.access.updateRole(tenantId, roleId, { name: input.name, description: input.description });
    await transaction.access.setRolePermissions(tenantId, roleId, input.permissions);
    await transaction.audit.write({
      tenantId, actorUserId: actor.userId, action: 'role.updated', entityType: 'role', entityId: roleId,
      metadata: { name: input.name, ...(added.length ? { added: added.join(', ') } : {}), ...(removed.length ? { removed: removed.join(', ') } : {}) }, meta,
    });
  });
  return listRoles(store, tenantId, actor);
}

export async function deleteRole(store: DataStore, tenantId: string, actor: SettingsActor, roleId: string, meta: RequestMeta) {
  ensure(actor.manageRoles, 'You do not have permission to manage roles.');
  const role = await requireRole(store, tenantId, roleId);
  if (role.isSystem) {
    throw new AppError(409, 'ROLE_LOCKED', 'Built-in roles cannot be deleted.');
  }
  if (role.memberCount > 0) {
    throw new AppError(409, 'ROLE_IN_USE', `${role.memberCount} member(s) still have this role. Change their roles first.`);
  }
  if ((await store.invitations.listPending(tenantId)).some((item) => item.roleCode === role.code && item.expiresAt > new Date())) {
    throw new AppError(409, 'ROLE_IN_USE', 'A pending invitation uses this role.');
  }
  await store.transaction(async (transaction) => {
    await transaction.access.deleteRole(tenantId, roleId);
    await transaction.audit.write({ tenantId, actorUserId: actor.userId, action: 'role.deleted', entityType: 'role', entityId: roleId, metadata: { name: role.name }, meta });
  });
  return listRoles(store, tenantId, actor);
}

// ---------- members ----------

export async function listMembers(store: DataStore, tenantId: string, actor: SettingsActor) {
  ensure(actor.readMembers || actor.manageRoles, 'You do not have access to members.');
  const [members, roles, invitations] = await Promise.all([store.memberships.listForTenant(tenantId), store.access.listRoles(tenantId), store.invitations.listPending(tenantId)]);
  const people = await loadPeople(store, [...members.map((item) => item.userId), ...invitations.map((item) => item.invitedById)]);
  const now = new Date();
  return {
    members: members.map((item) => ({
      membershipId: item.membershipId,
      user: personOf(people, item.userId),
      status: item.status,
      joinedAt: item.joinedAt,
      roles: roles.filter((role) => item.roleIds.includes(role.id)).map((role) => ({ id: role.id, code: role.code, name: role.name })),
      isMe: item.userId === actor.userId,
    })),
    invitations: invitations.map((item) => ({
      id: item.id,
      email: item.email,
      role: roles.find((role) => role.code === item.roleCode)?.name ?? item.roleCode,
      invitedBy: maybePerson(people, item.invitedById),
      expiresAt: item.expiresAt,
      expired: item.expiresAt <= now,
    })),
    roles: roles.map((role) => ({ id: role.id, code: role.code, name: role.name })),
    can: { invite: actor.invite, manage: actor.manageRoles },
  };
}

async function requireMember(store: DataStore, tenantId: string, membershipId: string) {
  const members = await store.memberships.listForTenant(tenantId);
  const member = members.find((item) => item.membershipId === membershipId);
  if (!member) {
    throw new AppError(404, 'MEMBER_NOT_FOUND', 'That member was not found.');
  }
  return { member, members };
}

/** A company must always keep one active administrator. */
function ensureAdminRemains(members: Awaited<ReturnType<DataStore['memberships']['listForTenant']>>, adminRoleId: string | undefined, exceptMembershipId: string): void {
  const others = members.some((item) => item.membershipId !== exceptMembershipId && item.status === 'ACTIVE' && adminRoleId !== undefined && item.roleIds.includes(adminRoleId));
  if (!others) {
    throw new AppError(409, 'LAST_ADMIN', 'The company needs at least one active Company Admin.');
  }
}

export async function setMemberRoles(store: DataStore, tenantId: string, actor: SettingsActor, membershipId: string, roleIds: readonly string[], meta: RequestMeta) {
  ensure(actor.manageRoles, 'You do not have permission to change member access.');
  const { member, members } = await requireMember(store, tenantId, membershipId);
  const roles = await store.access.listRoles(tenantId);
  const wanted = [...new Set(roleIds)].map((id) => {
    const role = roles.find((item) => item.id === id);
    if (!role) {
      throw new AppError(422, 'ROLE_NOT_FOUND', 'One of the chosen roles does not exist.');
    }
    return role;
  });
  const admin = roles.find((role) => role.code === COMPANY_ADMIN_ROLE);
  const changed = [
    ...wanted.filter((role) => !member.roleIds.includes(role.id)),
    ...roles.filter((role) => member.roleIds.includes(role.id) && !wanted.some((item) => item.id === role.id)),
  ];
  ensureHolds(actor, changed.flatMap((role) => role.permissions));
  if (admin && member.status === 'ACTIVE' && member.roleIds.includes(admin.id) && !wanted.some((role) => role.id === admin.id)) {
    ensureAdminRemains(members, admin.id, membershipId);
  }
  const person = personOf(await loadPeople(store, [member.userId]), member.userId);
  await store.transaction(async (transaction) => {
    await transaction.access.setMemberRoles(tenantId, membershipId, wanted.map((role) => role.id));
    await transaction.audit.write({
      tenantId, actorUserId: actor.userId, action: 'member.roles_changed', entityType: 'member', entityId: membershipId,
      metadata: {
        member: person.name,
        from: roles.filter((role) => member.roleIds.includes(role.id)).map((role) => role.name).join(', ') || 'None',
        to: wanted.map((role) => role.name).join(', '),
      },
      meta,
    });
  });
  return listMembers(store, tenantId, actor);
}

export async function setMemberStatus(store: DataStore, tenantId: string, actor: SettingsActor, membershipId: string, status: 'ACTIVE' | 'SUSPENDED', meta: RequestMeta) {
  ensure(actor.manageRoles, 'You do not have permission to change member access.');
  const { member, members } = await requireMember(store, tenantId, membershipId);
  if (member.userId === actor.userId) {
    throw new AppError(409, 'OWN_ACCESS', 'You cannot suspend your own access.');
  }
  if (member.status === 'INVITED') {
    throw new AppError(409, 'NOT_JOINED', 'This person has not accepted the invitation yet.');
  }
  const roles = await store.access.listRoles(tenantId);
  ensureHolds(actor, roles.filter((role) => member.roleIds.includes(role.id)).flatMap((role) => role.permissions));
  const admin = roles.find((role) => role.code === COMPANY_ADMIN_ROLE);
  if (status === 'SUSPENDED' && admin && member.roleIds.includes(admin.id)) {
    ensureAdminRemains(members, admin.id, membershipId);
  }
  if (member.status !== status) {
    const person = personOf(await loadPeople(store, [member.userId]), member.userId);
    await store.transaction(async (transaction) => {
      await transaction.memberships.updateStatus(membershipId, status, null);
      await transaction.audit.write({
        tenantId, actorUserId: actor.userId, action: status === 'SUSPENDED' ? 'member.suspended' : 'member.reactivated', entityType: 'member', entityId: membershipId,
        metadata: { member: person.name }, meta,
      });
    });
  }
  return listMembers(store, tenantId, actor);
}

// ---------- audit log ----------

export async function auditLog(store: DataStore, tenantId: string, actor: SettingsActor, query: AuditListInput) {
  ensure(actor.readAudit, 'You do not have access to the audit log.');
  const { items, total } = await store.audit.list(tenantId, {
    entityType: query.entityType,
    actorUserId: query.actorUserId,
    from: query.from ? new Date(`${query.from}T00:00:00`) : null,
    to: query.to ? new Date(`${addDays(query.to, 1)}T00:00:00`) : null,
    page: query.page,
    pageSize: query.pageSize,
  });
  const people = await loadPeople(store, items.map((item) => item.actorUserId));
  return {
    entries: items.map((item) => ({
      id: item.id,
      action: item.action,
      entityType: item.entityType,
      actor: maybePerson(people, item.actorUserId),
      metadata: item.metadata,
      createdAt: item.createdAt,
    })),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}
