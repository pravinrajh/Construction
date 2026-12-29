import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import {
  isActiveAssignment,
  SETUP_APPROVAL_ROUTES,
  SETUP_APPROVAL_SETTING,
  type ProjectRecord,
  type ProjectRole,
  type SetupApprovalRoute,
  type TeamMemberRecord,
} from '../../../shared/types/projects.js';
import { localToday } from '../../../shared/utils/people.js';

/** Who is asking, and what their company role allows across all projects. */
export type ProjectActor = {
  userId: string;
  /** Sees every project in the company (management, admin). */
  readAll: boolean;
  /** Creates projects, edits them, assigns teams, submits for approval. */
  manage: boolean;
};

export function activeRoles(team: readonly TeamMemberRecord[], userId: string, today: string): ProjectRole[] {
  return [...new Set(team.filter((member) => member.userId === userId && isActiveAssignment(member, today)).map((member) => member.role))];
}

export function activeHolder(team: readonly TeamMemberRecord[], role: ProjectRole, today: string): TeamMemberRecord | undefined {
  return team.find((member) => member.role === role && isActiveAssignment(member, today));
}

export type ProjectCapabilities = {
  edit: boolean;
  manageTeam: boolean;
  submit: boolean;
  approve: boolean;
  changeStatus: boolean;
  close: boolean;
  editMilestones: boolean;
  updateProgress: boolean;
  editRisks: boolean;
};

const EDITABLE = new Set(['DRAFT', 'ACTIVE', 'ON_HOLD']);
const WORKING = new Set(['DRAFT', 'PENDING_PM_APPROVAL', 'PENDING_PH_APPROVAL', 'ACTIVE', 'ON_HOLD', 'COMPLETED']);

export function capabilitiesOf(project: ProjectRecord, roles: readonly ProjectRole[], actor: ProjectActor): ProjectCapabilities {
  const head = roles.includes('PROJECT_HEAD');
  const manager = roles.includes('PROJECT_MANAGER');
  const engineer = roles.includes('SITE_ENGINEER');
  const leader = actor.manage || head || manager;
  const working = WORKING.has(project.status);
  return {
    edit: leader && EDITABLE.has(project.status),
    manageTeam: (actor.manage || head) && working,
    submit: actor.manage && project.status === 'DRAFT',
    approve:
      (project.status === 'PENDING_PM_APPROVAL' && manager) || (project.status === 'PENDING_PH_APPROVAL' && head),
    changeStatus: leader && ['ACTIVE', 'ON_HOLD', 'COMPLETED'].includes(project.status),
    close: (actor.manage || head) && project.status === 'COMPLETED',
    editMilestones: leader && working,
    updateProgress: (leader || engineer) && working,
    editRisks: (leader || engineer) && working,
  };
}

/**
 * Loads a project the actor may see: anyone on its active team, or anyone with company-wide read.
 * Others get 404 so project existence is not revealed.
 */
export async function loadVisibleProject(store: DataStore, tenantId: string, actor: ProjectActor, projectId: string) {
  const project = await store.projects.findById(tenantId, projectId);
  if (!project) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project was not found.');
  }
  const today = localToday();
  const team = await store.projectTeam.listForProject(tenantId, projectId);
  const roles = activeRoles(team, actor.userId, today);
  if (!actor.readAll && roles.length === 0) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project was not found.');
  }
  return { project, team, roles, today, can: capabilitiesOf(project, roles, actor) };
}

export function ensure(allowed: boolean, message: string): void {
  if (!allowed) {
    throw new AppError(403, 'PERMISSION_DENIED', message);
  }
}

export async function approvalRoute(store: DataStore, tenantId: string): Promise<SetupApprovalRoute> {
  const tenant = await store.tenants.findById(tenantId);
  const value = tenant?.settings[SETUP_APPROVAL_SETTING];
  return (SETUP_APPROVAL_ROUTES as readonly string[]).includes(value ?? '') ? (value as SetupApprovalRoute) : 'PM_THEN_PH';
}
