import { AppError } from '../../../shared/errors/app-error.js';
import { WORK_PACKAGES } from '../../../shared/types/bd.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import {
  isActiveAssignment,
  type MilestoneRecord,
  type ProjectRecord,
  type ProjectRole,
  type ProjectStatus,
  type TeamMemberRecord,
} from '../../../shared/types/projects.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { normalizeMoney, sumMoney } from '../../../shared/utils/decimal.js';
import { isActiveMember, loadPeople, localToday, maybePerson, personOf } from '../../../shared/utils/people.js';
import { documentCode, presentActivity } from '../../opportunities/services/bd-shared.js';
import { quotationLabel } from '../../tenders/services/tender.service.js';
import type {
  ApprovalDecisionInput,
  ProjectCreateInput,
  ProjectListInput,
  ProjectStatusInput,
  ProjectUpdateInput,
  TeamAssignInput,
} from '../validators/project.schema.js';
import {
  activeHolder,
  activeRoles,
  approvalRoute,
  capabilitiesOf,
  ensure,
  loadVisibleProject,
  type ProjectActor,
} from './project-access.js';

const percentOrNull = (value: string | null) => (value === null ? null : normalizeMoney(value));

const ROLE_LABELS: Record<ProjectRole, string> = {
  PROJECT_HEAD: 'Project Head',
  PROJECT_MANAGER: 'Project Manager',
  SITE_ENGINEER: 'Site Engineer',
};

// ---------- shared presentation ----------

/** Weighted average of milestone progress, 0 when there are no milestones. */
export function progressOf(milestones: readonly MilestoneRecord[]): number {
  const weight = milestones.reduce((sum, item) => sum + item.weight, 0);
  if (weight === 0) {
    return 0;
  }
  return Math.round(milestones.reduce((sum, item) => sum + item.weight * item.progress, 0) / weight);
}

export function isDelayed(milestone: MilestoneRecord, today: string): boolean {
  return milestone.progress < 100 && milestone.plannedEnd < today;
}

