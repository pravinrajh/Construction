import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type {
  ApprovalStage,
  ApprovalStepRecord,
  IndentLineDraft,
  IndentLineRecord,
  IndentRecord,
  VarianceFlag,
} from '../../../shared/types/indents.js';
import { isActiveAssignment, type ProjectRole } from '../../../shared/types/projects.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import {
  compareQuantity,
  lineAmount,
  normalizeMoney,
  normalizeQuantity,
  subtractQuantity,
  sumMoney,
  sumQuantity,
} from '../../../shared/utils/decimal.js';
import { loadPeople, localToday, maybePerson, personOf } from '../../../shared/utils/people.js';
import { cancelRoute, decideStep, pendingStep, startRoute, type RouteStage } from '../../approvals/services/approval-engine.js';
import { documentCode } from '../../opportunities/services/bd-shared.js';
import { activeRoles } from '../../projects/services/project-access.js';
import type { IndentDecisionInput, IndentInput, IndentLineInput, IndentListInput, IndentUpdateInput } from '../validators/indent.schema.js';
import { describeRules, loadIndentRules, parseRules, type IndentRules } from './indent-rules.js';

export const ENTITY = 'INDENT';

export type IndentActor = {
  userId: string;
  /** projects.manage: may raise indents on any project. */
  manage: boolean;
  /** indents.read_all or projects.read_all. */
  readAll: boolean;
  director: boolean;
  md: boolean;
};

