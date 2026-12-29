import { documentCode } from '../../opportunities/services/bd-shared.js';
import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { DuplicateKeys, LeadDraft, LeadRecord, LeadStatus } from '../../../shared/types/leads.js';
import type { PublicUser, RequestMeta } from '../../../shared/types/records.js';
import {
  assertLeadFile,
  extensionFor,
  readLeadFile,
  removeLeadFile,
  safeFileName,
  writeLeadFile,
  type UploadedLeadFile,
} from './lead-files.js';
import type { DuplicateCheckInput, LeadBody, LeadListInput, LeadStatusInput } from '../validators/lead.schema.js';

const STATUS_LABELS: Record<LeadStatus, string> = {
  NEW: 'New',
  ASSIGNED: 'Assigned',
  CONTACTED: 'Contacted',
  QUALIFIED: 'Qualified',
  UNQUALIFIED: 'Unqualified',
  ON_HOLD: 'On Hold',
  CONVERTED: 'Converted',
  WON: 'Won',
  LOST: 'Lost',
};

const DOCUMENT_LIMIT = 20;

export type LeadPerson = { id: string; name: string; email: string };

export type LeadDuplicateWarning = {
  id: string;
  code: string;
  companyName: string;
  projectName: string;
  email: string | null;
  mobile: string | null;
  status: LeadStatus;
  archived: boolean;
  matchedOn: Array<'companyName' | 'email' | 'mobile' | 'projectName'>;
};

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeMobile(value: string | null): string | null {
  if (!value) {
    return null;
  }
  const digits = value.replace(/\D/g, '');
  return digits.length > 0 ? digits : null;
}

function draftOf(input: LeadBody): LeadDraft {
  return {
    ...input,
    companyNameKey: normalizeName(input.companyName),
    emailKey: input.email,
    mobileKey: normalizeMobile(input.mobile),
    projectNameKey: normalizeName(input.projectName),
  };
}

function keysOf(input: { companyName: string; email: string | null; mobile: string | null; projectName: string }): DuplicateKeys {
  return {
    companyNameKey: normalizeName(input.companyName),
    emailKey: input.email,
    mobileKey: normalizeMobile(input.mobile),
    projectNameKey: normalizeName(input.projectName),
  };
}

function personOf(users: Map<string, PublicUser>, id: string): LeadPerson {
  const user = users.get(id);
  if (!user) {
    return { id, name: 'Unknown user', email: '' };
  }
  const name = [user.firstName, user.lastName].filter((part) => part && part.length > 0).join(' ');
  return { id: user.id, name: name || user.email, email: user.email };
}

async function loadPeople(store: DataStore, ids: readonly string[]): Promise<Map<string, PublicUser>> {
  const users = await store.users.findManyByIds([...new Set(ids)]);
  return new Map(users.map((user) => [user.id, user]));
}

function locationOf(lead: LeadRecord): string | null {
  if (lead.projectLocation) {
    return lead.projectLocation;
  }
  const place = [lead.city, lead.state].filter((part) => part && part.length > 0).join(', ');
  return place.length > 0 ? place : null;
}

function warningFor(lead: LeadRecord, keys: DuplicateKeys): LeadDuplicateWarning {
  const matchedOn: LeadDuplicateWarning['matchedOn'] = [];
  if (lead.companyNameKey === keys.companyNameKey) {
    matchedOn.push('companyName');
  }
  if (keys.emailKey && lead.emailKey === keys.emailKey) {
    matchedOn.push('email');
  }
  if (keys.mobileKey && lead.mobileKey === keys.mobileKey) {
    matchedOn.push('mobile');
  }
  if (lead.projectNameKey === keys.projectNameKey) {
    matchedOn.push('projectName');
  }
  return {
    id: lead.id,
    code: lead.code,
    companyName: lead.companyName,
    projectName: lead.projectName,
    email: lead.email,
    mobile: lead.mobile,
    status: lead.status,
    archived: lead.archivedAt !== null,
    matchedOn,
  };
}

async function duplicateWarnings(store: DataStore, tenantId: string, keys: DuplicateKeys, excludeId: string | null) {
  const matches = await store.leads.findDuplicates(tenantId, keys, excludeId);
  return matches.map((lead) => warningFor(lead, keys));
}

