import { Router, type Request } from 'express';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { PERMISSIONS } from '../../../shared/constants/security.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { heldBy, hrActorOf, procurementActorOf, receiptsActorOf, reportActorOf, tenantOf } from '../../../shared/utils/access.js';
import { handle, routeId } from '../../../shared/utils/http.js';
import { dashboardOverview, dashboardSection, type DashboardActor } from '../services/dashboard.service.js';

const actorOf = (request: Request): DashboardActor => ({
  userId: request.auth!.user.id,
  opportunities: heldBy(request)(PERMISSIONS.opportunitiesRead),
  report: reportActorOf(request),
  procurement: procurementActorOf(request),
  receipts: receiptsActorOf(request),
  hr: hrActorOf(request),
});

/** Home page: one section per department the person works with. Mounted at /v1/dashboard. */
export function createDashboardRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));
  router.get('/', handle(async (request, response) => {
    sendData(response, 200, await dashboardOverview(store, tenantOf(request), actorOf(request)));
  }));
  router.get('/:section', handle(async (request, response) => {
    sendData(response, 200, await dashboardSection(store, tenantOf(request), actorOf(request), routeId(request.params.section, 'dashboard')));
  }));
  return router;
}
