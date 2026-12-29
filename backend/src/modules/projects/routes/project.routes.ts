import { Router, type Request } from 'express';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { PERMISSIONS } from '../../../shared/constants/security.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { handle, metaOf, routeId } from '../../../shared/utils/http.js';
import { localToday } from '../../../shared/utils/people.js';
import type { ProjectActor } from '../services/project-access.js';
import {
  addBoqLine,
  createBoqVersion,
  decideBoqVersion,
  getBoq,
  getBoqVersion,
  removeBoqLine,
  sourceLines,
  submitBoqVersion,
  updateBoqLine,
  updateBoqVersion,
} from '../../boq/services/boq.service.js';
import {
  boqDecisionSchema,
  boqLineUpdateSchema,
  boqNewLineSchema,
  boqVersionCreateSchema,
  boqVersionUpdateSchema,
} from '../../boq/validators/boq.schema.js';
import {
  addMilestone,
  recordMilestoneProgress,
  removeMilestone,
  saveRisk,
  updateMilestone,
} from '../services/project-work.service.js';
import {
  approvalQueue,
  assignTeamMember,
  changeProjectStatus,
  createProjectFromTender,
  decideApproval,
  endTeamMember,
  getProject,
  listProjects,
  projectForTender,
  submitForApproval,
  summarizeProjects,
  teamCandidates,
  updateProject,
} from '../services/project.service.js';
import {
  approvalDecisionSchema,
  milestoneProgressSchema,
  milestoneSchema,
  projectCreateSchema,
  projectListSchema,
  projectStatusSchema,
  projectUpdateSchema,
  riskSchema,
  teamAssignSchema,
} from '../validators/project.schema.js';

/**
 * Project access is decided per project, not only by permission:
 * anyone on a project's active team can open it; `projects.read_all` sees every project.
 */
function actorOf(request: Request): ProjectActor {
  const superAdmin = request.auth?.user.platformRole === 'SUPER_ADMIN';
  const permissions = request.tenant?.permissions ?? [];
  return {
    userId: request.auth!.user.id,
    readAll: superAdmin || permissions.includes(PERMISSIONS.projectsReadAll),
    manage: superAdmin || permissions.includes(PERMISSIONS.projectsManage),
  };
}

