import { AppError } from '../../../shared/errors/app-error.js';
import { WORK_PACKAGES } from '../../../shared/types/bd.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { BoqLineDraft, BoqLineRecord, BoqVersionRecord } from '../../../shared/types/masters.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { lineAmount, normalizeMoney, normalizeQuantity, subtractMoney, sumMoney } from '../../../shared/utils/decimal.js';
import { loadPeople, maybePerson, personOf } from '../../../shared/utils/people.js';
import { ensure, loadVisibleProject, type ProjectActor } from '../../projects/services/project-access.js';
import type {
  BoqDecisionInput,
  BoqLineUpdateInput,
  BoqNewLineInput,
  BoqVersionCreateInput,
  BoqVersionUpdateInput,
} from '../validators/boq.schema.js';

const OPEN = new Set(['DRAFT', 'PENDING_APPROVAL']);
const LOCKED_PROJECT = new Set(['COMPLETED', 'CLOSED']);

export function versionLabel(version: Pick<BoqVersionRecord, 'versionNumber'>): string {
  return version.versionNumber === 0 ? 'Baseline' : `Rev ${version.versionNumber}`;
}

/** Percentage change, one decimal, null when there is no base to compare with. */
function percentChange(base: string, next: string): number | null {
  const from = Number(base);
  if (from === 0) {
    return null;
  }
  return Math.round(((Number(next) - from) / from) * 1000) / 10;
}

async function context(store: DataStore, tenantId: string, actor: ProjectActor, projectId: string) {
  const access = await loadVisibleProject(store, tenantId, actor, projectId);
  const versions = await store.boq.listVersions(tenantId, projectId);
  const roles = access.roles;
  const leader = actor.manage || roles.includes('PROJECT_MANAGER') || roles.includes('PROJECT_HEAD');
  const prepare = leader && !LOCKED_PROJECT.has(access.project.status);
  return {
    ...access,
    versions,
    prepare,
    isHead: roles.includes('PROJECT_HEAD'),
    open: versions.find((version) => OPEN.has(version.status)),
    current: [...versions].reverse().find((version) => version.status === 'APPROVED'),
    baseline: versions.find((version) => version.versionNumber === 0 && version.status !== 'DRAFT' && version.status !== 'PENDING_APPROVAL'),
  };
}

async function requireVersion(store: DataStore, tenantId: string, projectId: string, versionId: string) {
  const version = await store.boq.findVersion(tenantId, versionId);
  if (!version || version.projectId !== projectId) {
    throw new AppError(404, 'BOQ_VERSION_NOT_FOUND', 'BOQ version was not found.');
  }
  return version;
}

function assertDraft(version: BoqVersionRecord) {
  if (version.status !== 'DRAFT') {
    throw new AppError(409, 'BOQ_VERSION_LOCKED', `${versionLabel(version)} is ${version.status.toLowerCase().replace('_', ' ')} and cannot be edited.`);
  }
}

async function recomputeTotal(transaction: DataStore, tenantId: string, versionId: string) {
  const lines = await transaction.boq.listLines(tenantId, [versionId]);
  const total = sumMoney(lines.map((line) => line.amount));
  await transaction.boq.updateVersion(tenantId, versionId, { totalValue: total });
  return total;
}

async function audit(
  transaction: DataStore,
  input: { tenantId: string; actorUserId: string; projectId: string; action: string; metadata: Record<string, string>; meta: RequestMeta },
) {
  await transaction.audit.write({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: input.action,
    entityType: 'project',
    entityId: input.projectId,
    metadata: input.metadata,
    meta: input.meta,
  });
}

/** Creates a stable BOQ item for a new line and returns the line content. */
async function newLine(
  transaction: DataStore,
  tenantId: string,
  projectId: string,
  input: BoqNewLineInput,
  allowZero: boolean,
): Promise<BoqLineDraft> {
  const material = await transaction.materials.findById(tenantId, input.materialId);
  if (!material) {
    throw new AppError(422, 'MATERIAL_INVALID', 'Choose a material from the catalogue.');
  }
  if (material.status !== 'ACTIVE') {
    throw new AppError(409, 'MATERIAL_INACTIVE', `${material.code} is inactive and cannot be added.`);
  }
  const quantity = normalizeQuantity(input.quantity);
  if (!allowZero && Number(quantity) <= 0) {
    throw new AppError(422, 'QUANTITY_REQUIRED', 'The baseline quantity must be above 0.');
  }
  const rate = normalizeMoney(input.rate);
  const item = await transaction.boq.insertItem({ tenantId, projectId, package: input.package, materialId: material.id });
  return {
    itemId: item.id,
    description: input.description ?? material.description,
    specification: input.specification ?? material.specification,
    uom: material.uom,
    quantity,
    rate,
    amount: lineAmount(quantity, rate),
    remarks: input.remarks,
  };
}

