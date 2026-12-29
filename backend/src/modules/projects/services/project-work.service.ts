import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { isActiveMember } from '../../../shared/utils/people.js';
import type { MilestoneInput, MilestoneProgressInput, RiskInput } from '../validators/project.schema.js';
import { ensure, loadVisibleProject, type ProjectActor } from './project-access.js';
import { getProject } from './project.service.js';

async function requireMilestone(store: DataStore, tenantId: string, projectId: string, id: string) {
  const milestone = await store.milestones.findById(tenantId, id);
  if (!milestone || milestone.projectId !== projectId) {
    throw new AppError(404, 'MILESTONE_NOT_FOUND', 'Milestone was not found.');
  }
  return milestone;
}

export async function addMilestone(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  projectId: string,
  input: MilestoneInput,
  meta: RequestMeta,
) {
  const { project, can } = await loadVisibleProject(store, tenantId, actor, projectId);
  ensure(can.editMilestones, 'Only the Project Head, Project Manager or a project administrator can plan milestones.');
  await store.transaction(async (transaction) => {
    const created = await transaction.milestones.insert({
      tenantId,
      projectId,
      ...input,
      actualEnd: null,
      progress: 0,
      updatedById: actor.userId,
    });
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: 'milestone.created',
      entityType: 'project',
      entityId: projectId,
      metadata: { code: project.code, milestoneId: created.id, name: created.name },
      meta,
    });
  });
  return getProject(store, tenantId, actor, projectId);
}

export async function updateMilestone(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  projectId: string,
  id: string,
  input: MilestoneInput,
  meta: RequestMeta,
) {
  const { project, can } = await loadVisibleProject(store, tenantId, actor, projectId);
  ensure(can.editMilestones, 'Only the Project Head, Project Manager or a project administrator can plan milestones.');
  await requireMilestone(store, tenantId, projectId, id);
  await store.transaction(async (transaction) => {
    await transaction.milestones.update(tenantId, id, { ...input, updatedById: actor.userId });
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: 'milestone.updated',
      entityType: 'project',
      entityId: projectId,
      metadata: { code: project.code, milestoneId: id, name: input.name },
      meta,
    });
  });
  return getProject(store, tenantId, actor, projectId);
}

export async function recordMilestoneProgress(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  projectId: string,
  id: string,
  input: MilestoneProgressInput,
  meta: RequestMeta,
  today: string,
) {
  const { project, can } = await loadVisibleProject(store, tenantId, actor, projectId);
  ensure(can.updateProgress, 'Only the project team can update progress.');
  if (project.status !== 'ACTIVE') {
    throw new AppError(409, 'PROJECT_NOT_ACTIVE', 'Progress can be recorded only while the project is active.');
  }
  const milestone = await requireMilestone(store, tenantId, projectId, id);
  const actualEnd = input.progress === 100 ? (input.actualEnd ?? today) : null;
  if (actualEnd && actualEnd > today) {
    throw new AppError(422, 'ACTUAL_END_FUTURE', 'The completion date cannot be in the future.');
  }
  await store.transaction(async (transaction) => {
    await transaction.milestones.update(tenantId, id, { progress: input.progress, actualEnd, updatedById: actor.userId });
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: 'milestone.progress',
      entityType: 'project',
      entityId: projectId,
      metadata: {
        code: project.code,
        milestoneId: id,
        name: milestone.name,
        fromProgress: String(milestone.progress),
        toProgress: String(input.progress),
      },
      meta,
    });
  });
  return getProject(store, tenantId, actor, projectId);
}

export async function removeMilestone(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  projectId: string,
  id: string,
  meta: RequestMeta,
) {
  const { project, can } = await loadVisibleProject(store, tenantId, actor, projectId);
  ensure(can.editMilestones, 'Only the Project Head, Project Manager or a project administrator can plan milestones.');
  const milestone = await requireMilestone(store, tenantId, projectId, id);
  if (milestone.progress > 0) {
    throw new AppError(409, 'MILESTONE_HAS_PROGRESS', 'A milestone with recorded progress cannot be deleted.');
  }
  await store.transaction(async (transaction) => {
    await transaction.milestones.remove(tenantId, id);
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: 'milestone.deleted',
      entityType: 'project',
      entityId: projectId,
      metadata: { code: project.code, name: milestone.name },
      meta,
    });
  });
  return getProject(store, tenantId, actor, projectId);
}

export async function saveRisk(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  projectId: string,
  riskId: string | null,
  input: RiskInput,
  meta: RequestMeta,
) {
  const { project, can } = await loadVisibleProject(store, tenantId, actor, projectId);
  ensure(can.editRisks, 'Only the project team can maintain the risk register.');
  if (!(await isActiveMember(store, tenantId, input.ownerUserId))) {
    throw new AppError(422, 'RISK_OWNER_INVALID', 'Choose an active member of this company as the risk owner.');
  }
  if (riskId) {
    const current = await store.risks.findById(tenantId, riskId);
    if (!current || current.projectId !== projectId) {
      throw new AppError(404, 'RISK_NOT_FOUND', 'Risk was not found.');
    }
  }
  await store.transaction(async (transaction) => {
    const saved = riskId
      ? await transaction.risks.update(tenantId, riskId, input)
      : await transaction.risks.insert({ ...input, tenantId, projectId, raisedById: actor.userId });
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: riskId ? 'risk.updated' : 'risk.raised',
      entityType: 'project',
      entityId: projectId,
      metadata: { code: project.code, riskId: saved?.id ?? '', title: input.title, severity: input.severity, status: input.status },
      meta,
    });
  });
  return getProject(store, tenantId, actor, projectId);
}