export function createProjectRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));
  const tenantOf = (request: Request) => request.tenant!.tenantId;
  const id = (request: Request) => routeId(request.params.id, 'project id');

  router.get('/summary', handle(async (request, response) => {
    sendData(response, 200, await summarizeProjects(store, tenantOf(request), actorOf(request)));
  }));
  router.get('/approvals', handle(async (request, response) => {
    sendData(response, 200, await approvalQueue(store, tenantOf(request), actorOf(request)));
  }));
  router.get('/people', handle(async (request, response) => {
    sendData(response, 200, await teamCandidates(store, tenantOf(request)));
  }));
  router.get('/by-tender/:tenderId', handle(async (request, response) => {
    sendData(response, 200, await projectForTender(store, tenantOf(request), actorOf(request), routeId(request.params.tenderId, 'tender id')));
  }));
  router.get('/', handle(async (request, response) => {
    sendData(response, 200, await listProjects(store, tenantOf(request), actorOf(request), parseInput(projectListSchema, request.query)));
  }));
  router.post('/', handle(async (request, response) => {
    const input = parseInput(projectCreateSchema, request.body);
    sendData(response, 201, await createProjectFromTender(store, tenantOf(request), actorOf(request), input, metaOf(request)));
  }));
  router.get('/:id', handle(async (request, response) => {
    sendData(response, 200, await getProject(store, tenantOf(request), actorOf(request), id(request)));
  }));
  router.put('/:id', handle(async (request, response) => {
    const input = parseInput(projectUpdateSchema, request.body);
    sendData(response, 200, await updateProject(store, tenantOf(request), actorOf(request), id(request), input, metaOf(request)));
  }));
  router.post('/:id/team', handle(async (request, response) => {
    const input = parseInput(teamAssignSchema, request.body);
    sendData(response, 200, await assignTeamMember(store, tenantOf(request), actorOf(request), id(request), input, metaOf(request)));
  }));
  router.post('/:id/team/:memberId/end', handle(async (request, response) => {
    const memberId = routeId(request.params.memberId, 'assignment id');
    sendData(response, 200, await endTeamMember(store, tenantOf(request), actorOf(request), id(request), memberId, metaOf(request)));
  }));
  router.post('/:id/submit', handle(async (request, response) => {
    sendData(response, 200, await submitForApproval(store, tenantOf(request), actorOf(request), id(request), metaOf(request)));
  }));
  router.post('/:id/decision', handle(async (request, response) => {
    const input = parseInput(approvalDecisionSchema, request.body);
    sendData(response, 200, await decideApproval(store, tenantOf(request), actorOf(request), id(request), input, metaOf(request)));
  }));
  router.patch('/:id/status', handle(async (request, response) => {
    const input = parseInput(projectStatusSchema, request.body);
    sendData(response, 200, await changeProjectStatus(store, tenantOf(request), actorOf(request), id(request), input, metaOf(request)));
  }));
  router.post('/:id/milestones', handle(async (request, response) => {
    const input = parseInput(milestoneSchema, request.body);
    sendData(response, 201, await addMilestone(store, tenantOf(request), actorOf(request), id(request), input, metaOf(request)));
  }));
  router.put('/:id/milestones/:milestoneId', handle(async (request, response) => {
    const input = parseInput(milestoneSchema, request.body);
    const milestoneId = routeId(request.params.milestoneId, 'milestone id');
    sendData(response, 200, await updateMilestone(store, tenantOf(request), actorOf(request), id(request), milestoneId, input, metaOf(request)));
  }));
  router.patch('/:id/milestones/:milestoneId/progress', handle(async (request, response) => {
    const input = parseInput(milestoneProgressSchema, request.body);
    const milestoneId = routeId(request.params.milestoneId, 'milestone id');
    sendData(
      response,
      200,
      await recordMilestoneProgress(store, tenantOf(request), actorOf(request), id(request), milestoneId, input, metaOf(request), localToday()),
    );
  }));
  router.delete('/:id/milestones/:milestoneId', handle(async (request, response) => {
    const milestoneId = routeId(request.params.milestoneId, 'milestone id');
    sendData(response, 200, await removeMilestone(store, tenantOf(request), actorOf(request), id(request), milestoneId, metaOf(request)));
  }));
  router.post('/:id/risks', handle(async (request, response) => {
    const input = parseInput(riskSchema, request.body);
    sendData(response, 201, await saveRisk(store, tenantOf(request), actorOf(request), id(request), null, input, metaOf(request)));
  }));
  router.put('/:id/risks/:riskId', handle(async (request, response) => {
    const input = parseInput(riskSchema, request.body);
    const riskId = routeId(request.params.riskId, 'risk id');
    sendData(response, 200, await saveRisk(store, tenantOf(request), actorOf(request), id(request), riskId, input, metaOf(request)));
  }));

  // ---------- BOQ ----------
  const versionId = (request: Request) => routeId(request.params.versionId, 'BOQ version id');
  const itemId = (request: Request) => routeId(request.params.itemId, 'BOQ item id');

  router.get('/:id/boq', handle(async (request, response) => {
    sendData(response, 200, await getBoq(store, tenantOf(request), actorOf(request), id(request)));
  }));
  router.get('/:id/boq/source-lines', handle(async (request, response) => {
    sendData(response, 200, await sourceLines(store, tenantOf(request), actorOf(request), id(request)));
  }));
  router.post('/:id/boq/versions', handle(async (request, response) => {
    const input = parseInput(boqVersionCreateSchema, request.body);
    sendData(response, 201, await createBoqVersion(store, tenantOf(request), actorOf(request), id(request), input, metaOf(request)));
  }));
  router.get('/:id/boq/versions/:versionId', handle(async (request, response) => {
    sendData(response, 200, await getBoqVersion(store, tenantOf(request), actorOf(request), id(request), versionId(request)));
  }));
  router.put('/:id/boq/versions/:versionId', handle(async (request, response) => {
    const input = parseInput(boqVersionUpdateSchema, request.body);
    sendData(response, 200, await updateBoqVersion(store, tenantOf(request), actorOf(request), id(request), versionId(request), input));
  }));
  router.post('/:id/boq/versions/:versionId/lines', handle(async (request, response) => {
    const input = parseInput(boqNewLineSchema, request.body);
    sendData(response, 201, await addBoqLine(store, tenantOf(request), actorOf(request), id(request), versionId(request), input, metaOf(request)));
  }));
  router.put('/:id/boq/versions/:versionId/lines/:itemId', handle(async (request, response) => {
    const input = parseInput(boqLineUpdateSchema, request.body);
    sendData(response, 200, await updateBoqLine(store, tenantOf(request), actorOf(request), id(request), versionId(request), itemId(request), input));
  }));
  router.delete('/:id/boq/versions/:versionId/lines/:itemId', handle(async (request, response) => {
    sendData(response, 200, await removeBoqLine(store, tenantOf(request), actorOf(request), id(request), versionId(request), itemId(request)));
  }));
  router.post('/:id/boq/versions/:versionId/submit', handle(async (request, response) => {
    sendData(response, 200, await submitBoqVersion(store, tenantOf(request), actorOf(request), id(request), versionId(request), metaOf(request)));
  }));
  router.post('/:id/boq/versions/:versionId/decision', handle(async (request, response) => {
    const input = parseInput(boqDecisionSchema, request.body);
    sendData(response, 200, await decideBoqVersion(store, tenantOf(request), actorOf(request), id(request), versionId(request), input, metaOf(request)));
  }));

  return router;
}
