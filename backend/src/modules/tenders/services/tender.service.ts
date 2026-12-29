import { AppError } from '../../../shared/errors/app-error.js';
import {
  OPEN_OPPORTUNITY_STAGES,
  OPEN_TENDER_STATUSES,
  WORK_PACKAGES,
  type QuotationContent,
  type QuotationRecord,
  type TenderRecord,
  type TenderStatus,
  type WorkPackage,
} from '../../../shared/types/bd.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import {
  lineAmount,
  normalizeMoney,
  normalizeQuantity,
  percentOf,
  subtractMoney,
  sumMoney,
} from '../../../shared/utils/decimal.js';
import { isActiveMember, loadPeople, localToday, maybePerson, personOf } from '../../../shared/utils/people.js';
import { closeLeadIfDone } from '../../opportunities/services/opportunity.service.js';
import {
  documentCode,
  leadBrief,
  leadMap,
  moveLeadStatus,
  opportunityBrief,
  presentActivity,
  requireOpportunity,
} from '../../opportunities/services/bd-shared.js';
import type {
  QuotationBody,
  TenderCreateInput,
  TenderListInput,
  TenderOutcomeInput,
  TenderUpdateInput,
} from '../validators/tender.schema.js';

// ---------- helpers ----------

function packagesOf(tender: TenderRecord): WorkPackage[] {
  return WORK_PACKAGES.filter(
    (item) => (item === 'INTERIOR' && tender.hasInterior) || (item === 'MEP' && tender.hasMep) || (item === 'HVAC' && tender.hasHvac),
  );
}

function packageFlags(packages: readonly WorkPackage[]) {
  return {
    hasInterior: packages.includes('INTERIOR'),
    hasMep: packages.includes('MEP'),
    hasHvac: packages.includes('HVAC'),
  };
}

export function quotationLabel(quotation: Pick<QuotationRecord, 'isFinal' | 'versionNumber'>): string {
  return quotation.isFinal ? 'Final' : `Q${quotation.versionNumber}`;
}

function isOpen(tender: TenderRecord): boolean {
  return OPEN_TENDER_STATUSES.includes(tender.status);
}

function assertOpen(tender: TenderRecord): void {
  if (!isOpen(tender)) {
    throw new AppError(409, 'TENDER_CLOSED', 'The outcome of this tender is recorded. It can no longer be changed.');
  }
}

async function requireTender(store: DataStore, tenantId: string, id: string): Promise<TenderRecord> {
  const tender = await store.tenders.findById(tenantId, id);
  if (!tender) {
    throw new AppError(404, 'TENDER_NOT_FOUND', 'Tender was not found.');
  }
  return tender;
}

async function requireQuotation(store: DataStore, tenantId: string, tenderId: string, id: string): Promise<QuotationRecord> {
  const quotation = await store.quotations.findById(tenantId, id);
  if (!quotation || quotation.tenderId !== tenderId) {
    throw new AppError(404, 'QUOTATION_NOT_FOUND', 'Quotation was not found.');
  }
  return quotation;
}

async function assertOwner(store: DataStore, tenantId: string, ownerUserId: string): Promise<void> {
  if (!(await isActiveMember(store, tenantId, ownerUserId))) {
    throw new AppError(422, 'TENDER_OWNER_INVALID', 'Choose an active member of this company as the owner.');
  }
}

/** Builds stored quotation content: line amounts, subtotal, tax and total are always computed here. */
function buildContent(
  input: Pick<QuotationBody, 'quotationDate' | 'changeSummary' | 'taxPercent'>,
  lines: ReadonlyArray<{ package: WorkPackage; description: string; uom: string; quantity: string; rate: string; assumptions: string | null }>,
  allowed: readonly WorkPackage[],
): QuotationContent {
  const stray = lines.find((line) => !allowed.includes(line.package));
  if (stray) {
    throw new AppError(422, 'PACKAGE_NOT_IN_TENDER', `This tender does not include the ${stray.package} package.`);
  }
  const built = lines.map((line, index) => {
    const quantity = normalizeQuantity(line.quantity);
    const rate = normalizeMoney(line.rate);
    return {
      sortOrder: index + 1,
      package: line.package,
      description: line.description,
      uom: line.uom,
      quantity,
      rate,
      amount: lineAmount(quantity, rate),
      assumptions: line.assumptions,
    };
  });
  const subtotal = sumMoney(built.map((line) => line.amount));
  const taxPercent = normalizeMoney(input.taxPercent);
  const taxAmount = percentOf(subtotal, taxPercent);
  return {
    quotationDate: input.quotationDate,
    changeSummary: input.changeSummary,
    taxPercent,
    subtotal,
    taxAmount,
    total: sumMoney([subtotal, taxAmount]),
    lines: built,
  };
}

