import { Router } from 'express';
import { z } from 'zod';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { requirePermission } from '../../../middleware/permissions/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { PERMISSIONS } from '../../../shared/constants/security.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { heldBy, tenantOf } from '../../../shared/utils/access.js';
import { handle, metaOf, routeId } from '../../../shared/utils/http.js';
import { getNotificationSettings, listInbox, markRead, updateNotificationSettings } from '../services/inbox.service.js';

const listSchema = z.object({ unread: z.enum(['true', 'false']).default('false') });
const settingsSchema = z.object({
  email: z.boolean(),
  events: z.array(z.object({ key: z.string().max(40), enabled: z.boolean(), email: z.boolean(), roleIds: z.array(z.uuid()).max(20) })).max(20),
});

/** In-app notifications and their settings. Mounted at /v1/notifications. */
export function createNotificationRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));
  router.get('/', handle(async (request, response) => {
    sendData(response, 200, await listInbox(store, tenantOf(request), request.auth!.user.id, parseInput(listSchema, request.query).unread === 'true'));
  }));
  router.post('/read-all', handle(async (request, response) => {
    sendData(response, 200, await markRead(store, tenantOf(request), request.auth!.user.id, null));
  }));
  router.get('/settings', requirePermission(PERMISSIONS.companyRead), handle(async (request, response) => {
    sendData(response, 200, await getNotificationSettings(store, tenantOf(request), heldBy(request)(PERMISSIONS.companyUpdate)));
  }));
  router.put('/settings', requirePermission(PERMISSIONS.companyUpdate), handle(async (request, response) => {
    sendData(response, 200, await updateNotificationSettings(store, tenantOf(request), request.auth!.user.id, parseInput(settingsSchema, request.body), metaOf(request)));
  }));
  router.post('/:id/read', handle(async (request, response) => {
    sendData(response, 200, await markRead(store, tenantOf(request), request.auth!.user.id, routeId(request.params.id, 'notification id')));
  }));
  return router;
}
