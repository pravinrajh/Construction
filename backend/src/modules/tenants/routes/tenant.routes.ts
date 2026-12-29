import { Router, type Request } from 'express';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { AppError } from '../../../shared/errors/app-error.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import {
  createTenant,
  getTenant,
  inviteMember,
  listVisibleTenants,
  myCompanies,
  previewInvitation,
  respondToInvitation,
  switchTenant,
  updateTenant,
} from '../services/tenant.service.js';
import { paginationSchema } from '../validators/tenant.schema.js';
import {
  createTenantSchema,
  invitationSchema,
  invitationTokenSchema,
  switchTenantSchema,
  updateTenantSchema,
} from '../validators/tenant.schema.js';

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

export function createTenantRouter(store: DataStore): Router {
  const router = Router();
  const requireAuth = createRequireAuth(store);

  router.get('/my-companies', requireAuth, async (request, response, next) => {
    try {
      const companies = await myCompanies(store, request.auth!.user.id);
      sendData(response, 200, { companies });
    } catch (error) {
      next(error);
    }
  });

  router.post('/switch', requireAuth, async (request, response, next) => {
    try {
      const input = parseInput(switchTenantSchema, request.body);
      const result = await switchTenant(
        store,
        request.auth!.user.id,
        request.auth!.sessionId,
        input.tenantId,
        metaOf(request),
      );
      sendData(response, 200, result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/', requireAuth, async (request, response, next) => {
    try {
      const input = parseInput(createTenantSchema, request.body);
      const result = await createTenant(
        store,
        request.auth!.user.id,
        request.auth!.sessionId,
        input,
        metaOf(request),
      );
      sendData(response, 201, result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/', requireAuth, async (request, response, next) => {
    try {
      const query = parseInput(paginationSchema, request.query);
      const result = await listVisibleTenants(store, request.auth!.user.id, query.page, query.pageSize);
      sendData(response, 200, result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:tenantId/invitations', requireAuth, async (request, response, next) => {
    try {
      const input = parseInput(invitationSchema, request.body);
      const result = await inviteMember(
        store,
        request.auth!.user.id,
        request.auth!.activeTenantId,
        routeId(request.params.tenantId, 'tenant id'),
        input,
        metaOf(request),
      );
      sendData(response, 201, result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', requireAuth, async (request, response, next) => {
    try {
      const tenant = await getTenant(
        store,
        request.auth!.user.id,
        request.auth!.activeTenantId,
        routeId(request.params.id, 'tenant id'),
      );
      sendData(response, 200, { tenant });
    } catch (error) {
      next(error);
    }
  });

  router.put('/:id', requireAuth, async (request, response, next) => {
    try {
      const input = parseInput(updateTenantSchema, request.body);
      const tenant = await updateTenant(
        store,
        request.auth!.user.id,
        request.auth!.activeTenantId,
        routeId(request.params.id, 'tenant id'),
        input,
        metaOf(request),
      );
      sendData(response, 200, { tenant });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

export function createInvitationRouter(store: DataStore): Router {
  const router = Router();
  const requireAuth = createRequireAuth(store);

  router.get('/:token', async (request, response, next) => {
    try {
      const invitation = await previewInvitation(store, routeId(request.params.token, 'token'));
      sendData(response, 200, { invitation });
    } catch (error) {
      next(error);
    }
  });

  router.post('/accept', requireAuth, async (request, response, next) => {
    try {
      const input = parseInput(invitationTokenSchema, request.body);
      const result = await respondToInvitation(store, request.auth!.user.id, input.token, 'ACCEPTED', metaOf(request));
      sendData(response, 200, result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/reject', requireAuth, async (request, response, next) => {
    try {
      const input = parseInput(invitationTokenSchema, request.body);
      const result = await respondToInvitation(store, request.auth!.user.id, input.token, 'REJECTED', metaOf(request));
      sendData(response, 200, result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