function presentQuotation(
  quotation: QuotationRecord,
  people: Awaited<ReturnType<typeof loadPeople>>,
  previous: QuotationRecord | undefined,
) {
  const packageTotals = WORK_PACKAGES.map((item) => ({
    package: item,
    amount: sumMoney(quotation.lines.filter((line) => line.package === item).map((line) => line.amount)),
    lineCount: quotation.lines.filter((line) => line.package === item).length,
  })).filter((row) => row.lineCount > 0);
  return {
    id: quotation.id,
    tenderId: quotation.tenderId,
    versionNumber: quotation.versionNumber,
    label: quotationLabel(quotation),
    isFinal: quotation.isFinal,
    status: quotation.status,
    quotationDate: quotation.quotationDate,
    changeSummary: quotation.changeSummary,
    taxPercent: quotation.taxPercent,
    subtotal: quotation.subtotal,
    taxAmount: quotation.taxAmount,
    total: quotation.total,
    packageTotals,
    changeFromPrevious: previous
      ? { previousLabel: quotationLabel(previous), totalDelta: subtractMoney(quotation.total, previous.total) }
      : null,
    author: personOf(people, quotation.authorId),
    submittedBy: maybePerson(people, quotation.submittedById),
    submittedAt: quotation.submittedAt ? quotation.submittedAt.toISOString() : null,
    createdAt: quotation.createdAt.toISOString(),
    updatedAt: quotation.updatedAt.toISOString(),
    lines: quotation.lines,
  };
}

async function presentQuotations(store: DataStore, quotations: readonly QuotationRecord[]) {
  const people = await loadPeople(store, quotations.flatMap((item) => [item.authorId, item.submittedById]));
  const ordered = [...quotations].sort((a, b) => a.versionNumber - b.versionNumber);
  return ordered.map((quotation, index) => presentQuotation(quotation, people, index > 0 ? ordered[index - 1] : undefined));
}

async function presentTenders(store: DataStore, tenantId: string, tenders: readonly TenderRecord[]) {
  const [people, leads, opportunities, latest] = await Promise.all([
    loadPeople(store, tenders.flatMap((item) => [item.ownerUserId, item.createdById, item.updatedById, item.outcomeById])),
    leadMap(store, tenantId, tenders.map((item) => item.leadId)),
    store.opportunities.findManyByIds(tenantId, [...new Set(tenders.map((item) => item.opportunityId))]),
    store.quotations.latestForTenders(tenantId, tenders.map((item) => item.id)),
  ]);
  const opportunityById = new Map(opportunities.map((item) => [item.id, item]));
  const latestByTender = new Map(latest.map((item) => [item.tenderId, item]));
  return tenders.map((tender) => {
    const lead = leads.get(tender.leadId);
    const opportunity = opportunityById.get(tender.opportunityId);
    const quotation = latestByTender.get(tender.id);
    return {
      id: tender.id,
      code: tender.code,
      title: tender.title,
      clientReference: tender.clientReference,
      receivedDate: tender.receivedDate,
      submissionDueDate: tender.submissionDueDate,
      packages: packagesOf(tender),
      status: tender.status,
      clarifications: tender.clarifications,
      negotiationNotes: tender.negotiationNotes,
      exclusions: tender.exclusions,
      validityDays: tender.validityDays,
      taxNotes: tender.taxNotes,
      lossReason: tender.lossReason,
      closureNotes: tender.closureNotes,
      outcomeAt: tender.outcomeAt ? tender.outcomeAt.toISOString() : null,
      outcomeBy: maybePerson(people, tender.outcomeById),
      lead: lead ? leadBrief(lead) : null,
      opportunity: opportunity ? opportunityBrief(opportunity) : null,
      latestQuotation: quotation
        ? { id: quotation.id, label: quotationLabel(quotation), status: quotation.status, total: quotation.total }
        : null,
      owner: personOf(people, tender.ownerUserId),
      createdBy: personOf(people, tender.createdById),
      updatedBy: personOf(people, tender.updatedById),
      createdAt: tender.createdAt.toISOString(),
      updatedAt: tender.updatedAt.toISOString(),
    };
  });
}

async function presentTender(store: DataStore, tenantId: string, tender: TenderRecord) {
  const [presented] = await presentTenders(store, tenantId, [tender]);
  if (!presented) {
    throw new AppError(500, 'PRESENTATION_FAILED', 'Tender could not be shown.');
  }
  return presented;
}

// ---------- tenders ----------

