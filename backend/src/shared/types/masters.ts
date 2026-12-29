import type { WorkPackage } from './bd.js';

export type MasterStatus = 'ACTIVE' | 'INACTIVE';

export const VENDOR_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'BLOCKED'] as const;
export type VendorStatus = (typeof VENDOR_STATUSES)[number];
export type VendorAction = 'SUBMITTED' | 'CHANGE_SUBMITTED' | 'APPROVED' | 'SENT_BACK' | 'BLOCKED' | 'UNBLOCKED';

export const VENDOR_DOCUMENT_TYPES = [
  'GST_CERTIFICATE',
  'PAN_CARD',
  'MSME_CERTIFICATE',
  'CANCELLED_CHEQUE',
  'TRADE_LICENSE',
  'ISO_CERTIFICATE',
  'INSURANCE',
  'OTHER',
] as const;
export type VendorDocumentType = (typeof VENDOR_DOCUMENT_TYPES)[number];

export const BOQ_VERSION_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'SUPERSEDED'] as const;
export type BoqVersionStatus = (typeof BOQ_VERSION_STATUSES)[number];

/** Company setting: when "OFF", the person who submits a vendor may also approve it. Default is ON. */
export const VENDOR_SEPARATION_SETTING = 'vendor_approval_separation';

export type CategoryRecord = { id: string; tenantId: string; name: string; nameKey: string };

export type MaterialFields = {
  description: string;
  descriptionKey: string;
  specification: string | null;
  specKey: string;
  uom: string;
  categoryId: string;
  hsnCode: string | null;
  gstRate: string | null;
  aliases: string | null;
  status: MasterStatus;
  updatedById: string;
};

export type MaterialRecord = MaterialFields & {
  id: string;
  tenantId: string;
  code: string;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
};

export type MaterialListQuery = {
  q: string | null;
  categoryId: string | null;
  status: MasterStatus | null;
  page: number;
  pageSize: number;
};

export type VendorFields = {
  legalName: string;
  legalNameKey: string;
  tradeName: string | null;
  gstin: string | null;
  pan: string | null;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  paymentTerms: string | null;
  creditDays: number | null;
  bankName: string | null;
  bankAccountName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  updatedById: string;
};

export type VendorStateFields = {
  status: VendorStatus;
  approvalRound: number;
  submittedById: string | null;
  approvedAt: Date | null;
  blockedReason: string | null;
  updatedById: string;
};

export type VendorRecord = VendorFields &
  VendorStateFields & {
    id: string;
    tenantId: string;
    code: string;
    categoryIds: string[];
    createdById: string;
    createdAt: Date;
    updatedAt: Date;
  };

export type VendorListQuery = {
  q: string | null;
  status: VendorStatus | null;
  categoryId: string | null;
  page: number;
  pageSize: number;
};

export type VendorDocumentRecord = {
  id: string;
  tenantId: string;
  vendorId: string;
  docType: VendorDocumentType;
  docNumber: string | null;
  validFrom: string | null;
  validTo: string | null;
  notes: string | null;
  createdById: string;
  createdAt: Date;
};

export type VendorApprovalRecord = {
  id: string;
  tenantId: string;
  vendorId: string;
  round: number;
  action: VendorAction;
  remarks: string | null;
  actorId: string;
  createdAt: Date;
};

export type BoqItemRecord = {
  id: string;
  tenantId: string;
  projectId: string;
  itemNo: number;
  package: WorkPackage;
  materialId: string;
};

export type BoqLineDraft = {
  itemId: string;
  description: string;
  specification: string | null;
  uom: string;
  quantity: string;
  rate: string;
  amount: string;
  remarks: string | null;
};

export type BoqVersionFields = {
  status: BoqVersionStatus;
  reason: string | null;
  effectiveDate: string | null;
  totalValue: string;
  reviewRemarks: string | null;
  submittedAt: Date | null;
  submittedById: string | null;
  approvedById: string | null;
  approvedAt: Date | null;
};

export type BoqVersionRecord = BoqVersionFields & {
  id: string;
  tenantId: string;
  projectId: string;
  versionNumber: number;
  requestedById: string;
  createdAt: Date;
  updatedAt: Date;
};

export type BoqLineRecord = BoqLineDraft & { id: string; versionId: string };
