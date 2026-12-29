import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import {
  VENDOR_SEPARATION_SETTING,
  type VendorAction,
  type VendorDocumentRecord,
  type VendorFields,
  type VendorRecord,
} from '../../../shared/types/masters.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { addDays, loadPeople, localToday, maybePerson, personOf } from '../../../shared/utils/people.js';
import { textKey } from '../../materials/services/material.service.js';
import type { VendorDecisionInput, VendorDocumentInput, VendorInput, VendorListInput } from '../validators/vendor.schema.js';

export type VendorActor = {
  userId: string;
  read: boolean;
  manage: boolean;
  approve: boolean;
  /** May see and change bank details. */
  bank: boolean;
};

/** Documents expiring within this many days are flagged. */
export const EXPIRY_WARNING_DAYS = 30;

/** Changing any of these on an approved vendor sends it back for approval. */
const SENSITIVE_FIELDS = ['gstin', 'pan', 'bankName', 'bankAccountName', 'bankAccountNumber', 'bankIfsc'] as const;
const BANK_FIELDS = ['bankName', 'bankAccountName', 'bankAccountNumber', 'bankIfsc'] as const;

function ensure(allowed: boolean, message: string): void {
  if (!allowed) {
    throw new AppError(403, 'PERMISSION_DENIED', message);
  }
}

export function formatVendorCode(sequence: number): string {
  return `VEN-${String(sequence).padStart(4, '0')}`;
}

function mask(value: string | null): string | null {
  if (!value) {
    return null;
  }
  return value.length <= 4 ? '••••' : `${'•'.repeat(Math.min(8, value.length - 4))}${value.slice(-4)}`;
}

function documentState(document: VendorDocumentRecord, today: string): 'VALID' | 'EXPIRING' | 'EXPIRED' | 'NO_EXPIRY' {
  if (!document.validTo) {
    return 'NO_EXPIRY';
  }
  if (document.validTo < today) {
    return 'EXPIRED';
  }
  return document.validTo <= addDays(today, EXPIRY_WARNING_DAYS) ? 'EXPIRING' : 'VALID';
}

async function requireVendor(store: DataStore, tenantId: string, id: string): Promise<VendorRecord> {
  const vendor = await store.vendors.findById(tenantId, id);
  if (!vendor) {
    throw new AppError(404, 'VENDOR_NOT_FOUND', 'Vendor was not found.');
  }
  return vendor;
}

async function separationRequired(store: DataStore, tenantId: string): Promise<boolean> {
  const tenant = await store.tenants.findById(tenantId);
  return tenant?.settings[VENDOR_SEPARATION_SETTING] !== 'OFF';
}

function presentVendor(
  vendor: VendorRecord,
  categories: Map<string, string>,
  documents: readonly VendorDocumentRecord[],
  actor: VendorActor,
  today: string,
) {
  const own = documents.filter((document) => document.vendorId === vendor.id);
  const states = own.map((document) => documentState(document, today));
  return {
    id: vendor.id,
    code: vendor.code,
    legalName: vendor.legalName,
    tradeName: vendor.tradeName,
    gstin: vendor.gstin,
    pan: vendor.pan,
    contactPerson: vendor.contactPerson,
    email: vendor.email,
    phone: vendor.phone,
    addressLine1: vendor.addressLine1,
    addressLine2: vendor.addressLine2,
    city: vendor.city,
    state: vendor.state,
    postalCode: vendor.postalCode,
    paymentTerms: vendor.paymentTerms,
    creditDays: vendor.creditDays,
    categories: vendor.categoryIds.map((id) => ({ id, name: categories.get(id) ?? 'Unknown' })),
    bank: {
      visible: actor.bank,
      bankName: actor.bank ? vendor.bankName : vendor.bankName ? '••••' : null,
      accountName: actor.bank ? vendor.bankAccountName : vendor.bankAccountName ? '••••' : null,
      accountNumber: actor.bank ? vendor.bankAccountNumber : mask(vendor.bankAccountNumber),
      ifsc: actor.bank ? vendor.bankIfsc : vendor.bankIfsc ? '••••' : null,
      onFile: Boolean(vendor.bankAccountNumber),
    },
    status: vendor.status,
    selectable: vendor.status === 'APPROVED',
    approvedAt: vendor.approvedAt?.toISOString() ?? null,
    blockedReason: vendor.blockedReason,
    documentAlerts: {
      expired: states.filter((state) => state === 'EXPIRED').length,
      expiring: states.filter((state) => state === 'EXPIRING').length,
    },
    createdAt: vendor.createdAt.toISOString(),
    updatedAt: vendor.updatedAt.toISOString(),
  };
}

