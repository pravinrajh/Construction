import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { PlanRecord, RequestMeta, TenantStatus } from '../../../shared/types/records.js';
import type { PlanInput, UpdatePlanInput } from '../validators/platform.schema.js';

function assertSuperAdmin(platformRole: string): void {
  if (platformRole !== 'SUPER_ADMIN') {
    throw new AppError(403, 'PLATFORM_FORBIDDEN', 'SaaS super admin access is required.');
  }
}

export async function listPlatformTenants(
  store: DataStore,
  actorUserId: string,
  page: number,
  pageSize: number,
) {
  const actor = await store.users.findById(actorUserId);
  if (!actor) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }
  assertSuperAdmin(actor.platformRole);
  return store.tenants.list((page - 1) * pageSize, pageSize);
}

export async function setPlatformTenantStatus(
  store: DataStore,
  actorUserId: string,
  tenantId: string,
  status: TenantStatus,
  meta: RequestMeta,
) {
  const actor = await store.users.findById(actorUserId);
  if (!actor) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }
  assertSuperAdmin(actor.platformRole);
  const tenant = await store.tenants.setStatus(tenantId, status);
  if (!tenant) {
    throw new AppError(404, 'TENANT_NOT_FOUND', 'Company was not found.');
  }
  await store.audit.write({
    tenantId,
    actorUserId,
    action: 'saas.tenant_status_changed',
    entityType: 'tenant',
    entityId: tenantId,
    metadata: { status },
    meta,
  });
  return tenant;
}

export async function listPlatformUsers(
  store: DataStore,
  actorUserId: string,
  page: number,
  pageSize: number,
) {
  const actor = await store.users.findById(actorUserId);
  if (!actor) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }
  assertSuperAdmin(actor.platformRole);
  return store.users.list((page - 1) * pageSize, pageSize);
}

export async function listPlans(store: DataStore, actorUserId: string): Promise<PlanRecord[]> {
  const actor = await store.users.findById(actorUserId);
  if (!actor) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }
  assertSuperAdmin(actor.platformRole);
  return store.plans.list();
}

export async function createPlan(
  store: DataStore,
  actorUserId: string,
  input: PlanInput,
  meta: RequestMeta,
): Promise<PlanRecord> {
  const actor = await store.users.findById(actorUserId);
  if (!actor) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }
  assertSuperAdmin(actor.platformRole);
  const plan = await store.plans.create({
    code: input.code,
    name: input.name,
    description: input.description ?? null,
    billingInterval: input.billingInterval,
    priceAmount: input.priceAmount,
    currency: input.currency,
  });
  await store.audit.write({
    tenantId: null,
    actorUserId,
    action: 'saas.plan_created',
    entityType: 'subscription_plan',
    entityId: plan.id,
    meta,
  });
  return plan;
}

export async function updatePlan(
  store: DataStore,
  actorUserId: string,
  planId: string,
  input: UpdatePlanInput,
  meta: RequestMeta,
): Promise<PlanRecord> {
  const actor = await store.users.findById(actorUserId);
  if (!actor) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }
  assertSuperAdmin(actor.platformRole);
  const plan = await store.plans.update(planId, {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.billingInterval !== undefined ? { billingInterval: input.billingInterval } : {}),
    ...(input.priceAmount !== undefined ? { priceAmount: input.priceAmount } : {}),
    ...(input.currency !== undefined ? { currency: input.currency } : {}),
  });
  if (!plan) {
    throw new AppError(404, 'PLAN_NOT_FOUND', 'Subscription plan was not found.');
  }
  await store.audit.write({
    tenantId: null,
    actorUserId,
    action: 'saas.plan_updated',
    entityType: 'subscription_plan',
    entityId: plan.id,
    meta,
  });
  return plan;
}
