import type { PoCharge } from '../office/types.js';
import type { ApprovalStage, ApprovalStepStatus, VarianceFlag } from '../indents/types.js';
import type { LeadPerson } from '../leads/types.js';

export const PROCUREMENT_REVIEW_STATUSES = ['NONE', 'PENDING', 'ACCEPTED', 'SENT_BACK', 'REJECTED'] as const;
export type ProcurementReviewStatus = (typeof PROCUREMENT_REVIEW_STATUSES)[number];
export const PROCUREMENT_REVIEW_LABELS: Record<ProcurementReviewStatus, string> = {
  NONE: 'Not with purchase',
  PENDING: 'Awaiting purchase review',
  ACCEPTED: 'Accepted by purchase',
  SENT_BACK: 'Sent back by purchase',
  REJECTED: 'Rejected by purchase',
};

export const RFQ_STATUSES = ['DRAFT', 'ISSUED', 'AWARDED', 'CANCELLED'] as const;
export type RfqStatus = (typeof RFQ_STATUSES)[number];
export const RFQ_STATUS_LABELS: Record<RfqStatus, string> = { DRAFT: 'Draft', ISSUED: 'Open for quotes', AWARDED: 'Awarded', CANCELLED: 'Cancelled' };
export type RfqVendorStatus = 'INVITED' | 'QUOTED' | 'DECLINED';
export const RFQ_VENDOR_STATUS_LABELS: Record<RfqVendorStatus, string> = { INVITED: 'Awaiting quote', QUOTED: 'Quoted', DECLINED: 'Declined' };

export const PO_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'RELEASED', 'CANCELLED'] as const;
export type PoStatus = (typeof PO_STATUSES)[number];
export const PO_STATUS_LABELS: Record<PoStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'In approval',
  APPROVED: 'Approved',
  RELEASED: 'Released',
  CANCELLED: 'Cancelled',
};

export type PoRules = { approverLimit: number; mdLimit: number; rateVariance: number };
type Brief = { id: string; code: string; name: string };
type VendorBrief = { id: string; code: string; name: string; status: string };

export type ReviewItem = {
  id: string;
  code: string;
  project: Brief | null;
  purpose: string;
  requiredBy: string;
  deliveryLocation: string;
  estimatedValue: string;
  varianceFlag: VarianceFlag;
  lineCount: number;
  approvedAt: string | null;
  procurementStatus: ProcurementReviewStatus;
  procurementAt: string | null;
  procurementBy: LeadPerson | null;
  raisedBy: LeadPerson;
};

export type OpenLine = {
  indentLineId: string;
  indent: { id: string; code: string; requiredBy: string; deliveryLocation: string };
  project: Brief | null;
  boqItemId: string | null;
  material: { id: string; code: string } | null;
  description: string;
  uom: string;
  quantity: string;
  ordered: string;
  balance: string;
  rate: string;
  onRfq: { id: string; code: string } | null;
};

export type RfqListItem = {
  id: string;
  code: string;
  title: string;
  status: RfqStatus;
  project: Brief | null;
  dueDate: string;
  lineCount: number;
  invited: number;
  quoted: number;
  createdAt: string;
};

export type RfqVendorView = {
  id: string;
  vendor: VendorBrief;
  status: RfqVendorStatus;
  quoteRef: string | null;
  quoteDate: string | null;
  freight: string;
  otherCharges: string;
  deliveryDays: number | null;
  paymentTerms: string | null;
  validityDays: number | null;
  remarks: string | null;
  evaluation: { quoted: number; complete: boolean; subtotal: string; taxAmount: string; total: string; validUntil: string | null; expired: boolean };
  isL1: boolean;
};

export type RfqLineView = {
  id: string;
  indent: { id: string; code: string } | null;
  material: { id: string; code: string } | null;
  description: string;
  uom: string;
  quantity: string;
  boqRate: string;
  quotes: Array<{ rfqVendorId: string; rate: string; taxPercent: string; amount: string; total: string; isL1: boolean }>;
  l1RfqVendorId: string | null;
  awardedRfqVendorId: string | null;
  justification: string | null;
};

export type RfqDetail = {
  rfq: {
    id: string;
    code: string;
    title: string;
    status: RfqStatus;
    dueDate: string;
    notes: string | null;
    issuedAt: string | null;
    awardedAt: string | null;
    createdBy: LeadPerson;
    createdAt: string;
  };
  project: Brief | null;
  vendors: RfqVendorView[];
  lines: RfqLineView[];
  purchaseOrders: Array<{ id: string; code: string; revision: number; status: PoStatus; vendor: VendorBrief; total: string }>;
  can: { quote: boolean; award: boolean; cancel: boolean };
};

