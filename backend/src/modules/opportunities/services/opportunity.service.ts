import { AppError } from '../../../shared/errors/app-error.js';
import {
  OPEN_OPPORTUNITY_STAGES,
  OPEN_TENDER_STATUSES,
  type OpportunityRecord,
  type OpportunityStage,
} from '../../../shared/types/bd.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { sumMoney, weighted } from '../../../shared/utils/decimal.js';
import { isActiveMember, loadPeople, localToday, personOf } from '../../../shared/utils/people.js';
import { presentFollowUps } from '../../leads/services/follow-up.service.js';
import type {
  OpportunityCreateInput,
  OpportunityListInput,
  OpportunityStageInput,
  OpportunityUpdateInput,
} from '../validators/opportunity.schema.js';
import {
  documentCode,
  leadBrief,
  leadMap,
  moveLeadStatus,
  presentActivity,
  requireLead,
  requireOpportunity,
} from './bd-shared.js';

const CONVERTIBLE_LEAD_STATUSES = ['QUALIFIED', 'CONVERTED'] as const;

function isOpen(opportunity: OpportunityRecord): boolean {
  return OPEN_OPPORTUNITY_STAGES.includes(opportunity.stage);
}

function assertOpen(opportunity: OpportunityRecord): void {
  if (!isOpen(opportunity)) {
    throw new AppError(409, 'OPPORTUNITY_CLOSED', 'This opportunity is closed and cannot be changed.');
  }
}

async function assertOwner(store: DataStore, tenantId: string, ownerUserId: string): Promise<void> {
  if (!(await isActiveMember(store, tenantId, ownerUserId))) {
    throw new AppError(422, 'OPPORTUNITY_OWNER_INVALID', 'Choose an active member of this company as the owner.');
  }
}

async function presentOpportunities(store: DataStore, tenantId: string, records: readonly OpportunityRecord[]) {
  const [people, leads] = await Promise.all([
    loadPeople(store, records.flatMap((record) => [record.ownerUserId, record.createdById, record.updatedById])),
    leadMap(store, tenantId, records.map((record) => record.leadId)),
  ]);
  return records.map((record) => {
    const lead = leads.get(record.leadId);
    return {
      id: record.id,
      code: record.code,
      title: record.title,
      stage: record.stage,
      estimatedValue: record.estimatedValue,
      probability: record.probability,
      weightedValue: record.estimatedValue ? weighted(record.estimatedValue, record.probability) : null,
      expectedClosureDate: record.expectedClosureDate,
      competition: record.competition,
      notes: record.notes,
      lossReason: record.lossReason,
      closureNotes: record.closureNotes,
      closedAt: record.closedAt ? record.closedAt.toISOString() : null,
      lead: lead ? leadBrief(lead) : null,
      owner: personOf(people, record.ownerUserId),
      createdBy: personOf(people, record.createdById),
      updatedBy: personOf(people, record.updatedById),
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  });
}

async function presentOne(store: DataStore, tenantId: string, record: OpportunityRecord) {
  const [presented] = await presentOpportunities(store, tenantId, [record]);
  if (!presented) {
    throw new AppError(500, 'PRESENTATION_FAILED', 'Opportunity could not be shown.');
  }
  return presented;
}

export async function createOpportunity(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  input: OpportunityCreateInput,
  meta: RequestMeta,
) {
  const lead = await requireLead(store, tenantId, input.leadId);
  if (lead.archivedAt) {
    throw new AppError(409, 'LEAD_ARCHIVED', 'Archived leads cannot be converted.');
  }
  if (!(CONVERTIBLE_LEAD_STATUSES as readonly string[]).includes(lead.status)) {
    throw new AppError(409, 'LEAD_NOT_QUALIFIED', 'Only a qualified lead can be converted to an opportunity.');
  }
  const ownerUserId = input.ownerUserId ?? lead.ownerUserId;
  await assertOwner(store, tenantId, ownerUserId);
  const year = Number(localToday().slice(0, 4));
  const opportunity = await store.transaction(async (transaction) => {
    const sequence = await transaction.sequences.next(tenantId, 'OPPORTUNITY', year);
    const created = await transaction.opportunities.insert({
      tenantId,
      leadId: lead.id,
      code: await documentCode(transaction, tenantId, 'OPP', year, sequence),
      title: input.title ?? lead.projectName,
      stage: 'QUALIFICATION',
      estimatedValue: input.estimatedValue ?? lead.expectedValue,
      probability: input.probability,
      expectedClosureDate: input.expectedClosureDate ?? lead.expectedClosureDate,
      competition: input.competition,
      notes: input.notes,
      lossReason: null,
      closureNotes: null,
      closedAt: null,
      ownerUserId,
      createdById: actorUserId,
      updatedById: actorUserId,
    });
    await moveLeadStatus(transaction, {
      tenantId,
      leadId: lead.id,
      status: 'CONVERTED',
      remarks: `Converted to opportunity ${created.code}`,
      actorUserId,
      meta,
    });
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: 'opportunity.created',
      entityType: 'opportunity',
      entityId: created.id,
      metadata: { code: created.code, leadCode: lead.code },
      meta,
    });
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: 'lead.converted',
      entityType: 'lead',
      entityId: lead.id,
      metadata: { opportunityId: created.id, opportunityCode: created.code },
      meta,
    });
    return created;
  });
  return { opportunity: await presentOne(store, tenantId, opportunity) };
}