export async function createTender(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  input: TenderCreateInput,
  meta: RequestMeta,
) {
  const opportunity = await requireOpportunity(store, tenantId, input.opportunityId);
  if (!OPEN_OPPORTUNITY_STAGES.includes(opportunity.stage)) {
    throw new AppError(409, 'OPPORTUNITY_CLOSED', 'Tenders can only be created for an open opportunity.');
  }
  const ownerUserId = input.ownerUserId ?? opportunity.ownerUserId;
  await assertOwner(store, tenantId, ownerUserId);
  const year = Number(localToday().slice(0, 4));
  const tender = await store.transaction(async (transaction) => {
    const sequence = await transaction.sequences.next(tenantId, 'TENDER', year);
    const created = await transaction.tenders.insert({
      tenantId,
      opportunityId: opportunity.id,
      leadId: opportunity.leadId,
      code: await documentCode(transaction, tenantId, 'TND', year, sequence),
      title: input.title,
      clientReference: input.clientReference,
      receivedDate: input.receivedDate,
      submissionDueDate: input.submissionDueDate,
      ...packageFlags(input.packages),
      status: 'DRAFT',
      clarifications: null,
      negotiationNotes: null,
      exclusions: input.exclusions,
      validityDays: input.validityDays,
      taxNotes: input.taxNotes,
      lossReason: null,
      closureNotes: null,
      outcomeAt: null,
      outcomeById: null,
      ownerUserId,
      createdById: actorUserId,
      updatedById: actorUserId,
    });
    if (opportunity.stage === 'QUALIFICATION' || opportunity.stage === 'NEEDS_ANALYSIS') {
      await transaction.opportunities.update(tenantId, opportunity.id, { stage: 'PROPOSAL', updatedById: actorUserId });
      await transaction.audit.write({
        tenantId,
        actorUserId,
        action: 'opportunity.stage_changed',
        entityType: 'opportunity',
        entityId: opportunity.id,
        metadata: { code: opportunity.code, fromStage: opportunity.stage, toStage: 'PROPOSAL', lossReason: '' },
        meta,
      });
    }
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: 'tender.created',
      entityType: 'tender',
      entityId: created.id,
      metadata: { code: created.code, opportunityCode: opportunity.code },
      meta,
    });
    return created;
  });
  return { tender: await presentTender(store, tenantId, tender) };
}

export async function updateTender(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  id: string,
  input: TenderUpdateInput,
  meta: RequestMeta,
) {
  const current = await requireTender(store, tenantId, id);
  assertOpen(current);
  await assertOwner(store, tenantId, input.ownerUserId);
  const quotations = await store.quotations.listForTender(tenantId, id);
  const usedPackages = new Set(quotations.flatMap((quotation) => quotation.lines.map((line) => line.package)));
  const dropped = [...usedPackages].find((item) => !input.packages.includes(item));
  if (dropped) {
    throw new AppError(409, 'PACKAGE_IN_USE', `The ${dropped} package has quotation lines and cannot be removed.`);
  }
  const tender = await store.transaction(async (transaction) => {
    const updated = await transaction.tenders.update(tenantId, id, {
      title: input.title,
      clientReference: input.clientReference,
      receivedDate: input.receivedDate,
      submissionDueDate: input.submissionDueDate,
      ...packageFlags(input.packages),
      status: input.status,
      clarifications: input.clarifications,
      negotiationNotes: input.negotiationNotes,
      exclusions: input.exclusions,
      validityDays: input.validityDays,
      taxNotes: input.taxNotes,
      ownerUserId: input.ownerUserId,
      updatedById: actorUserId,
    });
    if (!updated) {
      throw new AppError(404, 'TENDER_NOT_FOUND', 'Tender was not found.');
    }
    if (input.status === 'NEGOTIATION') {
      const opportunity = await transaction.opportunities.findById(tenantId, current.opportunityId);
      if (opportunity && OPEN_OPPORTUNITY_STAGES.includes(opportunity.stage) && opportunity.stage !== 'NEGOTIATION') {
        await transaction.opportunities.update(tenantId, opportunity.id, { stage: 'NEGOTIATION', updatedById: actorUserId });
      }
    }
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: current.status === input.status ? 'tender.updated' : 'tender.status_changed',
      entityType: 'tender',
      entityId: id,
      metadata: { code: updated.code, fromStatus: current.status, toStatus: input.status },
      meta,
    });
    return updated;
  });
  return { tender: await presentTender(store, tenantId, tender) };
}

