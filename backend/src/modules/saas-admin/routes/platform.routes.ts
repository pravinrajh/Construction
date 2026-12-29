import { Router } from 'express';
import { createRequirePlatformAdmin } from '../../../middleware/auth/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { AppError } from '../../../shared/errors/app-error.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import {
  createPlan,
  listPlans,
  listPlatformTenants,
  listPlatformUsers,
  setPlatformTenantStatus,
  updatePlan,
} from '../services/platform.service.js';
import { paginationSchema } from '../../tenants/validators/tenant.schema.js';
import { planSchema, tenantStatusSchema, updatePlanSchema } from '../validators/platform.schema.js';
import type { Request } from 'express';

function metaOf(request: Request): RequestMeta {
  const userAgent = request.header('user-agent');
  return {
    ipAddress: request.ip ?? null,
    userAgent: userAgent ? userAgent.slice(0, 255) : null,
  };
}

function routeId(value: string | string[] | undefined, name: string): string {
  const id = Array.isArray(value) ? value[0] : value;
  if (!id) {
    throw new AppError(400, 'VALIDATION_ERROR', `Missing ${name}.`);
  }
  return id;
}

export function createPlatformRouter(store: DataStore): Router {
  const router = Router();
  const requirePlatformAdmin = createRequirePlatformAdmin(store);

  router.get('/tenants', requirePlatformAdmin, async (request, response, next) => {
    try {
      const query = parseInput(paginationSchema, request.query);
      const result = await listPlatformTenants(store, request.auth!.user.id, query.page, query.pageSize);
      sendData(response, 200, result);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/tenants/:id/status', requirePlatformAdmin, async (request, response, next) => {
    try {
      const input = parseInput(tenantStatusSchema, request.body);
      const tenant = await setPlatformTenantStatus(
        store,
        request.auth!.user.id,
        routeId(request.params.id, 'tenant id'),
        input.status,
        metaOf(request),
      );
      sendData(response, 200, { tenant });
    } catch (error) {
      next(error);
    }
  });

  router.get('/users', requirePlatformAdmin, async (request, response, next) => {
    try {
      const query = parseInput(paginationSchema, request.query);
      const result = await listPlatformUsers(store, request.auth!.user.id, query.page, query.pageSize);
      sendData(response, 200, result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/subscription-plans', requirePlatformAdmin, async (request, response, next) => {
    try {
      const plans = await listPlans(store, request.auth!.user.id);
      sendData(response, 200, { plans });
    } catch (error) {
      next(error);
    }
  });

  router.post('/subscription-plans', requirePlatformAdmin, async (request, response, next) => {
    try {
      const input = parseInput(planSchema, request.body);
      const plan = await createPlan(store, request.auth!.user.id, input, metaOf(request));
      sendData(response, 201, { plan });
    } catch (error) {
      next(error);
    }
  });

  router.put('/subscription-plans/:id', requirePlatformAdmin, async (request, response, next) => {
    try {
      const input = parseInput(updatePlanSchema, request.body);
      const plan = await updatePlan(
        store,
        request.auth!.user.id,
        routeId(request.params.id, 'plan id'),
        input,
        metaOf(request),
      );
      sendData(response, 200, { plan });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