function projectBase(project: ProjectRecord) {
  return {
    id: project.id,
    code: project.code,
    name: project.name,
    clientName: project.clientName,
    clientContact: project.clientContact,
    clientEmail: project.clientEmail,
    clientMobile: project.clientMobile,
    siteAddress: project.siteAddress,
    city: project.city,
    state: project.state,
    contractValue: project.contractValue,
    taxPercent: project.taxPercent,
    startDate: project.startDate,
    endDate: project.endDate,
    status: project.status,
    paymentTerms: project.paymentTerms,
    advancePercent: project.advancePercent,
    retentionPercent: project.retentionPercent,
    defectLiabilityMonths: project.defectLiabilityMonths,
    commercialNotes: project.commercialNotes,
    closureNotes: project.closureNotes,
    activatedAt: project.activatedAt?.toISOString() ?? null,
    completedAt: project.completedAt?.toISOString() ?? null,
    closedAt: project.closedAt?.toISOString() ?? null,
    packages: project.packages,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

function presentTeam(team: readonly TeamMemberRecord[], people: Awaited<ReturnType<typeof loadPeople>>, today: string) {
  return team.map((member) => ({
    id: member.id,
    role: member.role,
    person: personOf(people, member.userId),
    validFrom: member.validFrom,
    validTo: member.validTo,
    active: isActiveAssignment(member, today),
    ended: member.endedAt !== null,
    endedAt: member.endedAt?.toISOString() ?? null,
    assignedBy: personOf(people, member.assignedById),
    endedBy: maybePerson(people, member.endedById),
  }));
}

// ---------- create from WIN ----------

async function assertMember(store: DataStore, tenantId: string, userId: string, role: ProjectRole) {
  if (!(await isActiveMember(store, tenantId, userId))) {
    throw new AppError(422, 'TEAM_MEMBER_INVALID', `Choose an active member of this company as ${ROLE_LABELS[role]}.`);
  }
}

export async function createProjectFromTender(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  input: ProjectCreateInput,
  meta: RequestMeta,
) {
  ensure(actor.manage, 'You do not have permission to create projects.');
  const tender = await store.tenders.findById(tenantId, input.tenderId);
  if (!tender) {
    throw new AppError(404, 'TENDER_NOT_FOUND', 'Tender was not found.');
  }
  if (tender.status !== 'WON') {
    throw new AppError(409, 'TENDER_NOT_WON', 'Only a tender recorded as WIN can become a project.');
  }
  if (await store.projects.findByTenderId(tenantId, tender.id)) {
    throw new AppError(409, 'PROJECT_EXISTS', 'A project already exists for this tender.');
  }
  const quotations = await store.quotations.listForTender(tenantId, tender.id);
  const final = quotations.find((item) => item.isFinal && item.status === 'SUBMITTED');
  if (!final) {
    throw new AppError(409, 'FINAL_QUOTATION_REQUIRED', 'The won tender has no submitted Final quotation.');
  }
  const engineers = [...new Set(input.siteEngineerIds)];
  if (input.projectHeadId === input.projectManagerId) {
    throw new AppError(422, 'TEAM_ROLES_CONFLICT', 'The Project Head and Project Manager must be different people.');
  }
  if (engineers.some((id) => id === input.projectHeadId || id === input.projectManagerId)) {
    throw new AppError(422, 'TEAM_ROLES_CONFLICT', 'A Site Engineer cannot also be the Project Head or Project Manager.');
  }
  await assertMember(store, tenantId, input.projectHeadId, 'PROJECT_HEAD');
  await assertMember(store, tenantId, input.projectManagerId, 'PROJECT_MANAGER');
  for (const id of engineers) {
    await assertMember(store, tenantId, id, 'SITE_ENGINEER');
  }
  const lead = await store.leads.findById(tenantId, tender.leadId);
  const scopes: Record<string, string | null> = {
    INTERIOR: lead?.interiorScope ?? null,
    MEP: lead?.mepScope ?? null,
    HVAC: lead?.hvacScope ?? null,
  };
  const packages = WORK_PACKAGES.flatMap((item) => {
    const lines = final.lines.filter((line) => line.package === item);
    return lines.length === 0
      ? []
      : [{ package: item, contractValue: sumMoney(lines.map((line) => line.amount)), lineCount: lines.length, scopeSummary: scopes[item] ?? null }];
  });
  const today = localToday();
  const year = Number(today.slice(0, 4));

  const project = await store.transaction(async (transaction) => {
    const sequence = await transaction.sequences.next(tenantId, 'PROJECT', year);
    const created = await transaction.projects.insert({
      tenantId,
      code: await documentCode(transaction, tenantId, 'PRJ', year, sequence),
      tenderId: tender.id,
      opportunityId: tender.opportunityId,
      leadId: tender.leadId,
      finalQuotationId: final.id,
      name: input.name,
      clientName: lead?.companyName ?? tender.title,
      clientContact: input.clientContact,
      clientEmail: input.clientEmail,
      clientMobile: input.clientMobile,
      siteAddress: input.siteAddress,
      city: input.city,
      state: input.state,
      contractValue: final.subtotal,
      taxPercent: final.taxPercent,
      startDate: input.startDate,
      endDate: input.endDate,
      status: 'DRAFT',
      paymentTerms: input.paymentTerms,
      advancePercent: percentOrNull(input.advancePercent),
      retentionPercent: percentOrNull(input.retentionPercent),
      defectLiabilityMonths: input.defectLiabilityMonths,
      commercialNotes: input.commercialNotes,
      closureNotes: null,
      activatedAt: null,
      completedAt: null,
      closedAt: null,
      approvalRound: 0,
      createdById: actor.userId,
      updatedById: actor.userId,
      packages,
    });
    const assignments: Array<[string, ProjectRole]> = [
      [input.projectHeadId, 'PROJECT_HEAD'],
      [input.projectManagerId, 'PROJECT_MANAGER'],
      ...engineers.map((id) => [id, 'SITE_ENGINEER'] as [string, ProjectRole]),
    ];
    for (const [userId, role] of assignments) {
      await transaction.projectTeam.add({
        tenantId,
        projectId: created.id,
        userId,
        role,
        validFrom: today,
        validTo: null,
        assignedById: actor.userId,
      });
    }
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: 'project.created',
      entityType: 'project',
      entityId: created.id,
      metadata: { code: created.code, tenderCode: tender.code, contractValue: created.contractValue },
      meta,
    });
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: 'tender.project_created',
      entityType: 'tender',
      entityId: tender.id,
      metadata: { projectId: created.id, projectCode: created.code },
      meta,
    });
    return created;
  });
  return { project: { id: project.id, code: project.code, status: project.status } };
}

// ---------- read ----------

