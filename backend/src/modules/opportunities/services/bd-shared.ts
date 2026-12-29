import { AppError } from '../../../shared/errors/app-error.js';
import type { OpportunityRecord } from '../../../shared/types/bd.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { LeadRecord, LeadStatus } from '../../../shared/types/leads.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { numberingOf } from '../../../shared/utils/company-settings.js';

export type DocumentKind = 'LEAD' | 'OPP' | 'TND' | 'PRJ' | 'IND' | 'RFQ' | 'PO' | 'GRN' | 'INV' | 'PAY' | 'LV';

/** Next code for a document, in the company's numbering format (Settings > Numbering). Existing codes never change. */
export async function documentCode(store: DataStore, tenantId: string, kind: DocumentKind, year: number, sequence: number): Promise<string> {
  const { prefix, digits } = numberingOf((await store.tenants.findById(tenantId))?.settings ?? {});
  return `${prefix}-${kind}-${year}-${String(sequence).padStart(digits, '0')}`;
}

export function leadBrief(lead: LeadRecord) {
  return {
    id: lead.id,
    code: lead.code,
    companyName: lead.companyName,
    contactPerson: lead.contactPerson,
    projectName: lead.projectName,
    status: lead.status,
  };
}

export function opportunityBrief(opportunity: OpportunityRecord) {
  return {
    id: opportunity.id,
    code: opportunity.code,
    title: opportunity.title,
    stage: opportunity.stage,
  };
}

export async function requireLead(store: DataStore, tenantId: string, id: string): Promise<LeadRecord> {
  const lead = await store.leads.findById(tenantId, id);
  if (!lead) {
    throw new AppError(404, 'LEAD_NOT_FOUND', 'Lead was not found.');
  }
  return lead;
}

export async function requireOpportunity(store: DataStore, tenantId: string, id: string): Promise<OpportunityRecord> {
  const opportunity = await store.opportunities.findById(tenantId, id);
  if (!opportunity) {
    throw new AppError(404, 'OPPORTUNITY_NOT_FOUND', 'Opportunity was not found.');
  }
  return opportunity;
}

export async function leadMap(store: DataStore, tenantId: string, ids: readonly string[]) {
  const leads = await store.leads.findManyByIds(tenantId, [...new Set(ids)]);
  return new Map(leads.map((lead) => [lead.id, lead]));
}

/**
 * Moves the lead to a new status inside an open transaction, writing status history and audit.
 * Does nothing when the lead already has that status.
 */
export async function moveLeadStatus(
  transaction: DataStore,
  input: {
    tenantId: string;
    leadId: string;
    status: LeadStatus;
    remarks: string;
    actorUserId: string;
    meta: RequestMeta;
  },
): Promise<void> {
  const lead = await transaction.leads.findById(input.tenantId, input.leadId);
  if (!lead || lead.status === input.status) {
    return;
  }
  await transaction.leads.setStatus({
    tenantId: input.tenantId,
    leadId: input.leadId,
    status: input.status,
    remarks: input.remarks,
    changedById: input.actorUserId,
  });
  await transaction.audit.write({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: 'lead.status_changed',
    entityType: 'lead',
    entityId: input.leadId,
    metadata: { fromStatus: lead.status, toStatus: input.status, code: lead.code },
    meta: input.meta,
  });
}

export async function presentActivity(store: DataStore, tenantId: string, entityType: string, entityId: string) {
  const entries = await store.audit.listForEntity(tenantId, entityType, entityId);
  const users = await store.users.findManyByIds([
    ...new Set(entries.flatMap((entry) => (entry.actorUserId ? [entry.actorUserId] : []))),
  ]);
  const names = new Map(
    users.map((user) => [user.id, [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email]),
  );
  return entries.map((entry) => ({
    id: entry.id,
    action: entry.action,
    metadata: entry.metadata,
    createdAt: entry.createdAt.toISOString(),
    actorName: entry.actorUserId ? (names.get(entry.actorUserId) ?? 'Unknown user') : null,
  }));
}
