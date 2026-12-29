import { Router } from 'express';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { requirePermission } from '../../../middleware/permissions/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { PERMISSIONS } from '../../../shared/constants/security.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { handle } from '../../../shared/utils/http.js';
import { followUpQueue } from '../services/follow-up.service.js';
import { followUpQueueSchema } from '../validators/follow-up.schema.js';

/** Reminder queue across all leads: overdue, due today, and upcoming follow-ups. */
export function createFollowUpRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));
  router.get(
    '/',
    requirePermission(PERMISSIONS.leadsRead),
    handle(async (request, response) => {
      const input = parseInput(followUpQueueSchema, request.query);
      sendData(response, 200, await followUpQueue(store, request.tenant!.tenantId, input));
    }),
  );
  return router;
}