export async function updateOpportunity(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  id: string,
  input: OpportunityUpdateInput,
  meta: RequestMeta,
) {
  const current = await requireOpportunity(store, tenantId, id);
  assertOpen(current);
  await assertOwner(store, tenantId, input.ownerUserId);
  const opportunity = await store.transaction(async (transaction) => {
    const updated = await transaction.opportunities.update(tenantId, id, {
      title: input.title,
      estimatedValue: input.estimatedValue,
      probability: input.probability,
      expectedClosureDate: input.expectedClosureDate,
      competition: input.competition,
      notes: input.notes,
      ownerUserId: input.ownerUserId,
      updatedById: actorUserId,
    });
    if (!updated) {
      throw new AppError(404, 'OPPORTUNITY_NOT_FOUND', 'Opportunity was not found.');
    }
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: current.ownerUserId === input.ownerUserId ? 'opportunity.updated' : 'opportunity.reassigned',
      entityType: 'opportunity',
      entityId: id,
      metadata: { code: updated.code, fromOwner: current.ownerUserId, toOwner: input.ownerUserId },
      meta,
    });
    return updated;
  });
  return { opportunity: await presentOne(store, tenantId, opportunity) };
}

export async function changeOpportunityStage(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  id: string,
  input: OpportunityStageInput,
  meta: RequestMeta,
) {
  const current = await requireOpportunity(store, tenantId, id);
  assertOpen(current);
  if (input.stage === current.stage) {
    throw new AppError(409, 'OPPORTUNITY_STAGE_UNCHANGED', 'The opportunity is already at this stage.');
  }
  if (input.stage === 'WON') {
    throw new AppError(409, 'WIN_REQUIRES_TENDER', 'Record WIN on the tender, against the Final quotation.');
  }
  if (input.stage === 'LOST') {
    const tenders = await store.tenders.listForOpportunity(tenantId, id);
    const open = tenders.find((tender) => OPEN_TENDER_STATUSES.includes(tender.status));
    if (open) {
      throw new AppError(409, 'OPEN_TENDER_EXISTS', `Record the outcome of tender ${open.code} first.`);
    }
  }
  const opportunity = await store.transaction(async (transaction) => {
    const updated = await transaction.opportunities.update(tenantId, id, {
      stage: input.stage,
      updatedById: actorUserId,
      ...(input.stage === 'LOST'
        ? { lossReason: input.lossReason, closureNotes: input.closureNotes, closedAt: new Date(), probability: 0 }
        : {}),
    });
    if (!updated) {
      throw new AppError(404, 'OPPORTUNITY_NOT_FOUND', 'Opportunity was not found.');
    }
    if (input.stage === 'LOST') {
      await closeLeadIfDone(transaction, { tenantId, leadId: current.leadId, actorUserId, meta, reason: `Opportunity ${updated.code} lost` });
    }
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: 'opportunity.stage_changed',
      entityType: 'opportunity',
      entityId: id,
      metadata: { code: updated.code, fromStage: current.stage, toStage: input.stage, lossReason: input.lossReason ?? '' },
      meta,
    });
    return updated;
  });
  return { opportunity: await presentOne(store, tenantId, opportunity) };
}

