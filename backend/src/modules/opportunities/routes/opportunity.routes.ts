import { Router } from 'express';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { requirePermission } from '../../../middleware/permissions/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { PERMISSIONS } from '../../../shared/constants/security.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { handle, metaOf, routeId } from '../../../shared/utils/http.js';
import {
  changeOpportunityStage,
  createOpportunity,
  getOpportunity,
  listOpportunities,
  summarizeOpportunities,
  updateOpportunity,
} from '../services/opportunity.service.js';
import {
  opportunityCreateSchema,
  opportunityListSchema,
  opportunityStageSchema,
  opportunityUpdateSchema,
} from '../validators/opportunity.schema.js';

export function createOpportunityRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));
  const read = requirePermission(PERMISSIONS.opportunitiesRead);
  const manage = requirePermission(PERMISSIONS.opportunitiesManage);

  router.get(
    '/summary',
    read,
    handle(async (request, response) => {
      sendData(response, 200, await summarizeOpportunities(store, request.tenant!.tenantId));
    }),
  );

  router.get(
    '/',
    read,
    handle(async (request, response) => {
      const query = parseInput(opportunityListSchema, request.query);
      sendData(response, 200, await listOpportunities(store, request.tenant!.tenantId, query));
    }),
  );

  router.post(
    '/',
    manage,
    handle(async (request, response) => {
      const input = parseInput(opportunityCreateSchema, request.body);
      sendData(
        response,
        201,
        await createOpportunity(store, request.tenant!.tenantId, request.auth!.user.id, input, metaOf(request)),
      );
    }),
  );

  router.get(
    '/:id',
    read,
    handle(async (request, response) => {
      sendData(response, 200, await getOpportunity(store, request.tenant!.tenantId, routeId(request.params.id, 'opportunity id')));
    }),
  );

  router.put(
    '/:id',
    manage,
    handle(async (request, response) => {
      const input = parseInput(opportunityUpdateSchema, request.body);
      const result = await updateOpportunity(
        store,
        request.tenant!.tenantId,
        request.auth!.user.id,
        routeId(request.params.id, 'opportunity id'),
        input,
        metaOf(request),
      );
      sendData(response, 200, result);
    }),
  );

  router.patch(
    '/:id/stage',
    manage,
    handle(async (request, response) => {
      const input = parseInput(opportunityStageSchema, request.body);
      const result = await changeOpportunityStage(
        store,
        request.tenant!.tenantId,
        request.auth!.user.id,
        routeId(request.params.id, 'opportunity id'),
        input,
        metaOf(request),
      );
      sendData(response, 200, result);
    }),
  );

  return router;
}
