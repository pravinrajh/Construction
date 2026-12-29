import type { WorkPackage } from '../bd/catalog.js';
import type { LeadPerson } from '../leads/types.js';

export const VENDOR_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'BLOCKED'] as const;
export type VendorStatus = (typeof VENDOR_STATUSES)[number];
export const VENDOR_STATUS_LABELS: Record<VendorStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Awaiting approval',
  APPROVED: 'Approved',
  BLOCKED: 'Blocked',
};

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
export const VENDOR_DOCUMENT_LABELS: Record<VendorDocumentType, string> = {
  GST_CERTIFICATE: 'GST certificate',
  PAN_CARD: 'PAN card',
  MSME_CERTIFICATE: 'MSME / Udyam certificate',
  CANCELLED_CHEQUE: 'Cancelled cheque',
  TRADE_LICENSE: 'Trade licence',
  ISO_CERTIFICATE: 'ISO certificate',
  INSURANCE: 'Insurance',
  OTHER: 'Other',
};

export const GST_RATES = ['0', '0.25', '3', '5', '12', '18', '28'] as const;
export const COMMON_UOMS = ['NOS', 'SQM', 'SQFT', 'RMT', 'CUM', 'KG', 'MT', 'LTR', 'SET', 'LOT', 'BAG', 'ROLL', 'PAIR', 'LS'] as const;

export type BoqVersionStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'SUPERSEDED';
export const BOQ_STATUS_LABELS: Record<BoqVersionStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Awaiting PH approval',
  APPROVED: 'Approved · current',
  SUPERSEDED: 'Superseded',
};

export type MaterialCategory = { id: string; name: string };

export type MaterialView = {
  id: string;
  code: string;
  description: string;
  specification: string | null;
  uom: string;
  categoryId: string;
  categoryName: string;
  hsnCode: string | null;
  gstRate: string | null;
  aliases: string[];
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  updatedAt: string;
};

export type MaterialBrief = { id: string; code: string; description: string; specification: string | null; uom: string };

export type MaterialInput = {
  description: string;
  specification: string | null;
  uom: string;
  categoryId: string;
  hsnCode: string | null;
  gstRate: string | null;
  aliases: string[];
  status: 'ACTIVE' | 'INACTIVE';
};

export type VendorView = {
  id: string;
  code: string;
  legalName: string;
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
  categories: MaterialCategory[];
  bank: {
    visible: boolean;
    bankName: string | null;
    accountName: string | null;
    accountNumber: string | null;
    ifsc: string | null;
    onFile: boolean;
  };
  status: VendorStatus;
  selectable: boolean;
  approvedAt: string | null;
  blockedReason: string | null;
  documentAlerts: { expired: number; expiring: number };
  createdAt: string;
  updatedAt: string;
};

export type VendorInput = {
  legalName: string;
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
  categoryIds: string[];
  bankName: string | null;
  bankAccountName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
};

export type VendorDocumentView = {
  id: string;
  docType: VendorDocumentType;
  docNumber: string | null;
  validFrom: string | null;
  validTo: string | null;
  notes: string | null;
  state: 'VALID' | 'EXPIRING' | 'EXPIRED' | 'NO_EXPIRY';
  addedBy: LeadPerson;
  createdAt: string;
};

export type VendorDetail = {
  vendor: VendorView & { createdBy: LeadPerson; submittedBy: LeadPerson | null };
  documents: VendorDocumentView[];
  history: Array<{
    id: string;
    round: number;
    action: 'SUBMITTED' | 'CHANGE_SUBMITTED' | 'APPROVED' | 'SENT_BACK' | 'BLOCKED' | 'UNBLOCKED';
    remarks: string | null;
    actor: LeadPerson;
    createdAt: string;
  }>;
  can: { edit: boolean; submit: boolean; decide: boolean; block: boolean; unblock: boolean; manageDocuments: boolean; seeBank: boolean };
  waitingForOtherApprover: boolean;
  reapprovalRequired?: boolean;
};

export type VendorSummary = {
  byStatus: Partial<Record<VendorStatus, number>>;
  total: number;
  documents: { expired: number; expiring: number; warningDays: number };
};

export type BoqVersionSummary = {
  id: string;
  versionNumber: number;
  label: string;
  status: BoqVersionStatus;
  reason: string | null;
  effectiveDate: string | null;
  totalValue: string;
  changeFromBaseline: { value: string; percent: number | null } | null;
  reviewRemarks: string | null;
  requestedBy: LeadPerson;
  submittedBy: LeadPerson | null;
  submittedAt: string | null;
  approvedBy: LeadPerson | null;
  approvedAt: string | null;
  createdAt: string;
};

export type BoqOverview = {
  project: { id: string; code: string; name: string; status: string; contractValue: string };
  versions: BoqVersionSummary[];
  currentVersionId: string | null;
  openVersionId: string | null;
  can: { createBaseline: boolean; createRevision: boolean };
};

export type BoqLineView = {
  itemId: string;
  itemNo: number;
  package: WorkPackage;
  material: { id: string; code: string; description: string; status: 'ACTIVE' | 'INACTIVE' } | null;
  description: string;
  specification: string | null;
  uom: string;
  quantity: string;
  rate: string;
  amount: string;
  remarks: string | null;
  previous: { quantity: string; rate: string; amount: string } | null;
  baseline: { quantity: string; amount: string } | null;
  isNew: boolean;
  changed: boolean;
  removable: boolean;
};

export type BoqVersionDetail = {
  version: Omit<BoqVersionSummary, 'changeFromBaseline' | 'createdAt'>;
  comparedWith: {
    previous: { id: string; label: string; totalValue: string } | null;
    baseline: { id: string; label: string; totalValue: string } | null;
  };
  variance: {
    fromPrevious: { value: string; percent: number | null } | null;
    fromBaseline: { value: string; percent: number | null } | null;
  };
  packageTotals: Array<{ package: WorkPackage; amount: string; lineCount: number }>;
  lines: BoqLineView[];
  can: { edit: boolean; submit: boolean; decide: boolean };
  waitingForOtherApprover: boolean;
};

export type BoqNewLineInput = {
  package: WorkPackage;
  materialId: string;
  description: string | null;
  specification: string | null;
  quantity: string;
  rate: string;
  remarks: string | null;
};

export type BoqSourceLines = {
  quotation: { id: string; label: string } | null;
  lines: Array<{ package: WorkPackage; description: string; uom: string; quantity: string; rate: string; amount: string }>;
};