async function assertOwner(store: DataStore, tenantId: string, ownerUserId: string): Promise<void> {
  const owners = await store.leads.listOwners(tenantId);
  if (!owners.some((owner) => owner.id === ownerUserId)) {
    throw new AppError(422, 'LEAD_OWNER_INVALID', 'Choose an active member of this company as the lead owner.');
  }
}

async function requireLead(store: DataStore, tenantId: string, id: string): Promise<LeadRecord> {
  const lead = await store.leads.findById(tenantId, id);
  if (!lead) {
    throw new AppError(404, 'LEAD_NOT_FOUND', 'Lead was not found.');
  }
  return lead;
}

function assertOpen(lead: LeadRecord): void {
  if (lead.archivedAt) {
    throw new AppError(409, 'LEAD_ARCHIVED', 'Archived leads cannot be changed.');
  }
}

async function presentLead(store: DataStore, lead: LeadRecord) {
  const people = await loadPeople(store, [lead.ownerUserId, lead.createdById, lead.updatedById]);
  return {
    id: lead.id,
    code: lead.code,
    title: lead.title,
    source: lead.source,
    leadDate: lead.leadDate,
    owner: personOf(people, lead.ownerUserId),
    status: lead.status,
    companyName: lead.companyName,
    contactPerson: lead.contactPerson,
    designation: lead.designation,
    email: lead.email,
    mobile: lead.mobile,
    alternateNumber: lead.alternateNumber,
    projectName: lead.projectName,
    projectLocation: lead.projectLocation,
    city: lead.city,
    state: lead.state,
    projectType: lead.projectType,
    interiorScope: lead.interiorScope,
    mepScope: lead.mepScope,
    hvacScope: lead.hvacScope,
    expectedValue: lead.expectedValue,
    scopeDescription: lead.scopeDescription,
    expectedClosureDate: lead.expectedClosureDate,
    nextFollowUpDate: lead.nextFollowUpDate,
    remarks: lead.remarks,
    archivedAt: lead.archivedAt ? lead.archivedAt.toISOString() : null,
    createdAt: lead.createdAt.toISOString(),
    updatedAt: lead.updatedAt.toISOString(),
    createdBy: personOf(people, lead.createdById),
    updatedBy: personOf(people, lead.updatedById),
  };
}

async function presentDocuments(store: DataStore, tenantId: string, leadId: string) {
  const documents = await store.leads.listDocuments(tenantId, leadId);
  const people = await loadPeople(store, documents.map((document) => document.uploadedById));
  return documents.map((document) => ({
    id: document.id,
    fileName: document.fileName,
    mimeType: document.mimeType,
    sizeBytes: document.sizeBytes,
    createdAt: document.createdAt.toISOString(),
    uploadedBy: personOf(people, document.uploadedById),
  }));
}

export async function createLead(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  input: LeadBody,
  meta: RequestMeta,
) {
  await assertOwner(store, tenantId, input.ownerUserId);
  const draft = draftOf(input);
  const year = Number(draft.leadDate.slice(0, 4));
  const lead = await store.transaction(async (transaction) => {
    const sequence = await transaction.leads.allocateNumber(tenantId, year);
    const created = await transaction.leads.insert({
      ...draft,
      tenantId,
      code: await documentCode(transaction, tenantId, 'LEAD', year, sequence),
      status: 'NEW',
      createdById: actorUserId,
      updatedById: actorUserId,
    });
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: 'lead.created',
      entityType: 'lead',
      entityId: created.id,
      metadata: { code: created.code },
      meta,
    });
    return created;
  });
  return {
    lead: await presentLead(store, lead),
    duplicateWarnings: await duplicateWarnings(store, tenantId, keysOf(draft), lead.id),
  };
}