// ---------- read ----------

export async function getBoq(store: DataStore, tenantId: string, actor: ProjectActor, projectId: string) {
  const ctx = await context(store, tenantId, actor, projectId);
  const people = await loadPeople(store, ctx.versions.flatMap((item) => [item.requestedById, item.submittedById, item.approvedById]));
  const baselineValue = ctx.baseline?.totalValue ?? null;
  return {
    project: { id: ctx.project.id, code: ctx.project.code, name: ctx.project.name, status: ctx.project.status, contractValue: ctx.project.contractValue },
    versions: ctx.versions.map((item) => ({
      id: item.id,
      versionNumber: item.versionNumber,
      label: versionLabel(item),
      status: item.status,
      reason: item.reason,
      effectiveDate: item.effectiveDate,
      totalValue: item.totalValue,
      changeFromBaseline: baselineValue && item.versionNumber > 0 ? { value: subtractMoney(item.totalValue, baselineValue), percent: percentChange(baselineValue, item.totalValue) } : null,
      reviewRemarks: item.reviewRemarks,
      requestedBy: personOf(people, item.requestedById),
      submittedBy: maybePerson(people, item.submittedById),
      submittedAt: item.submittedAt?.toISOString() ?? null,
      approvedBy: maybePerson(people, item.approvedById),
      approvedAt: item.approvedAt?.toISOString() ?? null,
      createdAt: item.createdAt.toISOString(),
    })),
    currentVersionId: ctx.current?.id ?? null,
    openVersionId: ctx.open?.id ?? null,
    can: {
      createBaseline: ctx.prepare && ctx.versions.length === 0,
      createRevision: ctx.prepare && !ctx.open && Boolean(ctx.current),
    },
  };
}