const STAGE_LABELS: Record<ApprovalStage, string> = {
  PROJECT_MANAGER: 'Project Manager',
  PROJECT_HEAD: 'Project Head',
  DIRECTOR: 'Director',
  MD: 'MD',
  PURCHASE_APPROVER: 'Purchase approver',
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function ensure(allowed: boolean, message: string): void {
  if (!allowed) {
    throw new AppError(403, 'PERMISSION_DENIED', message);
  }
}

// ---------- project context ----------

async function projectContext(store: DataStore, tenantId: string, actor: IndentActor, projectId: string) {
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
  return { project, team, roles, today };
}

async function currentBoq(store: DataStore, tenantId: string, projectId: string) {
  const versions = await store.boq.listVersions(tenantId, projectId);
  const current = [...versions].reverse().find((version) => version.status === 'APPROVED');
  if (!current) {
    return null;
  }
  const [lines, items] = await Promise.all([store.boq.listLines(tenantId, [current.id]), store.boq.listItems(tenantId, projectId)]);
  return { version: current, lines: new Map(lines.map((line) => [line.itemId, line])), items: new Map(items.map((item) => [item.id, item])) };
}

/** Projects whose indents the actor may see, or null for all. */
async function visibleProjectIds(store: DataStore, tenantId: string, actor: IndentActor): Promise<string[] | null> {
  if (actor.readAll) {
    return null;
  }
  const today = localToday();
  const open = await store.projectTeam.listOpenForUser(tenantId, actor.userId);
  return [...new Set(open.filter((member) => isActiveAssignment(member, today)).map((member) => member.projectId))];
}

// ---------- evaluation against the BOQ ----------

type Evaluation = {
  lines: IndentLineDraft[];
  estimatedValue: string;
  varianceFlag: VarianceFlag;
  hasNonBoq: boolean;
  projectOverrunPct: number;
  consumptionPct: number | null;
  maxLineVariancePct: number | null;
  warnings: string[];
  route: RouteStage[];
};

/**
 * Checks each line against the current approved BOQ, after quantities already approved on other indents.
 * Pending indents of the same project are reported as open requests, not counted as consumed.
 */
export async function evaluateIndent(
  store: DataStore,
  tenantId: string,
  projectId: string,
  inputs: readonly IndentLineInput[],
  excludeIndentId: string | null,
  rules: IndentRules,
): Promise<Evaluation> {
  const boq = await currentBoq(store, tenantId, projectId);
  if (!boq) {
    throw new AppError(409, 'BOQ_NOT_APPROVED', 'This project has no approved BOQ yet. Indents are raised against the approved BOQ.');
  }
  const committed = await store.indents.committedLines(tenantId, projectId, ['APPROVED', 'PENDING_APPROVAL'], excludeIndentId);
  const approved = committed.filter((line) => line.indentStatus === 'APPROVED');
  const pending = committed.filter((line) => line.indentStatus === 'PENDING_APPROVAL');
  const qtyFor = (rows: typeof committed, itemId: string) => sumQuantity(rows.filter((row) => row.boqItemId === itemId).map((row) => row.quantity));
  const materialIds = inputs.flatMap((line) => (line.materialId ? [line.materialId] : []));
  const materials = new Map((await store.materials.findManyByIds(tenantId, materialIds)).map((item) => [item.id, item]));
  const seen = new Map<string, string>();
  const warnings: string[] = [];

  const lines: IndentLineDraft[] = inputs.map((input, index) => {
    const quantity = normalizeQuantity(input.quantity);
    const label = `Line ${index + 1}`;
    if (input.boqItemId) {
      const item = boq.items.get(input.boqItemId);
      const boqLine = boq.lines.get(input.boqItemId);
      if (!item || !boqLine) {
        throw new AppError(422, 'BOQ_ITEM_INVALID', `${label}: choose an item from the current approved BOQ.`);
      }
      // Several lines of one indent against the same item count together.
      const earlierInIndent = seen.get(item.id) ?? '0.000';
      const prior = sumQuantity([qtyFor(approved, item.id), earlierInIndent]);
      seen.set(item.id, sumQuantity([earlierInIndent, quantity]));
      const open = qtyFor(pending, item.id);
      const after = sumQuantity([prior, quantity]);
      const boqQty = boqLine.quantity;
      const overrun = compareQuantity(after, boqQty) > 0 ? subtractQuantity(after, boqQty) : '0.000';
      const excess = compareQuantity(overrun, quantity) > 0 ? quantity : overrun;
      const excessPercent = Number(boqQty) > 0 ? round2((Number(overrun) / Number(boqQty)) * 100) : Number(overrun) > 0 ? null : 0;
      if (Number(open) > 0) {
        warnings.push(`${label} (item ${item.itemNo}): ${Number(open)} ${boqLine.uom} is already requested on another pending indent.`);
      }
      return {
        sortOrder: index + 1,
        boqItemId: item.id,
        materialId: item.materialId,
        description: boqLine.description,
        uom: boqLine.uom,
        quantity,
        rate: boqLine.rate,
        amount: lineAmount(quantity, boqLine.rate),
        remarks: input.remarks,
        classification: Number(excess) > 0 ? 'EXCESS_QUANTITY' : 'WITHIN_BOQ',
        boqQuantity: boqQty,
        priorQuantity: prior,
        openQuantity: open,
        excessQuantity: excess,
        excessPercent: excessPercent === null ? null : excessPercent.toFixed(2),
      };
    }
    const material = input.materialId ? materials.get(input.materialId) : undefined;
    if (!material) {
      throw new AppError(422, 'MATERIAL_INVALID', `${label}: choose a material from the catalogue.`);
    }
    if (material.status !== 'ACTIVE') {
      throw new AppError(409, 'MATERIAL_INACTIVE', `${label}: ${material.code} is inactive.`);
    }
    const rate = normalizeMoney(input.rate ?? '0');
    return {
      sortOrder: index + 1,
      boqItemId: null,
      materialId: material.id,
      description: material.description,
      uom: material.uom,
      quantity,
      rate,
      amount: lineAmount(quantity, rate),
      remarks: input.remarks,
      classification: 'NON_BOQ',
      boqQuantity: null,
      priorQuantity: '0.000',
      openQuantity: '0.000',
      excessQuantity: quantity,
      excessPercent: null,
    };
  });

  const estimatedValue = sumMoney(lines.map((line) => line.amount));
  const boqTotal = Number(boq.version.totalValue);
  const afterValue = Number(sumMoney([...approved.map((line) => line.amount), estimatedValue]));
  const projectOverrunPct = boqTotal > 0 ? Math.max(0, round2(((afterValue - boqTotal) / boqTotal) * 100)) : afterValue > 0 ? Infinity : 0;
  const consumptionPct = boqTotal > 0 ? round2((afterValue / boqTotal) * 100) : null;
  const hasNonBoq = lines.some((line) => line.classification === 'NON_BOQ');
  const linePercents = lines.filter((line) => line.classification === 'EXCESS_QUANTITY').map((line) => (line.excessPercent === null ? Infinity : Number(line.excessPercent)));
  const maxLine = linePercents.length > 0 ? Math.max(...linePercents) : null;

  const lineAbove = maxLine !== null && maxLine > rules.threshold;
  const above = hasNonBoq || (rules.basis === 'LINE' ? lineAbove : projectOverrunPct > rules.threshold);
  const major = projectOverrunPct > rules.major;
  const varianceFlag: VarianceFlag = major ? 'MAJOR' : above ? 'ABOVE_THRESHOLD' : 'NONE';
  if (hasNonBoq) {
    warnings.push('Contains items that are not in the approved BOQ.');
  }

  const why = [
    hasNonBoq ? 'non-BOQ item' : null,
    rules.basis === 'LINE' && lineAbove ? `line variance above ${rules.threshold}%` : null,
    rules.basis === 'PROJECT' && projectOverrunPct > rules.threshold ? `project BOQ value exceeded by more than ${rules.threshold}%` : null,
  ]
    .filter(Boolean)
    .join(', ');
  const route: RouteStage[] = [{ stage: 'PROJECT_MANAGER', reason: 'Project Manager review' }];
  if (major) {
    route.push({ stage: 'PROJECT_HEAD', reason: `Major exception: material increase over ${rules.major}% — Project Head approval required; MD and Director notified` });
  } else if (rules.headApproval === 'ALWAYS' || varianceFlag !== 'NONE') {
    route.push({ stage: 'PROJECT_HEAD', reason: rules.headApproval === 'ALWAYS' ? 'Project Head approval' : `Exception (${why}) — Project Head approval` });
  }
  if (varianceFlag !== 'NONE') {
    const because = why || `material increase over ${rules.major}%`;
    if (rules.managementOrder === 'EITHER') {
      route.push({ stage: 'DIRECTOR', reason: `Director or MD approval (${because})` });
    } else {
      route.push({ stage: 'DIRECTOR', reason: `Director approval (${because})` });
      route.push({ stage: 'MD', reason: `MD approval (${because})` });
    }
  }

  return {
    lines,
    estimatedValue,
    varianceFlag,
    hasNonBoq,
    projectOverrunPct: Number.isFinite(projectOverrunPct) ? projectOverrunPct : 100000,
    consumptionPct,
    maxLineVariancePct: maxLine === null ? null : Number.isFinite(maxLine) ? maxLine : 100000,
    warnings,
    route,
  };
}

// ---------- presentation ----------

function canDecideStep(step: ApprovalStepRecord | undefined, indent: IndentRecord, roles: readonly ProjectRole[], actor: IndentActor): boolean {
  if (!step || indent.raisedById === actor.userId) {
    return false;
  }
  const rules = parseRules(indent.rulesSnapshot);
  switch (step.stage) {
    case 'PROJECT_MANAGER':
      return roles.includes('PROJECT_MANAGER');
    case 'PROJECT_HEAD':
      return roles.includes('PROJECT_HEAD');
    case 'DIRECTOR':
      return rules.managementOrder === 'EITHER' ? actor.director || actor.md : actor.director;
    case 'MD':
      return actor.md;
    case 'PURCHASE_APPROVER':
      return false;
  }
}

async function present(store: DataStore, tenantId: string, actor: IndentActor, indent: IndentRecord) {
  const { project, roles } = await projectContext(store, tenantId, actor, indent.projectId);
  const [lines, steps, rulesNow] = await Promise.all([
    store.indents.listLines(tenantId, [indent.id]),
    store.approvals.listForEntity(tenantId, ENTITY, indent.id),
    loadIndentRules(store, tenantId),
  ]);
  const boq = await currentBoq(store, tenantId, indent.projectId);
  const items = boq?.items ?? new Map();
  const materials = new Map((await store.materials.findManyByIds(tenantId, lines.map((line) => line.materialId))).map((item) => [item.id, item]));
  const people = await loadPeople(store, [indent.raisedById, ...steps.map((step) => step.decidedById)]);
  // Drafts are re-checked live; submitted indents keep the figures they were approved on.
  let live: Evaluation | null = null;
  let liveError: string | null = null;
  if (indent.status === 'DRAFT') {
    try {
      live = await evaluateIndent(
        store,
        tenantId,
        indent.projectId,
        lines.map((line) => ({ boqItemId: line.boqItemId, materialId: line.boqItemId ? null : line.materialId, quantity: line.quantity, rate: line.rate, remarks: line.remarks })),
        indent.id,
        rulesNow,
      );
    } catch (error) {
      liveError = error instanceof AppError ? error.message : 'Unable to check this indent against the BOQ.';
    }
  }
  const shown: Array<IndentLineDraft | IndentLineRecord> = live ? live.lines : lines;
  const current = pendingStep(steps, indent.round);
  const leader = actor.manage || roles.length > 0;
  return {
    indent: {
      id: indent.id,
      code: indent.code,
      status: indent.status,
      requiredBy: indent.requiredBy,
      deliveryLocation: indent.deliveryLocation,
      purpose: indent.purpose,
      estimatedValue: live?.estimatedValue ?? indent.estimatedValue,
      varianceFlag: live?.varianceFlag ?? indent.varianceFlag,
      hasNonBoq: live?.hasNonBoq ?? indent.hasNonBoq,
      projectVariancePct: live ? live.projectOverrunPct.toFixed(2) : indent.projectVariancePct,
      maxLineVariancePct: live ? (live.maxLineVariancePct === null ? null : live.maxLineVariancePct.toFixed(2)) : indent.maxLineVariancePct,
      round: indent.round,
      submittedAt: indent.submittedAt?.toISOString() ?? null,
      decidedAt: indent.decidedAt?.toISOString() ?? null,
      closingRemarks: indent.closingRemarks,
      procurementStatus: indent.procurementStatus,
      procurementRemarks: indent.procurementRemarks,
      procurementAt: indent.procurementAt?.toISOString() ?? null,
      raisedBy: personOf(people, indent.raisedById),
      createdAt: indent.createdAt.toISOString(),
      updatedAt: indent.updatedAt.toISOString(),
    },
    project: { id: project.id, code: project.code, name: project.name, status: project.status },
    rules: indent.status === 'DRAFT' ? rulesNow : parseRules(indent.rulesSnapshot),
    lines: shown.map((line) => {
      const material = materials.get(line.materialId);
      return {
        boqItemId: line.boqItemId,
        itemNo: line.boqItemId ? (items.get(line.boqItemId)?.itemNo ?? null) : null,
        material: material ? { id: material.id, code: material.code } : null,
        description: line.description,
        uom: line.uom,
        quantity: line.quantity,
        rate: line.rate,
        amount: line.amount,
        remarks: line.remarks,
        classification: line.classification,
        boqQuantity: line.boqQuantity,
        priorQuantity: line.priorQuantity,
        openQuantity: line.openQuantity,
        balanceAfter: line.boqQuantity === null ? null : subtractQuantity(line.boqQuantity, sumQuantity([line.priorQuantity, line.quantity])),
        excessQuantity: line.excessQuantity,
        excessPercent: line.excessPercent,
      };
    }),
    check: live
      ? {
          warnings: live.warnings,
          consumptionPct: live.consumptionPct,
          route: live.route.map((step) => ({ stage: step.stage, label: STAGE_LABELS[step.stage], reason: step.reason })),
          error: null,
        }
      : { warnings: [], consumptionPct: null, route: [], error: liveError },
    approvals: steps.map((step) => ({
      id: step.id,
      round: step.round,
      sequence: step.sequence,
      stage: step.stage,
      label: STAGE_LABELS[step.stage],
      status: step.status,
      reason: step.reason,
      decidedBy: maybePerson(people, step.decidedById),
      decidedAt: step.decidedAt?.toISOString() ?? null,
      remarks: step.remarks,
    })),
    currentStage: current ? { stage: current.stage, label: STAGE_LABELS[current.stage], reason: current.reason } : null,
    can: {
      edit: indent.status === 'DRAFT' && leader && project.status === 'ACTIVE',
      submit: indent.status === 'DRAFT' && leader && project.status === 'ACTIVE' && live !== null,
      decide: indent.status === 'PENDING_APPROVAL' && canDecideStep(current, indent, roles, actor),
      cancel: (indent.status === 'DRAFT' || indent.status === 'PENDING_APPROVAL') && (indent.raisedById === actor.userId || actor.manage),
    },
    raisedByYouAndPending: indent.status === 'PENDING_APPROVAL' && indent.raisedById === actor.userId,
  };
}

async function requireIndent(store: DataStore, tenantId: string, id: string) {
  const indent = await store.indents.findById(tenantId, id);
  if (!indent) {
    throw new AppError(404, 'INDENT_NOT_FOUND', 'Indent was not found.');
  }
  return indent;
}

async function assertCanRaise(store: DataStore, tenantId: string, actor: IndentActor, projectId: string) {
  const ctx = await projectContext(store, tenantId, actor, projectId);
  ensure(actor.manage || ctx.roles.length > 0, 'Only the project team can raise indents on this project.');
  if (ctx.project.status !== 'ACTIVE') {
    throw new AppError(409, 'PROJECT_NOT_ACTIVE', 'Indents can be raised only on an active project.');
  }
  return ctx;
}

function audit(transaction: DataStore, tenantId: string, actorUserId: string, indent: IndentRecord, action: string, meta: RequestMeta, extra: Record<string, string> = {}) {
  return transaction.audit.write({
    tenantId,
    actorUserId,
    action,
    entityType: 'indent',
    entityId: indent.id,
    metadata: { code: indent.code, ...extra },
    meta,
  });
}

// ---------- commands ----------

export async function createIndent(store: DataStore, tenantId: string, actor: IndentActor, input: IndentInput, meta: RequestMeta) {
  const { project } = await assertCanRaise(store, tenantId, actor, input.projectId);
  const rules = await loadIndentRules(store, tenantId);
  const evaluation = await evaluateIndent(store, tenantId, project.id, input.lines, null, rules);
  const year = Number(localToday().slice(0, 4));
  const indent = await store.transaction(async (transaction) => {
    const sequence = await transaction.sequences.next(tenantId, 'INDENT', year);
    const created = await transaction.indents.insert({
      tenantId,
      projectId: project.id,
      code: await documentCode(transaction, tenantId, 'IND', year, sequence),
      requiredBy: input.requiredBy,
      deliveryLocation: input.deliveryLocation,
      purpose: input.purpose,
      status: 'DRAFT',
      estimatedValue: evaluation.estimatedValue,
      varianceFlag: evaluation.varianceFlag,
      hasNonBoq: evaluation.hasNonBoq,
      projectVariancePct: evaluation.projectOverrunPct.toFixed(2),
      maxLineVariancePct: evaluation.maxLineVariancePct === null ? null : evaluation.maxLineVariancePct.toFixed(2),
      rulesSnapshot: null,
      round: 0,
      submittedAt: null,
      decidedAt: null,
      closingRemarks: null,
      procurementStatus: 'NONE',
      procurementRemarks: null,
      procurementById: null,
      procurementAt: null,
      raisedById: actor.userId,
    });
    await transaction.indents.replaceLines(tenantId, created.id, evaluation.lines);
    await audit(transaction, tenantId, actor.userId, created, 'indent.created', meta, { projectCode: project.code });
    return created;
  });
  return present(store, tenantId, actor, indent);
}

export async function updateIndent(store: DataStore, tenantId: string, actor: IndentActor, id: string, input: IndentUpdateInput, meta: RequestMeta) {
  const current = await requireIndent(store, tenantId, id);
  await assertCanRaise(store, tenantId, actor, current.projectId);
  if (current.status !== 'DRAFT') {
    throw new AppError(409, 'INDENT_LOCKED', 'Only a draft indent can be edited.');
  }
  const rules = await loadIndentRules(store, tenantId);
  const evaluation = await evaluateIndent(store, tenantId, current.projectId, input.lines, id, rules);
  await store.transaction(async (transaction) => {
    const updated = await transaction.indents.update(tenantId, id, {
      requiredBy: input.requiredBy,
      deliveryLocation: input.deliveryLocation,
      purpose: input.purpose,
      estimatedValue: evaluation.estimatedValue,
      varianceFlag: evaluation.varianceFlag,
      hasNonBoq: evaluation.hasNonBoq,
    });
    await transaction.indents.replaceLines(tenantId, id, evaluation.lines);
    await audit(transaction, tenantId, actor.userId, updated ?? current, 'indent.updated', meta);
  });
  return present(store, tenantId, actor, await requireIndent(store, tenantId, id));
}

export async function submitIndent(store: DataStore, tenantId: string, actor: IndentActor, id: string, meta: RequestMeta) {
  const indent = await requireIndent(store, tenantId, id);
  await assertCanRaise(store, tenantId, actor, indent.projectId);
  if (indent.status !== 'DRAFT') {
    throw new AppError(409, 'INDENT_NOT_DRAFT', 'Only a draft indent can be submitted.');
  }
  const lines = await store.indents.listLines(tenantId, [id]);
  const rules = await loadIndentRules(store, tenantId);
  const evaluation = await evaluateIndent(
    store,
    tenantId,
    indent.projectId,
    lines.map((line) => ({ boqItemId: line.boqItemId, materialId: line.boqItemId ? null : line.materialId, quantity: line.quantity, rate: line.rate, remarks: line.remarks })),
    id,
    rules,
  );
  const round = indent.round + 1;
  await store.transaction(async (transaction) => {
    await transaction.indents.replaceLines(tenantId, id, evaluation.lines);
    const updated = await transaction.indents.update(tenantId, id, {
      status: 'PENDING_APPROVAL',
      round,
      submittedAt: new Date(),
      estimatedValue: evaluation.estimatedValue,
      varianceFlag: evaluation.varianceFlag,
      hasNonBoq: evaluation.hasNonBoq,
      projectVariancePct: evaluation.projectOverrunPct.toFixed(2),
      maxLineVariancePct: evaluation.maxLineVariancePct === null ? null : evaluation.maxLineVariancePct.toFixed(2),
      rulesSnapshot: describeRules(rules),
      closingRemarks: null,
    });
    await startRoute(transaction, { tenantId, entityType: ENTITY, entityId: id, round, stages: evaluation.route });
    await audit(transaction, tenantId, actor.userId, updated ?? indent, 'indent.submitted', meta, {
      round: String(round),
      value: evaluation.estimatedValue,
      flag: evaluation.varianceFlag,
      route: evaluation.route.map((step) => step.stage).join(' > '),
    });
    if (evaluation.varianceFlag === 'MAJOR') {
      // The notification module tells the Director, MD and Project Head from this entry.
      await audit(transaction, tenantId, actor.userId, updated ?? indent, 'indent.major_exception', meta, {
        notify: 'DIRECTOR,MD',
        projectOverrunPct: evaluation.projectOverrunPct.toFixed(2),
      });
    }
  });
  return present(store, tenantId, actor, await requireIndent(store, tenantId, id));
}

export async function decideIndent(
  store: DataStore,
  tenantId: string,
  actor: IndentActor,
  id: string,
  input: IndentDecisionInput,
  meta: RequestMeta,
) {
  const indent = await requireIndent(store, tenantId, id);
  if (indent.status !== 'PENDING_APPROVAL') {
    throw new AppError(409, 'INDENT_NOT_PENDING', 'This indent is not waiting for approval.');
  }
  const { roles } = await projectContext(store, tenantId, actor, indent.projectId);
  const steps = await store.approvals.listForEntity(tenantId, ENTITY, id);
  const step = pendingStep(steps, indent.round);
  if (!step) {
    throw new AppError(409, 'NO_PENDING_STEP', 'There is no open approval step.');
  }
  if (indent.raisedById === actor.userId) {
    throw new AppError(403, 'SAME_PERSON', 'The person who raised an indent cannot approve it.');
  }
  ensure(canDecideStep(step, indent, roles, actor), `This indent is waiting for the ${STAGE_LABELS[step.stage]}.`);
  await store.transaction(async (transaction) => {
    const outcome = await decideStep(transaction, { tenantId, steps, step, decision: input.decision, actorUserId: actor.userId, remarks: input.remarks });
    const finished = outcome !== 'NEXT';
    const updated = await transaction.indents.update(tenantId, id, {
      ...(outcome === 'APPROVED' ? { status: 'APPROVED' as const, procurementStatus: 'PENDING' as const } : {}),
      ...(outcome === 'SENT_BACK' ? { status: 'DRAFT' as const } : {}),
      ...(outcome === 'REJECTED' ? { status: 'REJECTED' as const } : {}),
      ...(finished ? { decidedAt: new Date(), closingRemarks: input.remarks } : {}),
    });
    await audit(
      transaction,
      tenantId,
      actor.userId,
      updated ?? indent,
      input.decision === 'APPROVE' ? (outcome === 'APPROVED' ? 'indent.approved' : 'indent.stage_approved') : input.decision === 'SEND_BACK' ? 'indent.sent_back' : 'indent.rejected',
      meta,
      { stage: step.stage, remarks: input.remarks ?? '' },
    );
  });
  return present(store, tenantId, actor, await requireIndent(store, tenantId, id));
}

export async function cancelIndent(store: DataStore, tenantId: string, actor: IndentActor, id: string, reason: string, meta: RequestMeta) {
  const indent = await requireIndent(store, tenantId, id);
  await projectContext(store, tenantId, actor, indent.projectId);
  ensure(indent.raisedById === actor.userId || actor.manage, 'Only the person who raised the indent or a project administrator can cancel it.');
  if (indent.status !== 'DRAFT' && indent.status !== 'PENDING_APPROVAL') {
    throw new AppError(409, 'INDENT_CLOSED', 'This indent is already closed.');
  }
  const steps = await store.approvals.listForEntity(tenantId, ENTITY, id);
  await store.transaction(async (transaction) => {
    await cancelRoute(transaction, tenantId, steps, indent.round);
    const updated = await transaction.indents.update(tenantId, id, { status: 'CANCELLED', decidedAt: new Date(), closingRemarks: reason });
    await audit(transaction, tenantId, actor.userId, updated ?? indent, 'indent.cancelled', meta, { reason });
  });
  return present(store, tenantId, actor, await requireIndent(store, tenantId, id));
}

// ---------- reads ----------

export async function getIndent(store: DataStore, tenantId: string, actor: IndentActor, id: string) {
  return present(store, tenantId, actor, await requireIndent(store, tenantId, id));
}

export async function listIndents(store: DataStore, tenantId: string, actor: IndentActor, query: IndentListInput) {
  const projectIds = await visibleProjectIds(store, tenantId, actor);
  const result = await store.indents.list(tenantId, { ...query, projectIds });
  const projects = new Map(
    (await store.projects.findManyByIds(tenantId, [...new Set(result.items.map((item) => item.projectId))])).map((item) => [item.id, item]),
  );
  const people = await loadPeople(store, result.items.map((item) => item.raisedById));
  const stepsByIndent = new Map<string, ApprovalStepRecord | undefined>();
  for (const item of result.items.filter((row) => row.status === 'PENDING_APPROVAL')) {
    stepsByIndent.set(item.id, pendingStep(await store.approvals.listForEntity(tenantId, ENTITY, item.id), item.round));
  }
  return {
    indents: result.items.map((item) => {
      const project = projects.get(item.projectId);
      const step = stepsByIndent.get(item.id);
      return {
        id: item.id,
        code: item.code,
        status: item.status,
        project: project ? { id: project.id, code: project.code, name: project.name } : null,
        requiredBy: item.requiredBy,
        purpose: item.purpose,
        estimatedValue: item.estimatedValue,
        varianceFlag: item.varianceFlag,
        hasNonBoq: item.hasNonBoq,
        waitingFor: step ? STAGE_LABELS[step.stage] : null,
        procurementStatus: item.procurementStatus,
        raisedBy: personOf(people, item.raisedById),
        createdAt: item.createdAt.toISOString(),
      };
    }),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

export async function summarizeIndents(store: DataStore, tenantId: string, actor: IndentActor) {
  const projectIds = await visibleProjectIds(store, tenantId, actor);
  const [counts, queue] = await Promise.all([store.indents.statusCounts(tenantId, projectIds), indentApprovalQueue(store, tenantId, actor)]);
  return { byStatus: counts, awaitingMyApproval: queue.indents.length, rules: await loadIndentRules(store, tenantId) };
}

/** Indents waiting at a stage this user may decide. */
export async function indentApprovalQueue(store: DataStore, tenantId: string, actor: IndentActor) {
  const pending = await store.approvals.listPending(tenantId, ENTITY);
  if (pending.length === 0) {
    return { indents: [] };
  }
  const indents = new Map((await store.indents.findManyByIds(tenantId, pending.map((step) => step.entityId))).map((item) => [item.id, item]));
  const today = localToday();
  const teams = new Map<string, Awaited<ReturnType<DataStore['projectTeam']['listForProject']>>>();
  const rows = [];
  for (const step of pending) {
    const indent = indents.get(step.entityId);
    if (!indent || indent.status !== 'PENDING_APPROVAL' || step.round !== indent.round) {
      continue;
    }
    if (!teams.has(indent.projectId)) {
      teams.set(indent.projectId, await store.projectTeam.listForProject(tenantId, indent.projectId));
    }
    const roles = activeRoles(teams.get(indent.projectId) ?? [], actor.userId, today);
    if (canDecideStep(step, indent, roles, actor)) {
      rows.push({ indent, step });
    }
  }
  const projects = new Map((await store.projects.findManyByIds(tenantId, [...new Set(rows.map((row) => row.indent.projectId))])).map((item) => [item.id, item]));
  return {
    indents: rows.map(({ indent, step }) => ({
      id: indent.id,
      code: indent.code,
      project: projects.get(indent.projectId) ? { id: indent.projectId, code: projects.get(indent.projectId)!.code } : null,
      estimatedValue: indent.estimatedValue,
      varianceFlag: indent.varianceFlag,
      stage: step.stage,
      stageLabel: STAGE_LABELS[step.stage],
      reason: step.reason,
      waitingSince: indent.submittedAt?.toISOString() ?? indent.updatedAt.toISOString(),
    })),
  };
}

/** Current approved BOQ items with what is already approved and still pending, for picking indent lines. */
export async function indentOptions(store: DataStore, tenantId: string, actor: IndentActor, projectId: string) {
  const { project, roles } = await projectContext(store, tenantId, actor, projectId);
  const boq = await currentBoq(store, tenantId, projectId);
  const rules = await loadIndentRules(store, tenantId);
  if (!boq) {
    return { project: { id: project.id, code: project.code, name: project.name, status: project.status }, boq: null, items: [], rules, canRaise: false };
  }
  const committed = await store.indents.committedLines(tenantId, projectId, ['APPROVED', 'PENDING_APPROVAL'], null);
  const materials = new Map((await store.materials.findManyByIds(tenantId, [...boq.items.values()].map((item) => item.materialId))).map((item) => [item.id, item]));
  const items = [...boq.lines.values()]
    .map((line) => {
      const item = boq.items.get(line.itemId);
      const approvedQty = sumQuantity(committed.filter((row) => row.boqItemId === line.itemId && row.indentStatus === 'APPROVED').map((row) => row.quantity));
      const pendingQty = sumQuantity(committed.filter((row) => row.boqItemId === line.itemId && row.indentStatus === 'PENDING_APPROVAL').map((row) => row.quantity));
      const material = item ? materials.get(item.materialId) : undefined;
      return {
        boqItemId: line.itemId,
        itemNo: item?.itemNo ?? 0,
        package: item?.package ?? 'INTERIOR',
        material: material ? { id: material.id, code: material.code } : null,
        description: line.description,
        uom: line.uom,
        rate: line.rate,
        boqQuantity: line.quantity,
        approvedQuantity: approvedQty,
        pendingQuantity: pendingQty,
        balance: subtractQuantity(line.quantity, approvedQty),
      };
    })
    .sort((a, b) => a.itemNo - b.itemNo);
  return {
    project: { id: project.id, code: project.code, name: project.name, status: project.status },
    boq: { id: boq.version.id, label: boq.version.versionNumber === 0 ? 'Baseline' : `Rev ${boq.version.versionNumber}`, totalValue: boq.version.totalValue },
    items,
    rules,
    canRaise: project.status === 'ACTIVE' && (actor.manage || roles.length > 0),
  };
}