async function categoryNames(store: DataStore, tenantId: string) {
  return new Map((await store.materialCategories.list(tenantId)).map((item) => [item.id, item.name]));
}

async function assertCategories(store: DataStore, tenantId: string, ids: readonly string[]) {
  const names = await categoryNames(store, tenantId);
  const unknown = ids.find((id) => !names.has(id));
  if (unknown) {
    throw new AppError(422, 'CATEGORY_INVALID', 'Choose supply categories from the list.');
  }
  return names;
}

function fieldsOf(input: VendorInput): Omit<VendorFields, 'updatedById'> {
  return {
    legalName: input.legalName,
    legalNameKey: textKey(input.legalName),
    tradeName: input.tradeName,
    gstin: input.gstin,
    pan: input.pan,
    contactPerson: input.contactPerson,
    email: input.email,
    phone: input.phone,
    addressLine1: input.addressLine1,
    addressLine2: input.addressLine2,
    city: input.city,
    state: input.state,
    postalCode: input.postalCode,
    paymentTerms: input.paymentTerms,
    creditDays: input.creditDays,
    bankName: input.bankName,
    bankAccountName: input.bankAccountName,
    bankAccountNumber: input.bankAccountNumber,
    bankIfsc: input.bankIfsc,
  };
}

async function assertGstinFree(store: DataStore, tenantId: string, gstin: string | null, excludeId: string | null) {
  if (!gstin) {
    return;
  }
  const existing = await store.vendors.findByGstin(tenantId, gstin, excludeId);
  if (existing) {
    throw new AppError(409, 'VENDOR_GSTIN_EXISTS', `${existing.code} (${existing.legalName}) already has this GSTIN.`);
  }
}

async function panWarnings(store: DataStore, tenantId: string, pan: string | null, excludeId: string | null) {
  if (!pan) {
    return [];
  }
  return (await store.vendors.findByPan(tenantId, pan, excludeId)).map((item) => ({ id: item.id, code: item.code, legalName: item.legalName }));
}

async function writeHistory(
  transaction: DataStore,
  input: { tenantId: string; vendor: VendorRecord; action: VendorAction; remarks: string | null; actorUserId: string; round: number; meta: RequestMeta },
) {
  await transaction.vendors.addApproval({
    tenantId: input.tenantId,
    vendorId: input.vendor.id,
    round: input.round,
    action: input.action,
    remarks: input.remarks,
    actorId: input.actorUserId,
  });
  await transaction.audit.write({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: `vendor.${input.action.toLowerCase()}`,
    entityType: 'vendor',
    entityId: input.vendor.id,
    metadata: { code: input.vendor.code, remarks: input.remarks ?? '' },
    meta: input.meta,
  });
}

// ---------- create / edit ----------

export async function createVendor(store: DataStore, tenantId: string, actor: VendorActor, input: VendorInput, meta: RequestMeta) {
  ensure(actor.manage, 'You do not have permission to create vendors.');
  const hasBank = BANK_FIELDS.some((field) => input[field] !== null);
  ensure(!hasBank || actor.bank, 'You do not have permission to enter bank details.');
  const names = await assertCategories(store, tenantId, input.categoryIds);
  await assertGstinFree(store, tenantId, input.gstin, null);
  const vendor = await store.transaction(async (transaction) => {
    const sequence = await transaction.sequences.next(tenantId, 'VENDOR', 0);
    const created = await transaction.vendors.insert({
      ...fieldsOf(input),
      tenantId,
      code: formatVendorCode(sequence),
      categoryIds: [...new Set(input.categoryIds)],
      status: 'DRAFT',
      approvalRound: 0,
      submittedById: null,
      approvedAt: null,
      blockedReason: null,
      createdById: actor.userId,
      updatedById: actor.userId,
    });
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: 'vendor.created',
      entityType: 'vendor',
      entityId: created.id,
      metadata: { code: created.code },
      meta,
    });
    return created;
  });
  return {
    vendor: presentVendor(vendor, names, [], actor, localToday()),
    panWarnings: await panWarnings(store, tenantId, vendor.pan, vendor.id),
  };
}