export async function listTenders(store: DataStore, tenantId: string, query: TenderListInput) {
  const result = await store.tenders.list(tenantId, query);
  return {
    tenders: await presentTenders(store, tenantId, result.items),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

export async function getTender(store: DataStore, tenantId: string, id: string) {
  const tender = await requireTender(store, tenantId, id);
  const [presented, quotations, activity] = await Promise.all([
    presentTender(store, tenantId, tender),
    store.quotations.listForTender(tenantId, id),
    presentActivity(store, tenantId, 'tender', id),
  ]);
  return { tender: presented, quotations: await presentQuotations(store, quotations), activity };
}

export async function summarizeTenders(store: DataStore, tenantId: string) {
  const counts = await store.tenders.statusCounts(tenantId);
  const count = (status: TenderStatus) => counts[status] ?? 0;
  return {
    total: Object.values(counts).reduce((sum, value) => sum + (value ?? 0), 0),
    byStatus: counts,
    open: OPEN_TENDER_STATUSES.reduce((sum, status) => sum + count(status), 0),
    pendingDecision: count('SUBMITTED') + count('CLARIFICATION') + count('NEGOTIATION'),
    won: count('WON'),
    lost: count('LOST'),
  };
}

// ---------- quotations ----------

export async function createQuotation(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  tenderId: string,
  input: QuotationBody,
  meta: RequestMeta,
) {
  const tender = await requireTender(store, tenantId, tenderId);
  assertOpen(tender);
  const existing = await store.quotations.listForTender(tenantId, tenderId);
  const draft = existing.find((item) => item.status === 'DRAFT');
  if (draft) {
    throw new AppError(409, 'QUOTATION_DRAFT_EXISTS', `${quotationLabel(draft)} is still a draft. Submit or edit it first.`);
  }
  if (existing.some((item) => item.isFinal)) {
    throw new AppError(409, 'FINAL_QUOTATION_EXISTS', 'The Final quotation is already submitted. No further versions can be added.');
  }
  const previous = existing.at(-1);
  const versionNumber = (previous?.versionNumber ?? 0) + 1;
  if (previous && !input.changeSummary) {
    throw new AppError(422, 'CHANGE_SUMMARY_REQUIRED', 'Describe what changed from the previous version.');
  }
  const lines = input.lines ?? previous?.lines ?? [];
  const content = buildContent(input, lines, packagesOf(tender));
  const quotation = await store.transaction(async (transaction) => {
    const created = await transaction.quotations.insert({
      ...content,
      tenantId,
      tenderId,
      versionNumber,
      isFinal: input.isFinal,
      authorId: actorUserId,
    });
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: 'quotation.created',
      entityType: 'tender',
      entityId: tenderId,
      metadata: { quotationId: created.id, label: quotationLabel(created), total: created.total },
      meta,
    });
    return created;
  });
  const presented = await presentQuotations(store, previous ? [previous, quotation] : [quotation]);
  return { quotation: presented.at(-1) };
}

export async function updateQuotation(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  tenderId: string,
  id: string,
  input: QuotationBody,
  meta: RequestMeta,
) {
  const tender = await requireTender(store, tenantId, tenderId);
  assertOpen(tender);
  const current = await requireQuotation(store, tenantId, tenderId, id);
  if (current.status !== 'DRAFT') {
    throw new AppError(409, 'QUOTATION_LOCKED', 'Submitted quotations cannot be edited. Create a new version instead.');
  }
  if (current.versionNumber > 1 && !input.changeSummary) {
    throw new AppError(422, 'CHANGE_SUMMARY_REQUIRED', 'Describe what changed from the previous version.');
  }
  const content = buildContent(input, input.lines ?? current.lines, packagesOf(tender));
  const quotation = await store.transaction(async (transaction) => {
    const updated = await transaction.quotations.replaceDraft(tenantId, id, { ...content, isFinal: input.isFinal });
    if (!updated) {
      throw new AppError(404, 'QUOTATION_NOT_FOUND', 'Quotation was not found.');
    }
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: 'quotation.updated',
      entityType: 'tender',
      entityId: tenderId,
      metadata: { quotationId: id, label: quotationLabel(updated), total: updated.total },
      meta,
    });
    return updated;
  });
  return { quotation: await presentWithPrevious(store, tenantId, quotation) };
}

async function presentWithPrevious(store: DataStore, tenantId: string, quotation: QuotationRecord) {
  const all = await store.quotations.listForTender(tenantId, quotation.tenderId);
  const previous = all.filter((item) => item.versionNumber < quotation.versionNumber).at(-1);
  const presented = await presentQuotations(store, previous ? [previous, quotation] : [quotation]);
  return presented.at(-1);
}