export async function listLeads(store: DataStore, tenantId: string, query: LeadListInput) {
  const result = await store.leads.list(tenantId, query);
  const people = await loadPeople(store, result.items.map((lead) => lead.ownerUserId));
  return {
    leads: result.items.map((lead) => ({
      id: lead.id,
      code: lead.code,
      companyName: lead.companyName,
      projectName: lead.projectName,
      contactPerson: lead.contactPerson,
      leadDate: lead.leadDate,
      location: locationOf(lead),
      source: lead.source,
      owner: personOf(people, lead.ownerUserId),
      expectedValue: lead.expectedValue,
      status: lead.status,
      nextFollowUpDate: lead.nextFollowUpDate,
      archivedAt: lead.archivedAt ? lead.archivedAt.toISOString() : null,
    })),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

export async function summarizeLeads(store: DataStore, tenantId: string, today: string = localToday()) {
  const [summary, breakdown] = await Promise.all([store.leads.summary(tenantId), store.leads.breakdown(tenantId, today)]);
  return {
    total: summary.total,
    new: summary.fresh,
    active: summary.active,
    qualified: summary.qualified,
    won: breakdown.byStatus.WON ?? 0,
    lost: breakdown.byStatus.LOST ?? 0,
    byStatus: breakdown.byStatus,
    bySource: breakdown.bySource,
    followUpsToday: breakdown.followUpsToday,
  };
}

function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export async function checkLeadDuplicates(store: DataStore, tenantId: string, input: DuplicateCheckInput) {
  return {
    duplicateWarnings: await duplicateWarnings(store, tenantId, keysOf(input), input.excludeLeadId),
  };
}

export async function listLeadOwners(store: DataStore, tenantId: string) {
  const owners = await store.leads.listOwners(tenantId);
  return {
    owners: owners.map((owner) => personOf(new Map([[owner.id, {
      id: owner.id,
      email: owner.email,
      firstName: owner.firstName,
      lastName: owner.lastName,
      status: 'ACTIVE' as const,
      platformRole: 'NONE' as const,
    }]]), owner.id)),
  };
}

export async function getLead(store: DataStore, tenantId: string, id: string) {
  const lead = await requireLead(store, tenantId, id);
  return {
    lead: await presentLead(store, lead),
    documents: await presentDocuments(store, tenantId, id),
    duplicateWarnings: await duplicateWarnings(store, tenantId, keysOf(lead), lead.id),
  };
}

export async function updateLead(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  id: string,
  input: LeadBody,
  meta: RequestMeta,
) {
  const current = await requireLead(store, tenantId, id);
  assertOpen(current);
  await assertOwner(store, tenantId, input.ownerUserId);
  const draft = draftOf(input);
  const lead = await store.transaction(async (transaction) => {
    const updated = await transaction.leads.update(tenantId, id, { ...draft, updatedById: actorUserId });
    if (!updated) {
      throw new AppError(404, 'LEAD_NOT_FOUND', 'Lead was not found.');
    }
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: 'lead.updated',
      entityType: 'lead',
      entityId: id,
      metadata: { code: updated.code },
      meta,
    });
    return updated;
  });
  return {
    lead: await presentLead(store, lead),
    duplicateWarnings: await duplicateWarnings(store, tenantId, keysOf(draft), lead.id),
  };
}

export async function changeLeadStatus(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  id: string,
  input: LeadStatusInput,
  meta: RequestMeta,
) {
  const current = await requireLead(store, tenantId, id);
  assertOpen(current);
  if (current.status === input.status) {
    throw new AppError(409, 'LEAD_STATUS_UNCHANGED', 'The lead already has this status.');
  }
  const lead = await store.transaction(async (transaction) => {
    const updated = await transaction.leads.setStatus({
      tenantId,
      leadId: id,
      status: input.status,
      remarks: input.remarks,
      changedById: actorUserId,
    });
    if (!updated) {
      throw new AppError(404, 'LEAD_NOT_FOUND', 'Lead was not found.');
    }
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: 'lead.status_changed',
      entityType: 'lead',
      entityId: id,
      metadata: { fromStatus: current.status, toStatus: input.status, code: updated.code },
      meta,
    });
    return updated;
  });
  return { lead: await presentLead(store, lead) };
}

export async function archiveLead(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  id: string,
  meta: RequestMeta,
) {
  const current = await requireLead(store, tenantId, id);
  if (current.archivedAt) {
    throw new AppError(409, 'LEAD_ARCHIVED', 'This lead is already archived.');
  }
  const lead = await store.transaction(async (transaction) => {
    const archived = await transaction.leads.archive(tenantId, id, actorUserId);
    if (!archived) {
      throw new AppError(404, 'LEAD_NOT_FOUND', 'Lead was not found.');
    }
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: 'lead.archived',
      entityType: 'lead',
      entityId: id,
      metadata: { code: archived.code },
      meta,
    });
    return archived;
  });
  return { lead: await presentLead(store, lead) };
}

