import { Router, type Request } from 'express';
import { z } from 'zod';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { hrActorOf } from '../../../shared/utils/access.js';
import { handle, metaOf, routeId } from '../../../shared/utils/http.js';
import {
  attendanceExceptions,
  attendanceRegister,
  cancelRegularisation,
  decidePunch,
  decideRegularisation,
  employeeMonth,
  hrSummary,
  myMonth,
  myWorkspace,
  punch,
  requestRegularisation,
} from '../services/attendance.service.js';
import {
  assignSite,
  changeEmployee,
  createEmployee,
  decideSiteRequest,
  endAssignment,
  getEmployee,
  linkableUsers,
  listEmployees,
  listSiteRequests,
  rejoinEmployee,
  requestSiteAccess,
  separateEmployee,
  setAllocation,
  updateEmployee,
} from '../services/employee.service.js';
import {
  createHoliday,
  createLeaveType,
  createMaster,
  createSite,
  deleteHoliday,
  hrMasters,
  updateHrRules,
  updateLeaveType,
  updateMaster,
  updateSite,
} from '../services/hr-masters.service.js';
import { applyLeave, applyLeaveOnBehalf, cancelLeave, decideLeave, listLeave } from '../services/leave.service.js';
import {
  allocationSchema,
  assignmentSchema,
  decisionSchema,
  employeeChangeSchema,
  employeeListSchema,
  employeeSchema,
  employeeUpdateSchema,
  endAssignmentSchema,
  holidaySchema,
  hrRulesSchema,
  leaveListSchema,
  leaveOnBehalfSchema,
  leaveRequestSchema,
  leaveTypeSchema,
  masterSchema,
  masterUpdateSchema,
  monthSchema,
  punchSchema,
  reasonSchema,
  registerSchema,
  regularisationSchema,
  rejoinSchema,
  separationSchema,
  siteRequestListSchema,
  siteRequestSchema,
  siteSchema,
} from '../validators/hr.schema.js';

const tenantOf = (request: Request) => request.tenant!.tenantId;
const id = (request: Request, label: string) => routeId(request.params.id, label);
const yearSchema = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() });