export async function listProjects(store: DataStore, tenantId: string, actor: ProjectActor, query: ProjectListInput) {
  const today = localToday();
  const result = await store.projects.list(tenantId, {
    ...query,
    visibleTo: actor.readAll ? null : { userId: actor.userId, today },
  });
  const ids = result.items.map((item) => item.id);
  const [team, milestones, risks] = await Promise.all([
    store.projectTeam.listForProjects(tenantId, ids),
    store.milestones.listForProjects(tenantId, ids),
    store.risks.openCounts(tenantId, ids),
  ]);
  const people = await loadPeople(store, team.map((member) => member.userId));
  return {
    projects: result.items.map((project) => {
      const own = team.filter((member) => member.projectId === project.id);
      const head = activeHolder(own, 'PROJECT_HEAD', today);
      const manager = activeHolder(own, 'PROJECT_MANAGER', today);
      const marks = milestones.filter((item) => item.projectId === project.id);
      return {
        id: project.id,
        code: project.code,
        name: project.name,
        clientName: project.clientName,
        city: project.city,
        status: project.status,
        contractValue: project.contractValue,
        startDate: project.startDate,
        endDate: project.endDate,
        projectHead: head ? personOf(people, head.userId) : null,
        projectManager: manager ? personOf(people, manager.userId) : null,
        siteEngineers: own
          .filter((member) => member.role === 'SITE_ENGINEER' && isActiveAssignment(member, today))
          .map((member) => personOf(people, member.userId)),
        myRoles: activeRoles(own, actor.userId, today),
        progress: progressOf(marks),
        delayedMilestones: marks.filter((item) => isDelayed(item, today)).length,
        openRisks: risks[project.id] ?? 0,
      };
    }),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

export async function summarizeProjects(store: DataStore, tenantId: string, actor: ProjectActor) {
  const today = localToday();
  const counts = await store.projects.statusCounts(tenantId, actor.readAll ? null : { userId: actor.userId, today });
  const queue = await approvalQueue(store, tenantId, actor);
  const all = Object.values(counts);
  return {
    total: all.reduce((sum, item) => sum + (item?.count ?? 0), 0),
    portfolioValue: sumMoney(all.map((item) => item?.value ?? '0.00')),
    byStatus: counts,
    awaitingMyApproval: queue.projects.length,
    scope: actor.readAll ? 'ALL' : 'ASSIGNED',
  };
}

/** Projects waiting for this user's decision as the assigned Project Manager or Project Head. */
export async function approvalQueue(store: DataStore, tenantId: string, actor: ProjectActor) {
  const today = localToday();
  const assignments = (await store.projectTeam.listOpenForUser(tenantId, actor.userId)).filter((member) =>
    isActiveAssignment(member, today),
  );
  const projects = await store.projects.findManyByIds(
    tenantId,
    [...new Set(assignments.map((member) => member.projectId))],
  );
  const waiting = projects.filter((project) =>
    assignments.some(
      (member) =>
        member.projectId === project.id &&
        ((project.status === 'PENDING_PM_APPROVAL' && member.role === 'PROJECT_MANAGER') ||
          (project.status === 'PENDING_PH_APPROVAL' && member.role === 'PROJECT_HEAD')),
    ),
  );
  return {
    projects: waiting
      .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime())
      .map((project) => ({
        id: project.id,
        code: project.code,
        name: project.name,
        clientName: project.clientName,
        contractValue: project.contractValue,
        status: project.status,
        waitingSince: project.updatedAt.toISOString(),
        stage: project.status === 'PENDING_PM_APPROVAL' ? ('PROJECT_MANAGER' as const) : ('PROJECT_HEAD' as const),
      })),
  };
}

export async function getProject(store: DataStore, tenantId: string, actor: ProjectActor, id: string) {
  const { project, team, roles, today, can } = await loadVisibleProject(store, tenantId, actor, id);
  const [approvals, milestones, risks, activity, lead, opportunity, tender, finalQuotation, route] = await Promise.all([
    store.projectApprovals.listForProject(tenantId, id),
    store.milestones.listForProjects(tenantId, [id]),
    store.risks.listForProject(tenantId, id),
    presentActivity(store, tenantId, 'project', id),
    store.leads.findById(tenantId, project.leadId),
    store.opportunities.findById(tenantId, project.opportunityId),
    store.tenders.findById(tenantId, project.tenderId),
    store.quotations.findById(tenantId, project.finalQuotationId),
    approvalRoute(store, tenantId),
  ]);
  const people = await loadPeople(store, [
    ...team.flatMap((member) => [member.userId, member.assignedById, member.endedById]),
    ...approvals.map((item) => item.decidedById),
    ...milestones.map((item) => item.updatedById),
    ...risks.flatMap((item) => [item.ownerUserId, item.raisedById]),
    project.createdById,
  ]);
  return {
    project: { ...projectBase(project), createdBy: personOf(people, project.createdById) },
    source: {
      lead: lead ? { id: lead.id, code: lead.code } : null,
      opportunity: opportunity ? { id: opportunity.id, code: opportunity.code } : null,
      tender: tender ? { id: tender.id, code: tender.code } : null,
      finalQuotation: finalQuotation
        ? { id: finalQuotation.id, label: quotationLabel(finalQuotation), total: finalQuotation.total, subtotal: finalQuotation.subtotal }
        : null,
    },
    team: presentTeam(team, people, today),
    approvalRoute: route,
    approvals: approvals.map((item) => ({
      id: item.id,
      round: item.round,
      stage: item.stage,
      decision: item.decision,
      remarks: item.remarks,
      decidedBy: personOf(people, item.decidedById),
      decidedAt: item.decidedAt.toISOString(),
    })),
    progress: progressOf(milestones),
    milestones: milestones.map((item) => ({
      id: item.id,
      name: item.name,
      plannedStart: item.plannedStart,
      plannedEnd: item.plannedEnd,
      actualEnd: item.actualEnd,
      weight: item.weight,
      progress: item.progress,
      notes: item.notes,
      delayed: isDelayed(item, today),
      updatedBy: personOf(people, item.updatedById),
      updatedAt: item.updatedAt.toISOString(),
    })),
    risks: risks.map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description,
      severity: item.severity,
      likelihood: item.likelihood,
      mitigation: item.mitigation,
      status: item.status,
      owner: personOf(people, item.ownerUserId),
      raisedBy: personOf(people, item.raisedById),
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    })),
    activity,
    myRoles: roles,
    can,
  };
}

