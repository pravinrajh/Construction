import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { CompanyMembership, PublicUser, TenantRecord } from '../../../shared/types/records.js';

export type SessionView = {
  user: PublicUser;
  activeTenant: TenantRecord | null;
  roles: string[];
  permissions: string[];
  companies: CompanyMembership[];
};

export async function loadSessionView(
  store: DataStore,
  userId: string,
  activeTenantId: string | null,
): Promise<SessionView> {
  const user = await store.users.findById(userId);
  if (!user || user.status !== 'ACTIVE') {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }

  const companies = await store.memberships.listForUser(userId);
  let activeTenant: TenantRecord | null = null;
  let roles: string[] = [];
  let permissions: string[] = [];

  if (activeTenantId) {
    const membership = companies.find(
      (company) => company.tenantId === activeTenantId && company.membershipStatus === 'ACTIVE',
    );
    const tenant = await store.tenants.findById(activeTenantId);

    if (membership && tenant && (tenant.status === 'ACTIVE' || user.platformRole === 'SUPER_ADMIN')) {
      activeTenant = tenant;
      const access = await store.access.permissionsForMembership(activeTenantId, membership.membershipId);
      roles = access.roles;
      permissions = access.permissions;
    }
  }

  return {
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      status: user.status,
      platformRole: user.platformRole,
    },
    activeTenant,
    roles,
    permissions,
    companies,
  };
}

export async function requireActiveMembership(
  store: DataStore,
  userId: string,
  tenantId: string,
): Promise<{ membershipId: string; roles: string[]; permissions: string[] }> {
  const membership = await store.memberships.findByUserAndTenant(userId, tenantId);
  if (!membership || membership.status !== 'ACTIVE') {
    throw new AppError(403, 'TENANT_FORBIDDEN', 'You are not an active member of this company.');
  }

  const tenant = await store.tenants.findById(tenantId);
  if (!tenant || tenant.status !== 'ACTIVE') {
    throw new AppError(403, 'TENANT_UNAVAILABLE', 'This company is not active.');
  }

  const access = await store.access.permissionsForMembership(tenantId, membership.id);
  return { membershipId: membership.id, ...access };
}