export async function updateVendor(
  store: DataStore,
  tenantId: string,
  actor: VendorActor,
  id: string,
  input: VendorInput,
  meta: RequestMeta,
) {
  ensure(actor.manage, 'You do not have permission to edit vendors.');
  const current = await requireVendor(store, tenantId, id);
  if (current.status === 'PENDING_APPROVAL') {
    throw new AppError(409, 'VENDOR_PENDING', 'This vendor is waiting for approval and cannot be edited now.');
  }
  await assertCategories(store, tenantId, input.categoryIds);
  await assertGstinFree(store, tenantId, input.gstin, id);
  const next = fieldsOf(input);
  // Without bank permission the bank fields are hidden, so keep what is stored.
  if (!actor.bank) {
    for (const field of BANK_FIELDS) {
      next[field] = current[field];
    }
  }
  const changedSensitive = SENSITIVE_FIELDS.filter((field) => (current[field] ?? null) !== (next[field] ?? null));
  const reapprove = current.status === 'APPROVED' && changedSensitive.length > 0;
  await store.transaction(async (transaction) => {
    const updated = await transaction.vendors.update(tenantId, id, {
      ...next,
      categoryIds: [...new Set(input.categoryIds)],
      updatedById: actor.userId,
      ...(reapprove ? { status: 'PENDING_APPROVAL' as const, approvalRound: current.approvalRound + 1, submittedById: actor.userId } : {}),
    });
    if (!updated) {
      throw new AppError(404, 'VENDOR_NOT_FOUND', 'Vendor was not found.');
    }
    if (reapprove) {
      await writeHistory(transaction, {
        tenantId,
        vendor: updated,
        action: 'CHANGE_SUBMITTED',
        remarks: `Changed: ${changedSensitive.join(', ')}`,
        actorUserId: actor.userId,
        round: current.approvalRound + 1,
        meta,
      });
    } else {
      await transaction.audit.write({
        tenantId,
        actorUserId: actor.userId,
        action: 'vendor.updated',
        entityType: 'vendor',
        entityId: id,
        metadata: { code: updated.code },
        meta,
      });
    }
  });
  return { ...(await getVendor(store, tenantId, actor, id)), reapprovalRequired: reapprove };
}

// ---------- approval ----------

export async function submitVendor(store: DataStore, tenantId: string, actor: VendorActor, id: string, meta: RequestMeta) {
  ensure(actor.manage, 'You do not have permission to submit vendors.');
  const vendor = await requireVendor(store, tenantId, id);
  if (vendor.status !== 'DRAFT') {
    throw new AppError(409, 'VENDOR_NOT_DRAFT', 'Only a draft vendor can be submitted.');
  }
  const missing = [
    vendor.gstin || vendor.pan ? null : 'GSTIN or PAN',
    vendor.phone || vendor.email ? null : 'a phone number or email',
    vendor.categoryIds.length > 0 ? null : 'at least one supply category',
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new AppError(422, 'VENDOR_INCOMPLETE', `Add ${missing.join(', ')} before submitting.`);
  }
  await store.transaction(async (transaction) => {
    const updated = await transaction.vendors.update(tenantId, id, {
      status: 'PENDING_APPROVAL',
      approvalRound: vendor.approvalRound + 1,
      submittedById: actor.userId,
      updatedById: actor.userId,
    });
    await writeHistory(transaction, {
      tenantId,
      vendor: updated ?? vendor,
      action: 'SUBMITTED',
      remarks: null,
      actorUserId: actor.userId,
      round: vendor.approvalRound + 1,
      meta,
    });
  });
  return getVendor(store, tenantId, actor, id);
}

