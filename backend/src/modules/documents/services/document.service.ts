import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { DocumentEntity, RecordDocumentRecord } from '../../../shared/types/office.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { assertFile, fileStorage, safeFileName, type UploadedFile } from '../../../shared/utils/file-storage.js';
import { loadPeople, personOf } from '../../../shared/utils/people.js';
import { ensureAccountsReader, ensureProjectVisible, ensureStoresReader, type ReceiptsActor } from '../../receipts/services/receipts-shared.js';

const LIMIT = 20;

export const DOCUMENT_CATEGORIES: Record<DocumentEntity, readonly string[]> = {
  EMPLOYEE: ['OFFER_LETTER', 'ID_PROOF', 'ADDRESS_PROOF', 'EDUCATION', 'EXPERIENCE', 'BANK', 'PHOTO', 'OTHER'],
  GRN: ['DELIVERY_CHALLAN', 'LORRY_RECEIPT', 'TEST_CERTIFICATE', 'PHOTO', 'OTHER'],
  INVOICE: ['INVOICE', 'EWAY_BILL', 'CREDIT_NOTE', 'OTHER'],
};

export type DocumentActor = ReceiptsActor & { hrManage: boolean };
type Access = { label: string; code: string; canUpload: boolean; canRemove: boolean };

const notFound = () => new AppError(404, 'NOT_FOUND', 'That record was not found.');

/** The same access as the record itself. Employee papers are private: HR and the employee only. */
async function accessTo(store: DataStore, tenantId: string, actor: DocumentActor, entity: DocumentEntity, entityId: string): Promise<Access> {
  if (entity === 'EMPLOYEE') {
    const employee = await store.hr.employees.findById(tenantId, entityId);
    if (!employee || (!actor.hrManage && employee.userId !== actor.userId)) {
      throw notFound();
    }
    return { label: 'employee', code: employee.code, canUpload: actor.hrManage, canRemove: actor.hrManage };
  }
  if (entity === 'GRN') {
    ensureStoresReader(actor);
    const grn = await store.grns.findById(tenantId, entityId);
    if (!grn) {
      throw notFound();
    }
    await ensureProjectVisible(store, tenantId, actor, grn.projectId);
    const canUpload = (actor.grnManage || actor.grnApprove) && grn.status !== 'CANCELLED';
    return { label: 'grn', code: grn.code, canUpload, canRemove: canUpload && grn.status === 'DRAFT' };
  }
  ensureAccountsReader(actor);
  const invoice = await store.invoices.findById(tenantId, entityId);
  if (!invoice) {
    throw notFound();
  }
  const canUpload = (actor.invoicesManage || actor.invoicesVerify) && invoice.status !== 'CANCELLED';
  return { label: 'invoice', code: invoice.code, canUpload, canRemove: canUpload && invoice.status === 'DRAFT' };
}

export async function listDocuments(store: DataStore, tenantId: string, actor: DocumentActor, entityType: DocumentEntity, entityId: string) {
  const access = await accessTo(store, tenantId, actor, entityType, entityId);
  const documents = await store.office.documents.list(tenantId, { where: { entityType, entityId } });
  const people = await loadPeople(store, documents.map((document) => document.uploadedById));
  return {
    documents: documents.map((document) => ({
      id: document.id,
      category: document.category,
      fileName: document.fileName,
      mimeType: document.mimeType,
      sizeBytes: document.sizeBytes,
      uploadedBy: personOf(people, document.uploadedById),
      createdAt: document.createdAt.toISOString(),
    })),
    categories: DOCUMENT_CATEGORIES[entityType],
    can: { upload: access.canUpload && documents.length < LIMIT, remove: access.canRemove },
  };
}

export async function addDocument(
  store: DataStore,
  tenantId: string,
  actor: DocumentActor,
  entityType: DocumentEntity,
  entityId: string,
  category: string,
  upload: UploadedFile | undefined,
  meta: RequestMeta,
) {
  const access = await accessTo(store, tenantId, actor, entityType, entityId);
  if (!access.canUpload) {
    throw new AppError(403, 'PERMISSION_DENIED', 'You cannot add documents to this record.');
  }
  if (!DOCUMENT_CATEGORIES[entityType].includes(category)) {
    throw new AppError(422, 'INVALID_CATEGORY', 'Choose the type of document.');
  }
  const file = assertFile(upload);
  if ((await store.office.documents.list(tenantId, { where: { entityType, entityId } })).length >= LIMIT) {
    throw new AppError(409, 'DOCUMENT_LIMIT', `A record can have up to ${LIMIT} documents.`);
  }
  const storageKey = await fileStorage.write(['documents', tenantId, entityType.toLowerCase(), entityId], file.mimeType, file.bytes);
  try {
    await store.transaction(async (transaction) => {
      const fileName = safeFileName(file.originalName);
      await transaction.office.documents.insert({
        tenantId, entityType, entityId, category, fileName, mimeType: file.mimeType, sizeBytes: file.size, storageKey, uploadedById: actor.userId,
      });
      await transaction.audit.write({
        tenantId, actorUserId: actor.userId, action: 'document.uploaded', entityType: access.label, entityId, metadata: { code: access.code, fileName, category }, meta,
      });
    });
  } catch (error) {
    await fileStorage.remove(storageKey);
    throw error;
  }
  return listDocuments(store, tenantId, actor, entityType, entityId);
}

async function requireDocument(store: DataStore, tenantId: string, id: string): Promise<RecordDocumentRecord> {
  const document = await store.office.documents.findById(tenantId, id);
  if (!document) {
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document was not found.');
  }
  return document;
}

export async function downloadDocument(store: DataStore, tenantId: string, actor: DocumentActor, id: string) {
  const document = await requireDocument(store, tenantId, id);
  await accessTo(store, tenantId, actor, document.entityType, document.entityId);
  return { fileName: document.fileName, mimeType: document.mimeType, bytes: await fileStorage.read(document.storageKey) };
}

export async function removeDocument(store: DataStore, tenantId: string, actor: DocumentActor, id: string, meta: RequestMeta) {
  const document = await requireDocument(store, tenantId, id);
  const access = await accessTo(store, tenantId, actor, document.entityType, document.entityId);
  if (!access.canRemove) {
    throw new AppError(403, 'PERMISSION_DENIED', document.entityType === 'EMPLOYEE' ? 'Only HR can remove employee documents.' : 'Documents can be removed only while the record is a draft.');
  }
  await store.transaction(async (transaction) => {
    await transaction.office.documents.remove(tenantId, id);
    await transaction.audit.write({
      tenantId, actorUserId: actor.userId, action: 'document.removed', entityType: access.label, entityId: document.entityId, metadata: { code: access.code, fileName: document.fileName }, meta,
    });
  });
  await fileStorage.remove(document.storageKey);
  return listDocuments(store, tenantId, actor, document.entityType, document.entityId);
}