export async function getBoqVersion(store: DataStore, tenantId: string, actor: ProjectActor, projectId: string, versionId: string) {
  const ctx = await context(store, tenantId, actor, projectId);
  const version = await requireVersion(store, tenantId, projectId, versionId);
  const previous = [...ctx.versions]
    .reverse()
    .find((item) => item.versionNumber < version.versionNumber && (item.status === 'APPROVED' || item.status === 'SUPERSEDED'));
  const baseline = ctx.baseline && ctx.baseline.id !== version.id ? ctx.baseline : undefined;
  const ids = [version.id, previous?.id, baseline?.id].filter((value): value is string => Boolean(value));
  const [lines, items] = await Promise.all([store.boq.listLines(tenantId, ids), store.boq.listItems(tenantId, projectId)]);
  const materials = new Map((await store.materials.findManyByIds(tenantId, items.map((item) => item.materialId))).map((item) => [item.id, item]));
  const byVersion = (id: string | undefined) => new Map(lines.filter((line) => line.versionId === id).map((line) => [line.itemId, line]));
  const own = byVersion(version.id);
  const before = byVersion(previous?.id);
  const base = byVersion(baseline?.id);
  const itemById = new Map(items.map((item) => [item.id, item]));
  // Items that existed in an earlier approved version cannot be removed, only set to 0.
  const lockedItems = new Set([...before.keys(), ...base.keys()]);

  const rows = [...own.values()]
    .map((line) => {
      const item = itemById.get(line.itemId);
      const material = item ? materials.get(item.materialId) : undefined;
      const prior = before.get(line.itemId);
      const first = base.get(line.itemId);
      return {
        itemId: line.itemId,
        itemNo: item?.itemNo ?? 0,
        package: item?.package ?? 'INTERIOR',
        material: material ? { id: material.id, code: material.code, description: material.description, status: material.status } : null,
        description: line.description,
        specification: line.specification,
        uom: line.uom,
        quantity: line.quantity,
        rate: line.rate,
        amount: line.amount,
        remarks: line.remarks,
        previous: prior ? { quantity: prior.quantity, rate: prior.rate, amount: prior.amount } : null,
        baseline: first ? { quantity: first.quantity, amount: first.amount } : null,
        isNew: Boolean(previous) && !prior,
        changed: prior ? prior.quantity !== line.quantity || prior.rate !== line.rate : false,
        removable: version.status === 'DRAFT' && !lockedItems.has(line.itemId),
      };
    })
    .sort((a, b) => a.itemNo - b.itemNo);

  const packageTotals = WORK_PACKAGES.map((pkg) => ({
    package: pkg,
    amount: sumMoney(rows.filter((row) => row.package === pkg).map((row) => row.amount)),
    lineCount: rows.filter((row) => row.package === pkg).length,
  })).filter((row) => row.lineCount > 0);

  const people = await loadPeople(store, [version.requestedById, version.submittedById, version.approvedById]);
  const draftEditable = version.status === 'DRAFT' && ctx.prepare;
  return {
    version: {
      id: version.id,
      versionNumber: version.versionNumber,
      label: versionLabel(version),
      status: version.status,
      reason: version.reason,
      effectiveDate: version.effectiveDate,
      totalValue: version.totalValue,
      reviewRemarks: version.reviewRemarks,
      requestedBy: personOf(people, version.requestedById),
      submittedBy: maybePerson(people, version.submittedById),
      submittedAt: version.submittedAt?.toISOString() ?? null,
      approvedBy: maybePerson(people, version.approvedById),
      approvedAt: version.approvedAt?.toISOString() ?? null,
    },
    comparedWith: {
      previous: previous ? { id: previous.id, label: versionLabel(previous), totalValue: previous.totalValue } : null,
      baseline: baseline ? { id: baseline.id, label: versionLabel(baseline), totalValue: baseline.totalValue } : null,
    },
    variance: {
      fromPrevious: previous ? { value: subtractMoney(version.totalValue, previous.totalValue), percent: percentChange(previous.totalValue, version.totalValue) } : null,
      fromBaseline: baseline ? { value: subtractMoney(version.totalValue, baseline.totalValue), percent: percentChange(baseline.totalValue, version.totalValue) } : null,
    },
    packageTotals,
    lines: rows,
    can: {
      edit: draftEditable,
      submit: draftEditable,
      decide: version.status === 'PENDING_APPROVAL' && ctx.isHead && version.submittedById !== actor.userId,
    },
    waitingForOtherApprover: version.status === 'PENDING_APPROVAL' && ctx.isHead && version.submittedById === actor.userId,
  };
}

/** Final quotation lines, offered as a starting point for the baseline. Materials must still be chosen. */
export async function sourceLines(store: DataStore, tenantId: string, actor: ProjectActor, projectId: string) {
  const { project } = await loadVisibleProject(store, tenantId, actor, projectId);
  const quotation = await store.quotations.findById(tenantId, project.finalQuotationId);
  return {
    quotation: quotation ? { id: quotation.id, label: quotation.isFinal ? 'Final' : `Q${quotation.versionNumber}` } : null,
    lines: (quotation?.lines ?? []).map((line) => ({
      package: line.package,
      description: line.description,
      uom: line.uom,
      quantity: line.quantity,
      rate: line.rate,
      amount: line.amount,
    })),
  };
}

// ---------- versions ----------