function activitySummary(action: string, metadata: Record<string, string>): string {
  if (action === 'lead.created') {
    return `Lead ${metadata['code'] ?? ''} created`.trim();
  }
  if (action === 'lead.updated') {
    return 'Lead details updated';
  }
  if (action === 'lead.status_changed') {
    const fromStatus = metadata['fromStatus'] as LeadStatus | undefined;
    const toStatus = metadata['toStatus'] as LeadStatus | undefined;
    const fromLabel = fromStatus && fromStatus in STATUS_LABELS ? STATUS_LABELS[fromStatus] : 'previous status';
    const toLabel = toStatus && toStatus in STATUS_LABELS ? STATUS_LABELS[toStatus] : 'new status';
    return `Status changed from ${fromLabel} to ${toLabel}`;
  }
  if (action === 'lead.archived') {
    return 'Lead archived';
  }
  if (action === 'lead.follow_up_logged') {
    const next = metadata['nextFollowUpDate'];
    return next ? `Follow-up logged. Next follow-up ${next}` : 'Follow-up logged. No next follow-up set';
  }
  if (action === 'lead.converted') {
    return `Converted to opportunity ${metadata['opportunityCode'] ?? ''}`.trim();
  }
  if (action === 'lead.document_uploaded') {
    return `Document uploaded: ${metadata['fileName'] ?? 'file'}`;
  }
  return action;
}

export async function getLeadHistory(store: DataStore, tenantId: string, id: string) {
  await requireLead(store, tenantId, id);
  const [events, activity] = await Promise.all([
    store.leads.listStatusHistory(tenantId, id),
    store.audit.listForEntity(tenantId, 'lead', id),
  ]);
  const people = await loadPeople(store, [
    ...events.map((event) => event.changedById),
    ...activity.flatMap((entry) => (entry.actorUserId ? [entry.actorUserId] : [])),
  ]);
  return {
    statusHistory: events.map((event) => ({
      id: event.id,
      fromStatus: event.fromStatus,
      toStatus: event.toStatus,
      remarks: event.remarks,
      changedAt: event.createdAt.toISOString(),
      changedBy: personOf(people, event.changedById),
    })),
    activity: activity.map((entry) => ({
      id: entry.id,
      action: entry.action,
      summary: activitySummary(entry.action, entry.metadata),
      createdAt: entry.createdAt.toISOString(),
      actor: entry.actorUserId ? personOf(people, entry.actorUserId) : null,
    })),
  };
}

export async function addLeadDocument(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  id: string,
  file: UploadedLeadFile | undefined,
  meta: RequestMeta,
) {
  const lead = await requireLead(store, tenantId, id);
  assertOpen(lead);
  const accepted = assertLeadFile(file);
  const count = await store.leads.countDocuments(tenantId, id);
  if (count >= DOCUMENT_LIMIT) {
    throw new AppError(409, 'DOCUMENT_LIMIT', 'This lead already has the maximum of 20 documents.');
  }
  const stored = await writeLeadFile(tenantId, id, extensionFor(accepted.mimeType), accepted.bytes);
  try {
    const document = await store.transaction(async (transaction) => {
      const created = await transaction.leads.addDocument({
        tenantId,
        leadId: id,
        fileName: safeFileName(accepted.originalName),
        storedName: stored.storedName,
        mimeType: accepted.mimeType,
        sizeBytes: accepted.size,
        storagePath: stored.storagePath,
        uploadedById: actorUserId,
      });
      await transaction.audit.write({
        tenantId,
        actorUserId,
        action: 'lead.document_uploaded',
        entityType: 'lead',
        entityId: id,
        metadata: { fileName: created.fileName, documentId: created.id },
        meta,
      });
      return created;
    });
    const people = await loadPeople(store, [actorUserId]);
    return {
      document: {
        id: document.id,
        fileName: document.fileName,
        mimeType: document.mimeType,
        sizeBytes: document.sizeBytes,
        createdAt: document.createdAt.toISOString(),
        uploadedBy: personOf(people, actorUserId),
      },
    };
  } catch (error) {
    await removeLeadFile(stored.storagePath);
    throw error;
  }
}

export async function downloadLeadDocument(store: DataStore, tenantId: string, leadId: string, documentId: string) {
  await requireLead(store, tenantId, leadId);
  const document = await store.leads.findDocument(tenantId, leadId, documentId);
  if (!document) {
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document was not found.');
  }
  const bytes = await readLeadFile(document.storagePath);
  return { fileName: document.fileName, mimeType: document.mimeType, bytes };
}
