import { Router, type Request } from 'express';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { PERMISSIONS } from '../../../shared/constants/security.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { handle, metaOf, routeId } from '../../../shared/utils/http.js';
import {
  addVendorDocument,
  createVendor,
  decideVendor,
  getVendor,
  listVendors,
  removeVendorDocument,
  setVendorBlocked,
  submitVendor,
  summarizeVendors,
  updateVendor,
  type VendorActor,
} from '../services/vendor.service.js';
import {
  vendorDecisionSchema,
  vendorDocumentSchema,
  vendorListSchema,
  vendorReasonSchema,
  vendorSchema,
} from '../validators/vendor.schema.js';

function actorOf(request: Request): VendorActor {
  const superAdmin = request.auth?.user.platformRole === 'SUPER_ADMIN';
  const held = (code: string) => superAdmin || (request.tenant?.permissions ?? []).includes(code);
  const manage = held(PERMISSIONS.vendorsManage);
  const approve = held(PERMISSIONS.vendorsApprove);
  return {
    userId: request.auth!.user.id,
    read: held(PERMISSIONS.vendorsRead) || manage || approve,
    manage,
    approve,
    bank: held(PERMISSIONS.vendorsBank),
  };
}

export function createVendorRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));
  const tenantOf = (request: Request) => request.tenant!.tenantId;
  const id = (request: Request) => routeId(request.params.id, 'vendor id');

  router.get('/summary', handle(async (request, response) => {
    sendData(response, 200, await summarizeVendors(store, tenantOf(request), actorOf(request)));
  }));
  router.get('/', handle(async (request, response) => {
    sendData(response, 200, await listVendors(store, tenantOf(request), actorOf(request), parseInput(vendorListSchema, request.query)));
  }));
  router.post('/', handle(async (request, response) => {
    const input = parseInput(vendorSchema, request.body);
    sendData(response, 201, await createVendor(store, tenantOf(request), actorOf(request), input, metaOf(request)));
  }));
  router.get('/:id', handle(async (request, response) => {
    sendData(response, 200, await getVendor(store, tenantOf(request), actorOf(request), id(request)));
  }));
  router.put('/:id', handle(async (request, response) => {
    const input = parseInput(vendorSchema, request.body);
    sendData(response, 200, await updateVendor(store, tenantOf(request), actorOf(request), id(request), input, metaOf(request)));
  }));
  router.post('/:id/submit', handle(async (request, response) => {
    sendData(response, 200, await submitVendor(store, tenantOf(request), actorOf(request), id(request), metaOf(request)));
  }));
  router.post('/:id/decision', handle(async (request, response) => {
    const input = parseInput(vendorDecisionSchema, request.body);
    sendData(response, 200, await decideVendor(store, tenantOf(request), actorOf(request), id(request), input, metaOf(request)));
  }));
  router.post('/:id/block', handle(async (request, response) => {
    const input = parseInput(vendorReasonSchema, request.body);
    sendData(response, 200, await setVendorBlocked(store, tenantOf(request), actorOf(request), id(request), true, input.reason, metaOf(request)));
  }));
  router.post('/:id/unblock', handle(async (request, response) => {
    const input = parseInput(vendorReasonSchema, request.body);
    sendData(response, 200, await setVendorBlocked(store, tenantOf(request), actorOf(request), id(request), false, input.reason, metaOf(request)));
  }));
  router.post('/:id/documents', handle(async (request, response) => {
    const input = parseInput(vendorDocumentSchema, request.body);
    sendData(response, 201, await addVendorDocument(store, tenantOf(request), actorOf(request), id(request), input, metaOf(request)));
  }));
  router.delete('/:id/documents/:documentId', handle(async (request, response) => {
    const documentId = routeId(request.params.documentId, 'document id');
    sendData(response, 200, await removeVendorDocument(store, tenantOf(request), actorOf(request), id(request), documentId, metaOf(request)));
  }));
  return router;
}