// ---------- edit ----------

const TRACKED_FIELDS = [
  'name',
  'clientContact',
  'clientEmail',
  'clientMobile',
  'siteAddress',
  'city',
  'state',
  'startDate',
  'endDate',
  'paymentTerms',
  'advancePercent',
  'retentionPercent',
  'defectLiabilityMonths',
  'commercialNotes',
] as const;

export async function updateProject(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  id: string,
  input: ProjectUpdateInput,
  meta: RequestMeta,
) {
  const { project, can } = await loadVisibleProject(store, tenantId, actor, id);
  ensure(can.edit, 'Only the Project Head, Project Manager or a project administrator can edit this project now.');
  const next = { ...input, advancePercent: percentOrNull(input.advancePercent), retentionPercent: percentOrNull(input.retentionPercent) };
  const changed = TRACKED_FIELDS.filter((field) => String(project[field] ?? '') !== String(next[field] ?? ''));
  await store.transaction(async (transaction) => {
    await transaction.projects.update(tenantId, id, {
      ...input,
      advancePercent: percentOrNull(input.advancePercent),
      retentionPercent: percentOrNull(input.retentionPercent),
      updatedById: actor.userId,
    });
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: 'project.updated',
      entityType: 'project',
      entityId: id,
      metadata: { code: project.code, fields: changed.join(', ') },
      meta,
    });
  });
  return getProject(store, tenantId, actor, id);
}

// ---------- team ----------