export async function decideVendor(
  store: DataStore,
  tenantId: string,
  actor: VendorActor,
  id: string,
  input: VendorDecisionInput,
  meta: RequestMeta,
) {
  ensure(actor.approve, 'You do not have permission to approve vendors.');
  const vendor = await requireVendor(store, tenantId, id);
  if (vendor.status !== 'PENDING_APPROVAL') {
    throw new AppError(409, 'VENDOR_NOT_PENDING', 'This vendor is not waiting for approval.');
  }
  if (vendor.submittedById === actor.userId && (await separationRequired(store, tenantId))) {
    throw new AppError(403, 'SAME_PERSON', 'The person who submitted a vendor cannot also approve it. Ask another approver.');
  }
  const approve = input.decision === 'APPROVE';
  await store.transaction(async (transaction) => {
    const updated = await transaction.vendors.update(tenantId, id, {
      status: approve ? 'APPROVED' : 'DRAFT',
      updatedById: actor.userId,
      ...(approve ? { approvedAt: new Date(), blockedReason: null } : {}),
    });
    await writeHistory(transaction, {
      tenantId,
      vendor: updated ?? vendor,
      action: approve ? 'APPROVED' : 'SENT_BACK',
      remarks: input.remarks,
      actorUserId: actor.userId,
      round: vendor.approvalRound,
      meta,
    });
  });
  return getVendor(store, tenantId, actor, id);
}

export async function setVendorBlocked(
  store: DataStore,
  tenantId: string,
  actor: VendorActor,
  id: string,
  blocked: boolean,
  reason: string,
  meta: RequestMeta,
) {
  ensure(actor.approve, 'You do not have permission to block or unblock vendors.');
  const vendor = await requireVendor(store, tenantId, id);
  if (blocked && vendor.status !== 'APPROVED') {
    throw new AppError(409, 'VENDOR_NOT_APPROVED', 'Only an approved vendor can be blocked.');
  }
  if (!blocked && vendor.status !== 'BLOCKED') {
    throw new AppError(409, 'VENDOR_NOT_BLOCKED', 'This vendor is not blocked.');
  }
  await store.transaction(async (transaction) => {
    const updated = await transaction.vendors.update(tenantId, id, {
      status: blocked ? 'BLOCKED' : 'APPROVED',
      blockedReason: blocked ? reason : null,
      updatedById: actor.userId,
    });
    await writeHistory(transaction, {
      tenantId,
      vendor: updated ?? vendor,
      action: blocked ? 'BLOCKED' : 'UNBLOCKED',
      remarks: reason,
      actorUserId: actor.userId,
      round: vendor.approvalRound,
      meta,
    });
  });
  return getVendor(store, tenantId, actor, id);
}

// ---------- documents ----------

export async function addVendorDocument(
  store: DataStore,
  tenantId: string,
  actor: VendorActor,
  id: string,
  input: VendorDocumentInput,
  meta: RequestMeta,
) {
  ensure(actor.manage, 'You do not have permission to change vendor documents.');
  const vendor = await requireVendor(store, tenantId, id);
  await store.transaction(async (transaction) => {
    const document = await transaction.vendors.addDocument({ ...input, tenantId, vendorId: id, createdById: actor.userId });
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: 'vendor.document_added',
      entityType: 'vendor',
      entityId: id,
      metadata: { code: vendor.code, docType: document.docType, validTo: document.validTo ?? '' },
      meta,
    });
  });
  return getVendor(store, tenantId, actor, id);
}

