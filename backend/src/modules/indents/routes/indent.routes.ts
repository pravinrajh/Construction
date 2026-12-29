import { Router, type Request } from 'express';
import { z } from 'zod';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { PERMISSIONS } from '../../../shared/constants/security.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { handle, metaOf, routeId } from '../../../shared/utils/http.js';
import {
  cancelIndent,
  createIndent,
  decideIndent,
  getIndent,
  indentApprovalQueue,
  indentOptions,
  listIndents,
  submitIndent,
  summarizeIndents,
  updateIndent,
  type IndentActor,
} from '../services/indent.service.js';
import { indentCancelSchema, indentDecisionSchema, indentListSchema, indentSchema, indentUpdateSchema } from '../validators/indent.schema.js';

function actorOf(request: Request): IndentActor {
  const superAdmin = request.auth?.user.platformRole === 'SUPER_ADMIN';
  const held = (code: string) => superAdmin || (request.tenant?.permissions ?? []).includes(code);
  return {
    userId: request.auth!.user.id,
    manage: held(PERMISSIONS.projectsManage),
    readAll: held(PERMISSIONS.indentsReadAll) || held(PERMISSIONS.projectsReadAll),
    director: held(PERMISSIONS.indentsApproveDirector),
    md: held(PERMISSIONS.indentsApproveMd),
  };
}

/** Access is decided per project: the project team, or anyone with company-wide indent/project read. */
export function createIndentRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));
  const tenantOf = (request: Request) => request.tenant!.tenantId;
  const id = (request: Request) => routeId(request.params.id, 'indent id');

  router.get('/summary', handle(async (request, response) => {
    sendData(response, 200, await summarizeIndents(store, tenantOf(request), actorOf(request)));
  }));
  router.get('/approvals', handle(async (request, response) => {
    sendData(response, 200, await indentApprovalQueue(store, tenantOf(request), actorOf(request)));
  }));
  router.get('/options', handle(async (request, response) => {
    const { projectId } = parseInput(z.object({ projectId: z.uuid() }), request.query);
    sendData(response, 200, await indentOptions(store, tenantOf(request), actorOf(request), projectId));
  }));
  router.get('/', handle(async (request, response) => {
    sendData(response, 200, await listIndents(store, tenantOf(request), actorOf(request), parseInput(indentListSchema, request.query)));
  }));
  router.post('/', handle(async (request, response) => {
    const input = parseInput(indentSchema, request.body);
    sendData(response, 201, await createIndent(store, tenantOf(request), actorOf(request), input, metaOf(request)));
  }));
  router.get('/:id', handle(async (request, response) => {
    sendData(response, 200, await getIndent(store, tenantOf(request), actorOf(request), id(request)));
  }));
  router.put('/:id', handle(async (request, response) => {
    const input = parseInput(indentUpdateSchema, request.body);
    sendData(response, 200, await updateIndent(store, tenantOf(request), actorOf(request), id(request), input, metaOf(request)));
  }));
  router.post('/:id/submit', handle(async (request, response) => {
    sendData(response, 200, await submitIndent(store, tenantOf(request), actorOf(request), id(request), metaOf(request)));
  }));
  router.post('/:id/decision', handle(async (request, response) => {
    const input = parseInput(indentDecisionSchema, request.body);
    sendData(response, 200, await decideIndent(store, tenantOf(request), actorOf(request), id(request), input, metaOf(request)));
  }));
  router.post('/:id/cancel', handle(async (request, response) => {
    const input = parseInput(indentCancelSchema, request.body);
    sendData(response, 200, await cancelIndent(store, tenantOf(request), actorOf(request), id(request), input.reason, metaOf(request)));
  }));
  return router;
}