export async function assignTeamMember(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  id: string,
  input: TeamAssignInput,
  meta: RequestMeta,
) {
  const { project, team, today, can } = await loadVisibleProject(store, tenantId, actor, id);
  ensure(can.manageTeam, 'Only the Project Head or a project administrator can change the team.');
  await assertMember(store, tenantId, input.userId, input.role);
  const open = team.filter((member) => member.endedAt === null);
  if (open.some((member) => member.userId === input.userId && member.role === input.role)) {
    throw new AppError(409, 'ALREADY_ASSIGNED', `This person is already assigned as ${ROLE_LABELS[input.role]}.`);
  }
  const leadership = input.role !== 'SITE_ENGINEER';
  if (open.some((member) => member.userId === input.userId && (leadership || member.role !== 'SITE_ENGINEER'))) {
    throw new AppError(409, 'TEAM_ROLES_CONFLICT', 'One person can hold only one leadership role on a project.');
  }
  // Project Head and Project Manager are single seats: a new holder replaces the current one from today.
  const validFrom = leadership ? today : (input.validFrom ?? today);
  if (validFrom < today) {
    throw new AppError(422, 'VALID_FROM_PAST', 'An assignment cannot start in the past.');
  }
  const replaced = leadership ? open.filter((member) => member.role === input.role) : [];
  await store.transaction(async (transaction) => {
    for (const member of replaced) {
      await transaction.projectTeam.end(tenantId, member.id, { endedById: actor.userId, endedAt: new Date(), validTo: today });
    }
    const added = await transaction.projectTeam.add({
      tenantId,
      projectId: id,
      userId: input.userId,
      role: input.role,
      validFrom,
      validTo: leadership ? null : input.validTo,
      assignedById: actor.userId,
    });
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: replaced.length > 0 ? 'project.team_replaced' : 'project.team_assigned',
      entityType: 'project',
      entityId: id,
      metadata: {
        code: project.code,
        role: input.role,
        userId: added.userId,
        replacedUserId: replaced[0]?.userId ?? '',
      },
      meta,
    });
  });
  return getProject(store, tenantId, actor, id);
}

export async function endTeamMember(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  id: string,
  memberId: string,
  meta: RequestMeta,
) {
  const { project, team, today, can } = await loadVisibleProject(store, tenantId, actor, id);
  ensure(can.manageTeam, 'Only the Project Head or a project administrator can change the team.');
  const member = team.find((item) => item.id === memberId);
  if (!member || member.endedAt) {
    throw new AppError(404, 'ASSIGNMENT_NOT_FOUND', 'That assignment was not found or has already ended.');
  }
  if (member.role !== 'SITE_ENGINEER') {
    throw new AppError(409, 'REPLACE_INSTEAD', `Assign a new ${ROLE_LABELS[member.role]} instead. The seat cannot be left empty.`);
  }
  await store.transaction(async (transaction) => {
    await transaction.projectTeam.end(tenantId, memberId, {
      endedById: actor.userId,
      endedAt: new Date(),
      validTo: member.validFrom > today ? member.validFrom : today,
    });
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: 'project.team_ended',
      entityType: 'project',
      entityId: id,
      metadata: { code: project.code, role: member.role, userId: member.userId },
      meta,
    });
  });
  return getProject(store, tenantId, actor, id);
}

// ---------- setup approval ----------

export async function submitForApproval(store: DataStore, tenantId: string, actor: ProjectActor, id: string, meta: RequestMeta) {
  const { project, team, today, can } = await loadVisibleProject(store, tenantId, actor, id);
  ensure(can.submit, 'Only a project administrator can submit a draft project for approval.');
  const missing = (['PROJECT_HEAD', 'PROJECT_MANAGER', 'SITE_ENGINEER'] as const).filter(
    (role) => !activeHolder(team, role, today),
  );
  if (missing.length > 0) {
    throw new AppError(409, 'TEAM_INCOMPLETE', `Assign ${missing.map((role) => ROLE_LABELS[role]).join(', ')} before submitting.`);
  }
  const route = await approvalRoute(store, tenantId);
  const next: ProjectStatus = route === 'NONE' ? 'ACTIVE' : 'PENDING_PM_APPROVAL';
  await store.transaction(async (transaction) => {
    await transaction.projects.update(tenantId, id, {
      status: next,
      approvalRound: project.approvalRound + 1,
      updatedById: actor.userId,
      ...(next === 'ACTIVE' ? { activatedAt: new Date() } : {}),
    });
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: next === 'ACTIVE' ? 'project.activated' : 'project.submitted',
      entityType: 'project',
      entityId: id,
      metadata: { code: project.code, route, round: String(project.approvalRound + 1) },
      meta,
    });
  });
  return getProject(store, tenantId, actor, id);
}

