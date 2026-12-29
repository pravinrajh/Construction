import { Router, type Request } from 'express';
import { z } from 'zod';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { PERMISSIONS } from '../../../shared/constants/security.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { DOCUMENT_ENTITIES } from '../../../shared/types/office.js';
import { heldBy, receiptsActorOf, tenantOf } from '../../../shared/utils/access.js';
import { acceptUpload, sendFile, uploadOf } from '../../../shared/utils/file-storage.js';
import { handle, metaOf, routeId } from '../../../shared/utils/http.js';
import { addDocument, downloadDocument, listDocuments, removeDocument, type DocumentActor } from '../services/document.service.js';

const targetSchema = z.object({ entity: z.enum(DOCUMENT_ENTITIES), entityId: z.uuid() });
const uploadSchema = z.object({ category: z.string().trim().min(1, 'Choose the type of document.').max(40) });

const actorOf = (request: Request): DocumentActor => ({ ...receiptsActorOf(request), hrManage: heldBy(request)(PERMISSIONS.hrManage) });

/** Files on employees, deliveries and invoices. Mounted at /v1/documents. */
export function createDocumentRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));
  router.get('/file/:id', handle(async (request, response) => {
    sendFile(response, await downloadDocument(store, tenantOf(request), actorOf(request), routeId(request.params.id, 'document id')));
  }));
  router.delete('/file/:id', handle(async (request, response) => {
    sendData(response, 200, await removeDocument(store, tenantOf(request), actorOf(request), routeId(request.params.id, 'document id'), metaOf(request)));
  }));
  router.get('/:entity/:entityId', handle(async (request, response) => {
    const { entity, entityId } = parseInput(targetSchema, request.params);
    sendData(response, 200, await listDocuments(store, tenantOf(request), actorOf(request), entity, entityId));
  }));
  router.post('/:entity/:entityId', acceptUpload, handle(async (request, response) => {
    const { entity, entityId } = parseInput(targetSchema, request.params);
    const { category } = parseInput(uploadSchema, request.body ?? {});
    sendData(response, 201, await addDocument(store, tenantOf(request), actorOf(request), entity, entityId, category, uploadOf(request), metaOf(request)));
  }));
  return router;
}