export async function createBoqVersion(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  projectId: string,
  input: BoqVersionCreateInput,
  meta: RequestMeta,
) {
  const ctx = await context(store, tenantId, actor, projectId);
  ensure(ctx.prepare, 'Only the Project Manager, Project Head or a project administrator can prepare the BOQ.');
  if (ctx.open) {
    throw new AppError(409, 'BOQ_VERSION_OPEN', `${versionLabel(ctx.open)} is still open. Finish it before starting another.`);
  }
  const isBaseline = ctx.versions.length === 0;
  if (!isBaseline && !ctx.current) {
    throw new AppError(409, 'BOQ_NOT_APPROVED', 'The baseline must be approved before a revision can be raised.');
  }
  if (!isBaseline && (!input.reason || !input.effectiveDate)) {
    throw new AppError(422, 'REVISION_DETAILS_REQUIRED', 'A revision needs a reason and an effective date.');
  }
  if (!isBaseline && input.lines.length > 0) {
    throw new AppError(422, 'REVISION_COPIES_LINES', 'A revision starts from the current approved lines. Add new lines after creating it.');
  }
  const versionNumber = isBaseline ? 0 : (ctx.versions.at(-1)?.versionNumber ?? 0) + 1;
  const created = await store.transaction(async (transaction) => {
    let lines: BoqLineDraft[] = [];
    if (isBaseline) {
      for (const line of input.lines) {
        lines.push(await newLine(transaction, tenantId, projectId, line, false));
      }
    } else if (ctx.current) {
      lines = (await transaction.boq.listLines(tenantId, [ctx.current.id])).map(({ id: _id, versionId: _versionId, ...line }: BoqLineRecord) => line);
    }
    const version = await transaction.boq.insertVersion(
      {
        tenantId,
        projectId,
        versionNumber,
        status: 'DRAFT',
        reason: isBaseline ? (input.reason ?? 'Initial approved scope') : input.reason,
        effectiveDate: isBaseline ? (input.effectiveDate ?? ctx.project.startDate) : input.effectiveDate,
        totalValue: sumMoney(lines.map((line) => line.amount)),
        reviewRemarks: null,
        requestedById: actor.userId,
        submittedAt: null,
        submittedById: null,
        approvedById: null,
        approvedAt: null,
      },
      lines,
    );
    await audit(transaction, {
      tenantId,
      actorUserId: actor.userId,
      projectId,
      action: isBaseline ? 'boq.baseline_started' : 'boq.revision_started',
      metadata: { code: ctx.project.code, label: versionLabel(version), lines: String(lines.length), reason: version.reason ?? '' },
      meta,
    });
    return version;
  });
  return getBoqVersion(store, tenantId, actor, projectId, created.id);
}

export async function updateBoqVersion(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  projectId: string,
  versionId: string,
  input: BoqVersionUpdateInput,
) {
  const ctx = await context(store, tenantId, actor, projectId);
  ensure(ctx.prepare, 'Only the Project Manager, Project Head or a project administrator can prepare the BOQ.');
  const version = await requireVersion(store, tenantId, projectId, versionId);
  assertDraft(version);
  await store.boq.updateVersion(tenantId, versionId, { reason: input.reason, effectiveDate: input.effectiveDate });
  return getBoqVersion(store, tenantId, actor, projectId, versionId);
}

export async function addBoqLine(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  projectId: string,
  versionId: string,
  input: BoqNewLineInput,
  meta: RequestMeta,
) {
  const ctx = await context(store, tenantId, actor, projectId);
  ensure(ctx.prepare, 'Only the Project Manager, Project Head or a project administrator can prepare the BOQ.');
  const version = await requireVersion(store, tenantId, projectId, versionId);
  assertDraft(version);
  await store.transaction(async (transaction) => {
    const line = await newLine(transaction, tenantId, projectId, input, version.versionNumber > 0);
    await transaction.boq.upsertLine(tenantId, versionId, line);
    await recomputeTotal(transaction, tenantId, versionId);
    await audit(transaction, {
      tenantId,
      actorUserId: actor.userId,
      projectId,
      action: 'boq.line_added',
      metadata: { code: ctx.project.code, label: versionLabel(version), description: line.description, quantity: line.quantity },
      meta,
    });
  });
  return getBoqVersion(store, tenantId, actor, projectId, versionId);
}

export async function updateBoqLine(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  projectId: string,
  versionId: string,
  itemId: string,
  input: BoqLineUpdateInput,
) {
  const ctx = await context(store, tenantId, actor, projectId);
  ensure(ctx.prepare, 'Only the Project Manager, Project Head or a project administrator can prepare the BOQ.');
  const version = await requireVersion(store, tenantId, projectId, versionId);
  assertDraft(version);
  const [current] = (await store.boq.listLines(tenantId, [versionId])).filter((line) => line.itemId === itemId);
  if (!current) {
    throw new AppError(404, 'BOQ_LINE_NOT_FOUND', 'BOQ line was not found.');
  }
  const quantity = normalizeQuantity(input.quantity);
  if (version.versionNumber === 0 && Number(quantity) <= 0) {
    throw new AppError(422, 'QUANTITY_REQUIRED', 'The baseline quantity must be above 0.');
  }
  const rate = normalizeMoney(input.rate);
  await store.transaction(async (transaction) => {
    await transaction.boq.upsertLine(tenantId, versionId, {
      itemId,
      description: input.description,
      specification: input.specification,
      uom: current.uom,
      quantity,
      rate,
      amount: lineAmount(quantity, rate),
      remarks: input.remarks,
    });
    await recomputeTotal(transaction, tenantId, versionId);
  });
  return getBoqVersion(store, tenantId, actor, projectId, versionId);
}

