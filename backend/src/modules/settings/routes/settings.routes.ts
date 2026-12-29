import { Router, type Request } from 'express';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { PERMISSIONS } from '../../../shared/constants/security.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { handle, metaOf, routeId } from '../../../shared/utils/http.js';
import {
  auditLog,
  createRole,
  deleteRole,
  getRules,
  listMembers,
  listRoles,
  setMemberRoles,
  setMemberStatus,
  updateRole,
  updateRules,
  type SettingsActor,
} from '../services/settings.service.js';
import { auditListSchema, memberRolesSchema, memberStatusSchema, roleSchema, rulesSchema } from '../validators/settings.schema.js';

function actorOf(request: Request): SettingsActor {
  const superAdmin = request.auth?.user.platformRole === 'SUPER_ADMIN';
  const permissions = request.tenant?.permissions ?? [];
  const held = (code: string) => superAdmin || permissions.includes(code);
  return {
    userId: request.auth!.user.id,
    superAdmin,
    permissions,
    editCompany: held(PERMISSIONS.companyUpdate),
    readMembers: held(PERMISSIONS.membersRead),
    invite: held(PERMISSIONS.membersInvite),
    manageRoles: held(PERMISSIONS.rolesManage),
    readAudit: held(PERMISSIONS.auditRead),
  };
}

/** Company settings: rules, roles, members and the audit log. The company profile itself is PUT /v1/tenants/:id. */
export function createSettingsRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));
  const tenantOf = (request: Request) => request.tenant!.tenantId;
  const id = (request: Request, label: string) => routeId(request.params.id, label);

  router.get('/rules', handle(async (request, response) => {
    sendData(response, 200, await getRules(store, tenantOf(request), actorOf(request)));
  }));
  router.put('/rules', handle(async (request, response) => {
    const { values } = parseInput(rulesSchema, request.body);
    sendData(response, 200, await updateRules(store, tenantOf(request), actorOf(request), values, metaOf(request)));
  }));
  router.get('/roles', handle(async (request, response) => {
    sendData(response, 200, await listRoles(store, tenantOf(request), actorOf(request)));
  }));
  router.post('/roles', handle(async (request, response) => {
    sendData(response, 201, await createRole(store, tenantOf(request), actorOf(request), parseInput(roleSchema, request.body), metaOf(request)));
  }));
  router.put('/roles/:id', handle(async (request, response) => {
    sendData(response, 200, await updateRole(store, tenantOf(request), actorOf(request), id(request, 'role id'), parseInput(roleSchema, request.body), metaOf(request)));
  }));
  router.delete('/roles/:id', handle(async (request, response) => {
    sendData(response, 200, await deleteRole(store, tenantOf(request), actorOf(request), id(request, 'role id'), metaOf(request)));
  }));
  router.get('/members', handle(async (request, response) => {
    sendData(response, 200, await listMembers(store, tenantOf(request), actorOf(request)));
  }));
  router.put('/members/:id/roles', handle(async (request, response) => {
    const { roleIds } = parseInput(memberRolesSchema, request.body);
    sendData(response, 200, await setMemberRoles(store, tenantOf(request), actorOf(request), id(request, 'member id'), roleIds, metaOf(request)));
  }));
  router.put('/members/:id/status', handle(async (request, response) => {
    const { status } = parseInput(memberStatusSchema, request.body);
    sendData(response, 200, await setMemberStatus(store, tenantOf(request), actorOf(request), id(request, 'member id'), status, metaOf(request)));
  }));
  router.get('/audit', handle(async (request, response) => {
    sendData(response, 200, await auditLog(store, tenantOf(request), actorOf(request), parseInput(auditListSchema, request.query)));
  }));
  return router;
}
