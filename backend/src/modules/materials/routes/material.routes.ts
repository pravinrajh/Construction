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
  createCategory,
  createMaterial,
  getMaterial,
  listCategories,
  listMaterials,
  updateMaterial,
} from '../services/material.service.js';
import { categorySchema, materialListSchema, materialSchema } from '../validators/material.schema.js';

/** The catalogue is readable by every company member so site and project users can pick items. */
export function createMaterialRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));
  const manage = requirePermission(PERMISSIONS.materialsManage);

  router.get('/categories', handle(async (request, response) => {
    sendData(response, 200, await listCategories(store, request.tenant!.tenantId));
  }));
  router.post('/categories', manage, handle(async (request, response) => {
    const input = parseInput(categorySchema, request.body);
    sendData(response, 201, await createCategory(store, request.tenant!.tenantId, request.auth!.user.id, input.name, metaOf(request)));
  }));
  router.get('/', handle(async (request, response) => {
    sendData(response, 200, await listMaterials(store, request.tenant!.tenantId, parseInput(materialListSchema, request.query)));
  }));
  router.post('/', manage, handle(async (request, response) => {
    const input = parseInput(materialSchema, request.body);
    sendData(response, 201, await createMaterial(store, request.tenant!.tenantId, request.auth!.user.id, input, metaOf(request)));
  }));
  router.get('/:id', handle(async (request, response) => {
    sendData(response, 200, await getMaterial(store, request.tenant!.tenantId, routeId(request.params.id, 'material id')));
  }));
  router.put('/:id', manage, handle(async (request, response) => {
    const input = parseInput(materialSchema, request.body);
    sendData(
      response,
      200,
      await updateMaterial(store, request.tenant!.tenantId, request.auth!.user.id, routeId(request.params.id, 'material id'), input, metaOf(request)),
    );
  }));
  return router;
}