/** Employees, sites, attendance and leave. Mounted at /v1/hr. */
export function createHrRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));

  // ----- self-service: any signed-in member linked to an employee -----
  router.get('/me', handle(async (request, response) => {
    sendData(response, 200, await myWorkspace(store, tenantOf(request), hrActorOf(request)));
  }));
  router.get('/me/attendance', handle(async (request, response) => {
    const { month } = parseInput(monthSchema, request.query);
    sendData(response, 200, await myMonth(store, tenantOf(request), hrActorOf(request), month));
  }));
  router.post('/me/punch', handle(async (request, response) => {
    sendData(response, 201, await punch(store, tenantOf(request), hrActorOf(request), parseInput(punchSchema, request.body), metaOf(request)));
  }));
  router.post('/me/regularisations', handle(async (request, response) => {
    sendData(response, 201, await requestRegularisation(store, tenantOf(request), hrActorOf(request), parseInput(regularisationSchema, request.body), metaOf(request)));
  }));
  router.post('/me/regularisations/:id/cancel', handle(async (request, response) => {
    sendData(response, 200, await cancelRegularisation(store, tenantOf(request), hrActorOf(request), id(request, 'regularisation id'), metaOf(request)));
  }));
  router.post('/me/leave-requests', handle(async (request, response) => {
    sendData(response, 201, await applyLeave(store, tenantOf(request), hrActorOf(request), parseInput(leaveRequestSchema, request.body), metaOf(request)));
  }));
  router.post('/me/site-requests', handle(async (request, response) => {
    sendData(response, 201, await requestSiteAccess(store, tenantOf(request), hrActorOf(request), parseInput(siteRequestSchema, request.body), metaOf(request)));
  }));

  // ----- dashboard and masters -----
  router.get('/summary', handle(async (request, response) => {
    sendData(response, 200, await hrSummary(store, tenantOf(request), hrActorOf(request)));
  }));
  router.get('/masters', handle(async (request, response) => {
    const { year } = parseInput(yearSchema, request.query);
    sendData(response, 200, await hrMasters(store, tenantOf(request), hrActorOf(request), year ?? null));
  }));
  router.post('/masters', handle(async (request, response) => {
    sendData(response, 201, await createMaster(store, tenantOf(request), hrActorOf(request), parseInput(masterSchema, request.body), metaOf(request)));
  }));
  router.put('/masters/:id', handle(async (request, response) => {
    sendData(response, 200, await updateMaster(store, tenantOf(request), hrActorOf(request), id(request, 'master id'), parseInput(masterUpdateSchema, request.body), metaOf(request)));
  }));
  router.post('/sites', handle(async (request, response) => {
    sendData(response, 201, await createSite(store, tenantOf(request), hrActorOf(request), parseInput(siteSchema, request.body), metaOf(request)));
  }));
  router.put('/sites/:id', handle(async (request, response) => {
    sendData(response, 200, await updateSite(store, tenantOf(request), hrActorOf(request), id(request, 'site id'), parseInput(siteSchema, request.body), metaOf(request)));
  }));
  router.post('/holidays', handle(async (request, response) => {
    sendData(response, 201, await createHoliday(store, tenantOf(request), hrActorOf(request), parseInput(holidaySchema, request.body), metaOf(request)));
  }));
  router.delete('/holidays/:id', handle(async (request, response) => {
    sendData(response, 200, await deleteHoliday(store, tenantOf(request), hrActorOf(request), id(request, 'holiday id'), metaOf(request)));
  }));
  router.post('/leave-types', handle(async (request, response) => {
    sendData(response, 201, await createLeaveType(store, tenantOf(request), hrActorOf(request), parseInput(leaveTypeSchema, request.body), metaOf(request)));
  }));
  router.put('/leave-types/:id', handle(async (request, response) => {
    sendData(response, 200, await updateLeaveType(store, tenantOf(request), hrActorOf(request), id(request, 'leave type id'), parseInput(leaveTypeSchema, request.body), metaOf(request)));
  }));
  router.put('/rules', handle(async (request, response) => {
    sendData(response, 200, await updateHrRules(store, tenantOf(request), hrActorOf(request), parseInput(hrRulesSchema, request.body), metaOf(request)));
  }));

  // ----- employees -----
  router.get('/employees', handle(async (request, response) => {
    sendData(response, 200, await listEmployees(store, tenantOf(request), hrActorOf(request), parseInput(employeeListSchema, request.query)));
  }));
  router.get('/linkable-users', handle(async (request, response) => {
    sendData(response, 200, await linkableUsers(store, tenantOf(request), hrActorOf(request)));
  }));
  router.post('/employees', handle(async (request, response) => {
    sendData(response, 201, await createEmployee(store, tenantOf(request), hrActorOf(request), parseInput(employeeSchema, request.body), metaOf(request)));
  }));
  router.get('/employees/:id', handle(async (request, response) => {
    sendData(response, 200, await getEmployee(store, tenantOf(request), hrActorOf(request), id(request, 'employee id')));
  }));
  router.put('/employees/:id', handle(async (request, response) => {
    sendData(response, 200, await updateEmployee(store, tenantOf(request), hrActorOf(request), id(request, 'employee id'), parseInput(employeeUpdateSchema, request.body), metaOf(request)));
  }));
  router.post('/employees/:id/change', handle(async (request, response) => {
    sendData(response, 200, await changeEmployee(store, tenantOf(request), hrActorOf(request), id(request, 'employee id'), parseInput(employeeChangeSchema, request.body), metaOf(request)));
  }));
  router.post('/employees/:id/separate', handle(async (request, response) => {
    sendData(response, 200, await separateEmployee(store, tenantOf(request), hrActorOf(request), id(request, 'employee id'), parseInput(separationSchema, request.body), metaOf(request)));
  }));
  router.post('/employees/:id/rejoin', handle(async (request, response) => {
    sendData(response, 200, await rejoinEmployee(store, tenantOf(request), hrActorOf(request), id(request, 'employee id'), parseInput(rejoinSchema, request.body), metaOf(request)));
  }));
  router.put('/employees/:id/allocations', handle(async (request, response) => {
    sendData(response, 200, await setAllocation(store, tenantOf(request), hrActorOf(request), id(request, 'employee id'), parseInput(allocationSchema, request.body), metaOf(request)));
  }));
  router.get('/employees/:id/attendance', handle(async (request, response) => {
    const { month } = parseInput(monthSchema, request.query);
    sendData(response, 200, await employeeMonth(store, tenantOf(request), hrActorOf(request), id(request, 'employee id'), month));
  }));

  // ----- site assignments and access requests -----
  router.post('/assignments', handle(async (request, response) => {
    sendData(response, 201, await assignSite(store, tenantOf(request), hrActorOf(request), parseInput(assignmentSchema, request.body), metaOf(request)));
  }));
  router.post('/assignments/:id/end', handle(async (request, response) => {
    const { validTo } = parseInput(endAssignmentSchema, request.body);
    sendData(response, 200, await endAssignment(store, tenantOf(request), hrActorOf(request), id(request, 'assignment id'), validTo, metaOf(request)));
  }));
  router.get('/site-requests', handle(async (request, response) => {
    const { status } = parseInput(siteRequestListSchema, request.query);
    sendData(response, 200, await listSiteRequests(store, tenantOf(request), hrActorOf(request), status));
  }));
  router.post('/site-requests/:id/decision', handle(async (request, response) => {
    sendData(response, 200, await decideSiteRequest(store, tenantOf(request), hrActorOf(request), id(request, 'request id'), parseInput(decisionSchema, request.body), metaOf(request)));
  }));

  // ----- attendance review -----
  router.get('/attendance', handle(async (request, response) => {
    sendData(response, 200, await attendanceRegister(store, tenantOf(request), hrActorOf(request), parseInput(registerSchema, request.query)));
  }));
  router.get('/exceptions', handle(async (request, response) => {
    sendData(response, 200, await attendanceExceptions(store, tenantOf(request), hrActorOf(request)));
  }));
  router.post('/punches/:id/decision', handle(async (request, response) => {
    sendData(response, 200, await decidePunch(store, tenantOf(request), hrActorOf(request), id(request, 'punch id'), parseInput(decisionSchema, request.body), metaOf(request)));
  }));
  router.post('/regularisations/:id/decision', handle(async (request, response) => {
    sendData(response, 200, await decideRegularisation(store, tenantOf(request), hrActorOf(request), id(request, 'regularisation id'), parseInput(decisionSchema, request.body), metaOf(request)));
  }));

  // ----- leave -----
  router.get('/leave-requests', handle(async (request, response) => {
    sendData(response, 200, await listLeave(store, tenantOf(request), hrActorOf(request), parseInput(leaveListSchema, request.query)));
  }));
  router.post('/leave-requests', handle(async (request, response) => {
    const input = parseInput(leaveOnBehalfSchema, request.body);
    sendData(response, 201, await applyLeaveOnBehalf(store, tenantOf(request), hrActorOf(request), input.employeeId, input, metaOf(request)));
  }));
  router.post('/leave-requests/:id/decision', handle(async (request, response) => {
    sendData(response, 200, await decideLeave(store, tenantOf(request), hrActorOf(request), id(request, 'leave request id'), parseInput(decisionSchema, request.body), metaOf(request)));
  }));
  router.post('/leave-requests/:id/cancel', handle(async (request, response) => {
    const { reason } = parseInput(reasonSchema, request.body);
    sendData(response, 200, await cancelLeave(store, tenantOf(request), hrActorOf(request), id(request, 'leave request id'), reason, metaOf(request)));
  }));
  return router;
}