export type RfqInput = { projectId: string; title: string; dueDate: string; notes: string | null; indentLineIds: string[]; vendorIds: string[] };
export type QuoteInput = {
  declined: boolean;
  quoteRef: string | null;
  quoteDate: string | null;
  freight: string;
  otherCharges: string;
  deliveryDays: number | null;
  paymentTerms: string | null;
  validityDays: number | null;
  remarks: string | null;
  lines: Array<{ rfqLineId: string; rate: string; taxPercent: string }>;
};

export type PoListItem = {
  id: string;
  code: string;
  displayCode: string;
  revision: number;
  status: PoStatus;
  project: Brief | null;
  vendor: { id: string; code: string; name: string } | null;
  deliveryDate: string;
  total: string;
  waitingFor: string | null;
  createdAt: string;
};

export type PoLineView = {
  id: string;
  indent: { id: string; code: string } | null;
  material: { id: string; code: string } | null;
  boqItemId: string | null;
  description: string;
  uom: string;
  quantity: string;
  rate: string;
  taxPercent: string;
  amount: string;
  taxAmount: string;
  total: string;
  boqRate: string;
  rateVariancePct: number | null;
  aboveBoq: boolean;
  /** Accepted or awaiting approval on GRNs. */
  receivedQty: string;
};

export type PoDetail = {
  po: {
    id: string;
    code: string;
    displayCode: string;
    revision: number;
    status: PoStatus;
    deliveryLocation: string;
    deliveryDate: string;
    paymentTerms: string | null;
    otherTerms: string | null;
    freight: string;
    otherCharges: string;
    subtotal: string;
    taxAmount: string;
    total: string;
    round: number;
    revisionReason: string | null;
    /** Why it was raised without an RFQ. */
    directReason: string | null;
    closingRemarks: string | null;
    submittedAt: string | null;
    approvedAt: string | null;
    releasedAt: string | null;
    releasedBy: LeadPerson | null;
    createdBy: LeadPerson;
    createdAt: string;
  };
  project: Brief | null;
  vendor: { id: string; code: string; name: string; legalName: string; gstin: string | null; status: string; address: string | null; contact: string | null } | null;
  company: { name: string; address: string | null; registrationNumber: string | null; contact: string | null };
  rfq: { id: string; code: string } | null;
  rules: PoRules;
  lines: PoLineView[];
  charges: PoCharge[];
  check: { route: Array<{ stage: ApprovalStage; label: string; reason: string }> };
  approvals: Array<{
    id: string;
    round: number;
    sequence: number;
    stage: ApprovalStage;
    label: string;
    status: ApprovalStepStatus;
    reason: string;
    decidedBy: LeadPerson | null;
    decidedAt: string | null;
    remarks: string | null;
  }>;
  currentStage: { stage: ApprovalStage; label: string; reason: string } | null;
  revisions: Array<{ id: string; revision: number; reason: string; total: string | null; createdBy: LeadPerson; createdAt: string }>;
  can: { edit: boolean; submit: boolean; decide: boolean; release: boolean; revise: boolean; cancel: boolean };
  createdByYouAndPending: boolean;
  hasReceipts: boolean;
};

export type PoUpdateInput = {
  deliveryLocation: string;
  deliveryDate: string;
  paymentTerms: string | null;
  otherTerms: string | null;
  freight: string;
  otherCharges: string;
  /** Itemised charges; they replace freight and otherCharges. */
  charges?: PoCharge[];
  lines: Array<{ id: string; quantity: string; rate: string; taxPercent: string }>;
};

export type PoCreateInput = {
  vendorId: string;
  reason: string;
  deliveryLocation: string;
  deliveryDate: string;
  paymentTerms: string | null;
  otherTerms: string | null;
  charges: PoCharge[];
  lines: Array<{ indentLineId: string; quantity: string; rate: string; taxPercent: string }>;
};

export type PoTemplateInput = {
  name: string;
  description: string | null;
  vendorId: string | null;
  deliveryLocation: string | null;
  deliveryDays: number | null;
  paymentTerms: string | null;
  otherTerms: string | null;
  taxPercent: string;
  charges: PoCharge[];
  active: boolean;
};
export type PoTemplate = Omit<PoTemplateInput, 'vendorId'> & { id: string; vendor: { id: string; code: string; name: string; status: string } | null };
export type PoTemplateList = { templates: PoTemplate[]; directAllowed: boolean; can: { manage: boolean } };

export type PoApprovalItem = {
  id: string;
  displayCode: string;
  project: { id: string; code: string } | null;
  vendor: { id: string; name: string } | null;
  total: string;
  stage: ApprovalStage;
  stageLabel: string;
  reason: string;
  waitingSince: string;
};

export type ProcurementSummary = {
  reviewPending: number;
  rfqs: Partial<Record<RfqStatus, number>>;
  purchaseOrders: Partial<Record<PoStatus, number>>;
  awaitingMyApproval: number;
  rules: PoRules;
};
