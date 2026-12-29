import { Router } from 'express';
import { z } from 'zod';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { requireAnyPermission, requirePermission } from '../../../middleware/permissions/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { PERMISSIONS } from '../../../shared/constants/security.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { heldBy, tenantOf } from '../../../shared/utils/access.js';
import { sendFile } from '../../../shared/utils/file-storage.js';
import { handle, metaOf, routeId } from '../../../shared/utils/http.js';
import { accountingOverview, batchFile, exportVouchers } from '../services/accounting.service.js';

const exportSchema = z.object({
  mode: z.enum(['FILE', 'POST']),
  upTo: z.preprocess((value) => value || null, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date.').nullable()),
});

/** Vouchers for the accounting system, through the adapter the company chose. Mounted at /v1/accounting. */
export function createAccountingRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));
  const mayRead = requireAnyPermission([PERMISSIONS.accountingExport, PERMISSIONS.invoicesVerify, PERMISSIONS.paymentsManage]);
  router.get('/', mayRead, handle(async (request, response) => {
    sendData(response, 200, await accountingOverview(store, tenantOf(request), heldBy(request)(PERMISSIONS.accountingExport)));
  }));
  router.post('/exports', requirePermission(PERMISSIONS.accountingExport), handle(async (request, response) => {
    sendData(response, 201, await exportVouchers(store, tenantOf(request), request.auth!.user.id, parseInput(exportSchema, request.body), metaOf(request)));
  }));
  router.get('/exports/:id/file', requirePermission(PERMISSIONS.accountingExport), handle(async (request, response) => {
    sendFile(response, await batchFile(store, tenantOf(request), routeId(request.params.id, 'export id')));
  }));
  return router;
}