export async function submitQuotation(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  tenderId: string,
  id: string,
  meta: RequestMeta,
) {
  const tender = await requireTender(store, tenantId, tenderId);
  assertOpen(tender);
  const current = await requireQuotation(store, tenantId, tenderId, id);
  if (current.status !== 'DRAFT') {
    throw new AppError(409, 'QUOTATION_LOCKED', 'This quotation is already submitted.');
  }
  if (current.lines.length === 0) {
    throw new AppError(422, 'QUOTATION_EMPTY', 'Add at least one line before submitting.');
  }
  const quotation = await store.transaction(async (transaction) => {
    const submitted = await transaction.quotations.markSubmitted(tenantId, id, actorUserId, new Date());
    if (!submitted) {
      throw new AppError(404, 'QUOTATION_NOT_FOUND', 'Quotation was not found.');
    }
    if (tender.status === 'DRAFT') {
      await transaction.tenders.update(tenantId, tenderId, { status: 'SUBMITTED', updatedById: actorUserId });
    }
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: 'quotation.submitted',
      entityType: 'tender',
      entityId: tenderId,
      metadata: { quotationId: id, label: quotationLabel(submitted), total: submitted.total },
      meta,
    });
    return submitted;
  });
  return { quotation: await presentWithPrevious(store, tenantId, quotation) };
}

// ---------- outcome ----------

export async function recordTenderOutcome(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  id: string,
  input: TenderOutcomeInput,
  meta: RequestMeta,
) {
  const tender = await requireTender(store, tenantId, id);
  assertOpen(tender);
  const quotations = await store.quotations.listForTender(tenantId, id);
  const final = quotations.find((item) => item.isFinal && item.status === 'SUBMITTED');
  if (input.outcome === 'WIN' && !final) {
    throw new AppError(409, 'FINAL_QUOTATION_REQUIRED', 'Submit the Final quotation before recording WIN.');
  }
  const won = input.outcome === 'WIN';
  const updated = await store.transaction(async (transaction) => {
    const closed = await transaction.tenders.update(tenantId, id, {
      status: won ? 'WON' : 'LOST',
      lossReason: won ? null : input.lossReason,
      closureNotes: input.closureNotes,
      outcomeAt: new Date(),
      outcomeById: actorUserId,
      updatedById: actorUserId,
    });
    if (!closed) {
      throw new AppError(404, 'TENDER_NOT_FOUND', 'Tender was not found.');
    }
    const opportunity = await transaction.opportunities.findById(tenantId, tender.opportunityId);
    if (opportunity && OPEN_OPPORTUNITY_STAGES.includes(opportunity.stage)) {
      const siblings = await transaction.tenders.listForOpportunity(tenantId, opportunity.id);
      const stillOpen = siblings.some((item) => item.id !== id && OPEN_TENDER_STATUSES.includes(item.status));
      if (won || !stillOpen) {
        await transaction.opportunities.update(tenantId, opportunity.id, {
          stage: won ? 'WON' : 'LOST',
          probability: won ? 100 : 0,
          ...(won && final ? { estimatedValue: final.subtotal } : {}),
          lossReason: won ? null : input.lossReason,
          closureNotes: input.closureNotes,
          closedAt: new Date(),
          updatedById: actorUserId,
        });
        await transaction.audit.write({
          tenantId,
          actorUserId,
          action: 'opportunity.stage_changed',
          entityType: 'opportunity',
          entityId: opportunity.id,
          metadata: {
            code: opportunity.code,
            fromStage: opportunity.stage,
            toStage: won ? 'WON' : 'LOST',
            lossReason: input.lossReason ?? '',
            tenderCode: tender.code,
          },
          meta,
        });
        if (won) {
          await moveLeadStatus(transaction, {
            tenantId,
            leadId: tender.leadId,
            status: 'WON',
            remarks: `Tender ${tender.code} won`,
            actorUserId,
            meta,
          });
        } else {
          await closeLeadIfDone(transaction, {
            tenantId,
            leadId: tender.leadId,
            actorUserId,
            meta,
            reason: `Tender ${tender.code} lost: ${input.lossReason ?? ''}`.trim(),
          });
        }
      }
    }
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: won ? 'tender.won' : 'tender.lost',
      entityType: 'tender',
      entityId: id,
      metadata: {
        code: tender.code,
        lossReason: input.lossReason ?? '',
        finalQuotationId: final?.id ?? '',
        finalTotal: final?.total ?? '',
      },
      meta,
    });
    return closed;
  });
  return {
    tender: await presentTender(store, tenantId, updated),
    // Project creation from a WIN is Phase 2. The flag tells the client this tender qualifies.
    eligibleForProject: won,
  };
}
