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
  createQuotation,
  createTender,
  getTender,
  listTenders,
  recordTenderOutcome,
  submitQuotation,
  summarizeTenders,
  updateQuotation,
  updateTender,
} from '../services/tender.service.js';
import {
  quotationBodySchema,
  tenderCreateSchema,
  tenderListSchema,
  tenderOutcomeSchema,
  tenderUpdateSchema,
} from '../validators/tender.schema.js';

export function createTenderRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));
  const read = requirePermission(PERMISSIONS.tendersRead);
  const manage = requirePermission(PERMISSIONS.tendersManage);
  const outcome = requirePermission(PERMISSIONS.tendersOutcome);

  router.get(
    '/summary',
    read,
    handle(async (request, response) => {
      sendData(response, 200, await summarizeTenders(store, request.tenant!.tenantId));
    }),
  );

  router.get(
    '/',
    read,
    handle(async (request, response) => {
      const query = parseInput(tenderListSchema, request.query);
      sendData(response, 200, await listTenders(store, request.tenant!.tenantId, query));
    }),
  );

  router.post(
    '/',
    manage,
    handle(async (request, response) => {
      const input = parseInput(tenderCreateSchema, request.body);
      sendData(response, 201, await createTender(store, request.tenant!.tenantId, request.auth!.user.id, input, metaOf(request)));
    }),
  );

  router.get(
    '/:id',
    read,
    handle(async (request, response) => {
      sendData(response, 200, await getTender(store, request.tenant!.tenantId, routeId(request.params.id, 'tender id')));
    }),
  );

  router.put(
    '/:id',
    manage,
    handle(async (request, response) => {
      const input = parseInput(tenderUpdateSchema, request.body);
      const result = await updateTender(
        store,
        request.tenant!.tenantId,
        request.auth!.user.id,
        routeId(request.params.id, 'tender id'),
        input,
        metaOf(request),
      );
      sendData(response, 200, result);
    }),
  );

  router.patch(
    '/:id/outcome',
    outcome,
    handle(async (request, response) => {
      const input = parseInput(tenderOutcomeSchema, request.body);
      const result = await recordTenderOutcome(
        store,
        request.tenant!.tenantId,
        request.auth!.user.id,
        routeId(request.params.id, 'tender id'),
        input,
        metaOf(request),
      );
      sendData(response, 200, result);
    }),
  );

  router.post(
    '/:id/quotations',
    manage,
    handle(async (request, response) => {
      const input = parseInput(quotationBodySchema, request.body);
      const result = await createQuotation(
        store,
        request.tenant!.tenantId,
        request.auth!.user.id,
        routeId(request.params.id, 'tender id'),
        input,
        metaOf(request),
      );
      sendData(response, 201, result);
    }),
  );

  router.put(
    '/:id/quotations/:quotationId',
    manage,
    handle(async (request, response) => {
      const input = parseInput(quotationBodySchema, request.body);
      const result = await updateQuotation(
        store,
        request.tenant!.tenantId,
        request.auth!.user.id,
        routeId(request.params.id, 'tender id'),
        routeId(request.params.quotationId, 'quotation id'),
        input,
        metaOf(request),
      );
      sendData(response, 200, result);
    }),
  );

  router.post(
    '/:id/quotations/:quotationId/submit',
    manage,
    handle(async (request, response) => {
      const result = await submitQuotation(
        store,
        request.tenant!.tenantId,
        request.auth!.user.id,
        routeId(request.params.id, 'tender id'),
        routeId(request.params.quotationId, 'quotation id'),
        metaOf(request),
      );
      sendData(response, 200, result);
    }),
  );

  return router;
}
