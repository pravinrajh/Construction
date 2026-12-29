import { Router, type Request } from 'express';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { PERMISSIONS } from '../../../shared/constants/security.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { heldBy, tenantOf } from '../../../shared/utils/access.js';
import { handle, metaOf, routeId } from '../../../shared/utils/http.js';
import {
  createRun,
  decideRun,
  discardRun,
  getPayslip,
  getRun,
  listComponents,
  listRuns,
  listSalaries,
  myPayslips,
  recalculateRun,
  saveComponent,
  saveSalary,
  setAdjustments,
  submitRun,
  type PayrollActor,
} from '../services/payroll.service.js';
import { adjustmentsSchema, componentSchema, payrollDecisionSchema, runSchema, salarySchema } from '../validators/payroll.schema.js';

function actorOf(request: Request): PayrollActor {
  const held = heldBy(request);
  return { userId: request.auth!.user.id, manage: held(PERMISSIONS.payrollManage), approve: held(PERMISSIONS.payrollApprove) };
}
const id = (request: Request, label: string) => routeId(request.params.id, label);

/** Payroll and payslips. Mounted at /v1/payroll. */
export function createPayrollRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));

  router.get('/my-payslips', handle(async (request, response) => {
    sendData(response, 200, await myPayslips(store, tenantOf(request), request.auth!.user.id));
  }));
  router.get('/payslips/:id', handle(async (request, response) => {
    sendData(response, 200, await getPayslip(store, tenantOf(request), actorOf(request), id(request, 'payslip id')));
  }));
  router.put('/payslips/:id/adjustments', handle(async (request, response) => {
    sendData(response, 200, await setAdjustments(store, tenantOf(request), actorOf(request), id(request, 'payslip id'), parseInput(adjustmentsSchema, request.body), metaOf(request)));
  }));

  router.get('/components', handle(async (request, response) => {
    sendData(response, 200, await listComponents(store, tenantOf(request), actorOf(request)));
  }));
  router.post('/components', handle(async (request, response) => {
    sendData(response, 201, await saveComponent(store, tenantOf(request), actorOf(request), null, parseInput(componentSchema, request.body), metaOf(request)));
  }));
  router.put('/components/:id', handle(async (request, response) => {
    sendData(response, 200, await saveComponent(store, tenantOf(request), actorOf(request), id(request, 'component id'), parseInput(componentSchema, request.body), metaOf(request)));
  }));
  router.get('/salaries', handle(async (request, response) => {
    sendData(response, 200, await listSalaries(store, tenantOf(request), actorOf(request)));
  }));
  router.put('/salaries/:id', handle(async (request, response) => {
    sendData(response, 200, await saveSalary(store, tenantOf(request), actorOf(request), id(request, 'employee id'), parseInput(salarySchema, request.body), metaOf(request)));
  }));

  router.get('/runs', handle(async (request, response) => {
    sendData(response, 200, await listRuns(store, tenantOf(request), actorOf(request)));
  }));
  router.post('/runs', handle(async (request, response) => {
    sendData(response, 201, await createRun(store, tenantOf(request), actorOf(request), parseInput(runSchema, request.body).month, metaOf(request)));
  }));
  router.get('/runs/:id', handle(async (request, response) => {
    sendData(response, 200, await getRun(store, tenantOf(request), actorOf(request), id(request, 'payroll id')));
  }));
  router.delete('/runs/:id', handle(async (request, response) => {
    sendData(response, 200, await discardRun(store, tenantOf(request), actorOf(request), id(request, 'payroll id'), metaOf(request)));
  }));
  router.post('/runs/:id/recalculate', handle(async (request, response) => {
    sendData(response, 200, await recalculateRun(store, tenantOf(request), actorOf(request), id(request, 'payroll id')));
  }));
  router.post('/runs/:id/submit', handle(async (request, response) => {
    sendData(response, 200, await submitRun(store, tenantOf(request), actorOf(request), id(request, 'payroll id'), metaOf(request)));
  }));
  router.post('/runs/:id/decision', handle(async (request, response) => {
    sendData(response, 200, await decideRun(store, tenantOf(request), actorOf(request), id(request, 'payroll id'), parseInput(payrollDecisionSchema, request.body), metaOf(request)));
  }));
  return router;
}
