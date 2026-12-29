import { AppError } from '../../../shared/errors/app-error.js';
import type { FollowUpRecord } from '../../../shared/types/bd.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { LeadRecord } from '../../../shared/types/leads.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { addDays, daysBetween, isActiveMember, loadPeople, localToday, personOf } from '../../../shared/utils/people.js';
import type { FollowUpBody, FollowUpQueueInput } from '../validators/follow-up.schema.js';

/** Days ahead that count as "upcoming" in the reminder queue. */
export const UPCOMING_WINDOW_DAYS = 7;
const QUEUE_LIMIT = 500;

async function requireOpenLead(store: DataStore, tenantId: string, leadId: string): Promise<LeadRecord> {
  const lead = await store.leads.findById(tenantId, leadId);
  if (!lead) {
    throw new AppError(404, 'LEAD_NOT_FOUND', 'Lead was not found.');
  }
  if (lead.archivedAt) {
    throw new AppError(409, 'LEAD_ARCHIVED', 'Archived leads cannot be changed.');
  }
  return lead;
}

export async function presentFollowUps(store: DataStore, records: readonly FollowUpRecord[]) {
  const people = await loadPeople(store, records.flatMap((record) => [record.ownerUserId, record.createdById]));
  const opportunityIds = [...new Set(records.flatMap((record) => (record.opportunityId ? [record.opportunityId] : [])))];
  const opportunities =
    opportunityIds.length > 0 && records[0] ? await store.opportunities.findManyByIds(records[0].tenantId, opportunityIds) : [];
  const codes = new Map(opportunities.map((item) => [item.id, item.code]));
  return records.map((record) => ({
    id: record.id,
    leadId: record.leadId,
    opportunityId: record.opportunityId,
    opportunityCode: record.opportunityId ? (codes.get(record.opportunityId) ?? null) : null,
    followUpAt: record.followUpAt.toISOString(),
    method: record.method,
    summary: record.summary,
    nextAction: record.nextAction,
    nextFollowUpDate: record.nextFollowUpDate,
    owner: personOf(people, record.ownerUserId),
    createdBy: personOf(people, record.createdById),
    createdAt: record.createdAt.toISOString(),
  }));
}

export async function logFollowUp(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  leadId: string,
  input: FollowUpBody,
  meta: RequestMeta,
) {
  const lead = await requireOpenLead(store, tenantId, leadId);
  const ownerUserId = input.ownerUserId ?? actorUserId;
  if (!(await isActiveMember(store, tenantId, ownerUserId))) {
    throw new AppError(422, 'FOLLOW_UP_OWNER_INVALID', 'Choose an active member of this company as the follow-up owner.');
  }
  if (input.opportunityId) {
    const opportunity = await store.opportunities.findById(tenantId, input.opportunityId);
    if (!opportunity || opportunity.leadId !== leadId) {
      throw new AppError(422, 'OPPORTUNITY_INVALID', 'Choose an opportunity that belongs to this lead.');
    }
  }
  const followUp = await store.transaction(async (transaction) => {
    const created = await transaction.followUps.insert({
      tenantId,
      leadId,
      opportunityId: input.opportunityId,
      followUpAt: new Date(input.followUpAt),
      method: input.method,
      summary: input.summary,
      nextAction: input.nextAction,
      nextFollowUpDate: input.nextFollowUpDate,
      ownerUserId,
      createdById: actorUserId,
    });
    await transaction.leads.setNextFollowUp(tenantId, leadId, input.nextFollowUpDate, actorUserId);
    // First recorded contact moves a fresh lead forward so the funnel reflects real activity.
    if (lead.status === 'NEW' || lead.status === 'ASSIGNED') {
      await transaction.leads.setStatus({
        tenantId,
        leadId,
        status: 'CONTACTED',
        remarks: 'First follow-up logged',
        changedById: actorUserId,
      });
    }
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: 'lead.follow_up_logged',
      entityType: 'lead',
      entityId: leadId,
      metadata: {
        followUpId: created.id,
        method: created.method,
        nextFollowUpDate: created.nextFollowUpDate ?? '',
      },
      meta,
    });
    return created;
  });
  const [presented] = await presentFollowUps(store, [followUp]);
  return { followUp: presented };
}

export async function listLeadFollowUps(store: DataStore, tenantId: string, leadId: string) {
  const lead = await store.leads.findById(tenantId, leadId);
  if (!lead) {
    throw new AppError(404, 'LEAD_NOT_FOUND', 'Lead was not found.');
  }
  const records = await store.followUps.listForLead(tenantId, leadId);
  return { followUps: await presentFollowUps(store, records), nextFollowUpDate: lead.nextFollowUpDate };
}

type Bucket = 'overdue' | 'today' | 'upcoming';

function bucketOf(date: string, today: string): Bucket {
  if (date < today) {
    return 'overdue';
  }
  return date === today ? 'today' : 'upcoming';
}

/** Reminder queue: open leads whose next follow-up is overdue, today, or within the upcoming window. */
export async function followUpQueue(
  store: DataStore,
  tenantId: string,
  input: FollowUpQueueInput,
  today: string = localToday(),
) {
  const leads = await store.leads.listFollowUpsDue(tenantId, {
    from: null,
    to: addDays(today, UPCOMING_WINDOW_DAYS),
    ownerUserId: input.ownerUserId,
    limit: QUEUE_LIMIT,
  });
  const counts: Record<Bucket, number> = { overdue: 0, today: 0, upcoming: 0 };
  for (const lead of leads) {
    counts[bucketOf(lead.nextFollowUpDate ?? today, today)] += 1;
  }
  const visible = input.scope === 'all' ? leads : leads.filter((lead) => bucketOf(lead.nextFollowUpDate ?? today, today) === input.scope);
  const people = await loadPeople(store, visible.map((lead) => lead.ownerUserId));
  return {
    today,
    upcomingWindowDays: UPCOMING_WINDOW_DAYS,
    counts,
    items: visible.map((lead) => {
      const due = lead.nextFollowUpDate ?? today;
      return {
        leadId: lead.id,
        leadCode: lead.code,
        companyName: lead.companyName,
        contactPerson: lead.contactPerson,
        mobile: lead.mobile,
        email: lead.email,
        projectName: lead.projectName,
        status: lead.status,
        owner: personOf(people, lead.ownerUserId),
        nextFollowUpDate: due,
        bucket: bucketOf(due, today),
        daysOverdue: Math.max(0, daysBetween(due, today)),
      };
    }),
  };
}