export async function removeVendorDocument(
  store: DataStore,
  tenantId: string,
  actor: VendorActor,
  id: string,
  documentId: string,
  meta: RequestMeta,
) {
  ensure(actor.manage, 'You do not have permission to change vendor documents.');
  const vendor = await requireVendor(store, tenantId, id);
  await store.transaction(async (transaction) => {
    const removed = await transaction.vendors.removeDocument(tenantId, id, documentId);
    if (!removed) {
      throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document was not found.');
    }
    await transaction.audit.write({
      tenantId,
      actorUserId: actor.userId,
      action: 'vendor.document_removed',
      entityType: 'vendor',
      entityId: id,
      metadata: { code: vendor.code, documentId },
      meta,
    });
  });
  return getVendor(store, tenantId, actor, id);
}

// ---------- read ----------

export async function listVendors(store: DataStore, tenantId: string, actor: VendorActor, query: VendorListInput) {
  ensure(actor.read, 'You do not have permission to view vendors.');
  const result = await store.vendors.list(tenantId, { ...query, status: query.selectable ? 'APPROVED' : query.status });
  const [names, documents] = await Promise.all([
    categoryNames(store, tenantId),
    store.vendors.listDocuments(tenantId, result.items.map((item) => item.id)),
  ]);
  const today = localToday();
  return {
    vendors: result.items.map((item) => presentVendor(item, names, documents, actor, today)),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

export async function summarizeVendors(store: DataStore, tenantId: string, actor: VendorActor) {
  ensure(actor.read, 'You do not have permission to view vendors.');
  const counts = await store.vendors.statusCounts(tenantId);
  const all = await store.vendors.list(tenantId, { q: null, status: null, categoryId: null, page: 1, pageSize: 10_000 });
  const documents = await store.vendors.listDocuments(tenantId, all.items.map((item) => item.id));
  const today = localToday();
  const states = documents.map((document) => documentState(document, today));
  return {
    byStatus: counts,
    total: Object.values(counts).reduce((sum, value) => sum + value, 0),
    documents: {
      expired: states.filter((state) => state === 'EXPIRED').length,
      expiring: states.filter((state) => state === 'EXPIRING').length,
      warningDays: EXPIRY_WARNING_DAYS,
    },
  };
}

export async function getVendor(store: DataStore, tenantId: string, actor: VendorActor, id: string) {
  ensure(actor.read, 'You do not have permission to view vendors.');
  const vendor = await requireVendor(store, tenantId, id);
  const [names, documents, approvals, separation] = await Promise.all([
    categoryNames(store, tenantId),
    store.vendors.listDocuments(tenantId, [id]),
    store.vendors.listApprovals(tenantId, id),
    separationRequired(store, tenantId),
  ]);
  const people = await loadPeople(store, [
    ...approvals.map((item) => item.actorId),
    ...documents.map((item) => item.createdById),
    vendor.createdById,
    vendor.submittedById,
  ]);
  const today = localToday();
  const sameSubmitter = vendor.submittedById === actor.userId && separation;
  return {
    vendor: { ...presentVendor(vendor, names, documents, actor, today), createdBy: personOf(people, vendor.createdById), submittedBy: maybePerson(people, vendor.submittedById) },
    documents: documents.map((item) => ({
      id: item.id,
      docType: item.docType,
      docNumber: item.docNumber,
      validFrom: item.validFrom,
      validTo: item.validTo,
      notes: item.notes,
      state: documentState(item, today),
      addedBy: personOf(people, item.createdById),
      createdAt: item.createdAt.toISOString(),
    })),
    history: approvals.map((item) => ({
      id: item.id,
      round: item.round,
      action: item.action,
      remarks: item.remarks,
      actor: personOf(people, item.actorId),
      createdAt: item.createdAt.toISOString(),
    })),
    can: {
      edit: actor.manage && vendor.status !== 'PENDING_APPROVAL',
      submit: actor.manage && vendor.status === 'DRAFT',
      decide: actor.approve && vendor.status === 'PENDING_APPROVAL' && !sameSubmitter,
      block: actor.approve && vendor.status === 'APPROVED',
      unblock: actor.approve && vendor.status === 'BLOCKED',
      manageDocuments: actor.manage,
      seeBank: actor.bank,
    },
    waitingForOtherApprover: vendor.status === 'PENDING_APPROVAL' && sameSubmitter && actor.approve,
  };
}