/**
 * When every opportunity of a lead is closed, the lead follows: WON if any was won, otherwise LOST.
 * Must be called inside a transaction after the opportunity itself has been updated.
 */
export async function closeLeadIfDone(
  transaction: DataStore,
  input: { tenantId: string; leadId: string; actorUserId: string; meta: RequestMeta; reason: string },
): Promise<void> {
  const opportunities = await transaction.opportunities.listForLead(input.tenantId, input.leadId);
  if (opportunities.some((item) => OPEN_OPPORTUNITY_STAGES.includes(item.stage))) {
    return;
  }
  const status = opportunities.some((item) => item.stage === 'WON') ? 'WON' : 'LOST';
  await moveLeadStatus(transaction, { ...input, status, remarks: input.reason });
}

export async function listOpportunities(store: DataStore, tenantId: string, query: OpportunityListInput) {
  const result = await store.opportunities.list(tenantId, query);
  return {
    opportunities: await presentOpportunities(store, tenantId, result.items),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

export async function getOpportunity(store: DataStore, tenantId: string, id: string) {
  const record = await requireOpportunity(store, tenantId, id);
  const [opportunity, tenders, followUps, activity] = await Promise.all([
    presentOne(store, tenantId, record),
    store.tenders.listForOpportunity(tenantId, id),
    store.followUps.listForLead(tenantId, record.leadId),
    presentActivity(store, tenantId, 'opportunity', id),
  ]);
  const latest = await store.quotations.latestForTenders(
    tenantId,
    tenders.map((tender) => tender.id),
  );
  const latestByTender = new Map(latest.map((quotation) => [quotation.tenderId, quotation]));
  return {
    opportunity,
    tenders: tenders.map((tender) => {
      const quotation = latestByTender.get(tender.id);
      return {
        id: tender.id,
        code: tender.code,
        title: tender.title,
        status: tender.status,
        submissionDueDate: tender.submissionDueDate,
        latestQuotation: quotation
          ? { label: quotation.isFinal ? 'Final' : `Q${quotation.versionNumber}`, total: quotation.total, status: quotation.status }
          : null,
      };
    }),
    followUps: await presentFollowUps(
      store,
      followUps.filter((item) => item.opportunityId === id),
    ),
    activity,
  };
}

export async function summarizeOpportunities(store: DataStore, tenantId: string) {
  const rows = await store.opportunities.pipeline(tenantId);
  const byStage: Partial<Record<OpportunityStage, { count: number; value: string }>> = {};
  const openValues: string[] = [];
  const weightedValues: string[] = [];
  const wonValues: string[] = [];
  for (const row of rows) {
    const value = row.estimatedValue ?? '0.00';
    const bucket = byStage[row.stage] ?? { count: 0, value: '0.00' };
    byStage[row.stage] = { count: bucket.count + 1, value: sumMoney([bucket.value, value]) };
    if (OPEN_OPPORTUNITY_STAGES.includes(row.stage)) {
      openValues.push(value);
      weightedValues.push(weighted(value, row.probability));
    }
    if (row.stage === 'WON') {
      wonValues.push(value);
    }
  }
  const won = byStage.WON?.count ?? 0;
  const lost = byStage.LOST?.count ?? 0;
  return {
    total: rows.length,
    open: openValues.length,
    won,
    lost,
    winRate: won + lost === 0 ? null : Math.round((won / (won + lost)) * 100),
    pipelineValue: sumMoney(openValues),
    weightedValue: sumMoney(weightedValues),
    wonValue: sumMoney(wonValues),
    byStage,
  };
}
