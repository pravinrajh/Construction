import { Router } from 'express';
import { z } from 'zod';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { reportActorOf } from '../../../shared/utils/access.js';
import { handle, routeId } from '../../../shared/utils/http.js';
import { reportCatalog, runReport } from '../services/report.service.js';

const emptyToNull = (value: unknown) => (value === '' || value === undefined ? null : value);
const isoDate = z.preprocess(emptyToNull, z.union([z.null(), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => !Number.isNaN(Date.parse(value)), 'Enter a valid date.')]));
const filterSchema = z
  .object({ from: isoDate, to: isoDate, projectId: z.preprocess(emptyToNull, z.union([z.null(), z.uuid()])) })
  .refine((value) => !value.from || !value.to || value.from <= value.to, { message: 'The end date cannot be before the start date.', path: ['to'] });

/** Read-only reports. Mounted at /v1/reports. */
export function createReportRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));
  router.get('/', handle(async (request, response) => {
    sendData(response, 200, await reportCatalog(store, request.tenant!.tenantId, reportActorOf(request)));
  }));
  router.get('/:key', handle(async (request, response) => {
    sendData(response, 200, await runReport(store, request.tenant!.tenantId, reportActorOf(request), routeId(request.params.key, 'report'), parseInput(filterSchema, request.query)));
  }));
  return router;
}