export async function removeBoqLine(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  projectId: string,
  versionId: string,
  itemId: string,
) {
  const detail = await getBoqVersion(store, tenantId, actor, projectId, versionId);
  ensure(detail.can.edit, 'Only the Project Manager, Project Head or a project administrator can prepare the BOQ.');
  const row = detail.lines.find((line) => line.itemId === itemId);
  if (!row) {
    throw new AppError(404, 'BOQ_LINE_NOT_FOUND', 'BOQ line was not found.');
  }
  if (!row.removable) {
    throw new AppError(409, 'BOQ_ITEM_APPROVED', 'This item is in an approved version. Set its quantity to 0 instead of removing it.');
  }
  await store.transaction(async (transaction) => {
    await transaction.boq.removeLine(tenantId, versionId, itemId);
    await transaction.boq.removeItem(tenantId, itemId);
    await recomputeTotal(transaction, tenantId, versionId);
  });
  return getBoqVersion(store, tenantId, actor, projectId, versionId);
}

export async function submitBoqVersion(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  projectId: string,
  versionId: string,
  meta: RequestMeta,
) {
  const ctx = await context(store, tenantId, actor, projectId);
  ensure(ctx.prepare, 'Only the Project Manager, Project Head or a project administrator can submit the BOQ.');
  const version = await requireVersion(store, tenantId, projectId, versionId);
  assertDraft(version);
  const lines = await store.boq.listLines(tenantId, [versionId]);
  if (lines.length === 0) {
    throw new AppError(422, 'BOQ_EMPTY', 'Add at least one line before submitting.');
  }
  if (version.versionNumber > 0 && (!version.reason || !version.effectiveDate)) {
    throw new AppError(422, 'REVISION_DETAILS_REQUIRED', 'A revision needs a reason and an effective date.');
  }
  await store.transaction(async (transaction) => {
    const total = await recomputeTotal(transaction, tenantId, versionId);
    await transaction.boq.updateVersion(tenantId, versionId, {
      status: 'PENDING_APPROVAL',
      submittedAt: new Date(),
      submittedById: actor.userId,
      reviewRemarks: null,
    });
    await audit(transaction, {
      tenantId,
      actorUserId: actor.userId,
      projectId,
      action: 'boq.submitted',
      metadata: { code: ctx.project.code, label: versionLabel(version), total },
      meta,
    });
  });
  return getBoqVersion(store, tenantId, actor, projectId, versionId);
}

export async function decideBoqVersion(
  store: DataStore,
  tenantId: string,
  actor: ProjectActor,
  projectId: string,
  versionId: string,
  input: BoqDecisionInput,
  meta: RequestMeta,
) {
  const ctx = await context(store, tenantId, actor, projectId);
  const version = await requireVersion(store, tenantId, projectId, versionId);
  if (version.status !== 'PENDING_APPROVAL') {
    throw new AppError(409, 'BOQ_NOT_PENDING', `${versionLabel(version)} is not waiting for approval.`);
  }
  ensure(ctx.isHead, 'Only the assigned Project Head can approve the BOQ.');
  if (version.submittedById === actor.userId) {
    throw new AppError(403, 'SAME_PERSON', 'The person who submitted this BOQ cannot also approve it.');
  }
  const approve = input.decision === 'APPROVE';
  await store.transaction(async (transaction) => {
    if (approve && ctx.current) {
      await transaction.boq.updateVersion(tenantId, ctx.current.id, { status: 'SUPERSEDED' });
    }
    await transaction.boq.updateVersion(tenantId, versionId, {
      status: approve ? 'APPROVED' : 'DRAFT',
      reviewRemarks: input.remarks,
      ...(approve ? { approvedById: actor.userId, approvedAt: new Date() } : { submittedAt: null, submittedById: null }),
    });
    await audit(transaction, {
      tenantId,
      actorUserId: actor.userId,
      projectId,
      action: approve ? 'boq.approved' : 'boq.sent_back',
      metadata: { code: ctx.project.code, label: versionLabel(version), total: version.totalValue, remarks: input.remarks ?? '' },
      meta,
    });
  });
  return getBoqVersion(store, tenantId, actor, projectId, versionId);
}