export async function decideApproval(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  id: string,
  input: ApprovalDecisionInput,
  meta: RequestMeta,
) {
  const { project, can } = await loadVisibleProject(store, tenantId, actor, id);
  if (project.status !== 'PENDING_PM_APPROVAL' && project.status !== 'PENDING_PH_APPROVAL') {
    throw new AppError(409, 'NOT_PENDING_APPROVAL', 'This project is not waiting for approval.');
  }
  const stage = project.status === 'PENDING_PM_APPROVAL' ? 'PROJECT_MANAGER' : 'PROJECT_HEAD';
  ensure(can.approve, `Only the assigned ${ROLE_LABELS[stage]} can decide at this stage.`);
  const route = await approvalRoute(store, tenantId);
  let next: ProjectStatus = 'DRAFT';
  if (input.decision === 'APPROVE') {
    next = stage === 'PROJECT_MANAGER' && route === 'PM_THEN_PH' ? 'PENDING_PH_APPROVAL' : 'ACTIVE';
  }
  await store.transaction(async (transaction) => {
    await transaction.projectApprovals.add({
      tenantId,
      projectId: id,
      round: project.approvalRound,
      stage,
      decision: input.decision === 'APPROVE' ? 'APPROVED' : 'SENT_BACK',
      remarks: input.remarks,
      decidedById: actor.userId,
      decidedAt: new Date(),
    });
    await transaction.projects.update(tenantId, id, {
      status: next,
      updatedById: actor.userId,
      ...(next === 'ACTIVE' ? { activatedAt: new Date() } : {}),
    });
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: input.decision === 'APPROVE' ? 'project.approved' : 'project.sent_back',
      entityType: 'project',
      entityId: id,
      metadata: { code: project.code, stage, remarks: input.remarks ?? '', nextStatus: next },
      meta,
    });
  });
  return getProject(store, tenantId, actor, id);
}

// ---------- lifecycle ----------

const TRANSITIONS: Record<string, ProjectStatus[]> = {
  ACTIVE: ['ON_HOLD', 'COMPLETED'],
  ON_HOLD: ['ACTIVE', 'COMPLETED'],
  COMPLETED: ['ACTIVE', 'CLOSED'],
};

export async function changeProjectStatus(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  id: string,
  input: ProjectStatusInput,
  meta: RequestMeta,
) {
  const { project, can } = await loadVisibleProject(store, tenantId, actor, id);
  const allowed = TRANSITIONS[project.status] ?? [];
  if (!allowed.includes(input.status)) {
    throw new AppError(409, 'STATUS_TRANSITION_INVALID', `A project in ${project.status} cannot move to ${input.status}.`);
  }
  if (input.status === 'CLOSED') {
    ensure(can.close, 'Only the Project Head or a project administrator can close a project.');
    if (!input.remarks) {
      throw new AppError(422, 'CLOSURE_NOTES_REQUIRED', 'Closure notes are required to close a project.');
    }
  } else {
    ensure(can.changeStatus, 'Only the Project Head, Project Manager or a project administrator can change the status.');
  }
  if (input.status === 'ON_HOLD' && !input.remarks) {
    throw new AppError(422, 'REMARKS_REQUIRED', 'Give a reason for putting the project on hold.');
  }
  await store.transaction(async (transaction) => {
    await transaction.projects.update(tenantId, id, {
      status: input.status,
      updatedById: actor.userId,
      ...(input.status === 'COMPLETED' ? { completedAt: new Date() } : {}),
      ...(input.status === 'ACTIVE' && project.status === 'COMPLETED' ? { completedAt: null } : {}),
      ...(input.status === 'CLOSED' ? { closedAt: new Date(), closureNotes: input.remarks } : {}),
    });
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: 'project.status_changed',
      entityType: 'project',
      entityId: id,
      metadata: { code: project.code, fromStatus: project.status, toStatus: input.status, remarks: input.remarks ?? '' },
      meta,
    });
  });
  return getProject(store, tenantId, actor, id);
}

/** Project for a tender, if the actor may see it. Used on the tender page. */
export async function projectForTender(store: DataStore, tenantId: string, actor: ProjectActor, tenderId: string) {
  const project = await store.projects.findByTenderId(tenantId, tenderId);
  if (!project) {
    return { project: null };
  }
  const team = await store.projectTeam.listForProject(tenantId, project.id);
  const roles = activeRoles(team, actor.userId, localToday());
  const visible = actor.readAll || roles.length > 0;
  return {
    project: { id: visible ? project.id : null, code: project.code, status: project.status, canOpen: visible },
    can: capabilitiesOf(project, roles, actor),
  };
}

/** People who can be put on a project team: active members of the company. */
export async function teamCandidates(store: DataStore, tenantId: string) {
  const owners = await store.leads.listOwners(tenantId);
  return {
    people: owners.map((owner) => ({
      id: owner.id,
      name: [owner.firstName, owner.lastName].filter(Boolean).join(' ') || owner.email,
      email: owner.email,
    })),
  };
}
