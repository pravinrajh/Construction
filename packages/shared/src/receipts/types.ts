import type { PoCharge } from '../office/types.js';
import type { LeadPerson } from '../leads/types.js';
import type { PoStatus } from '../procurement/types.js';

export const GRN_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type GrnStatus = (typeof GRN_STATUSES)[number];
export const GRN_STATUS_LABELS: Record<GrnStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Discrepancy review',
  APPROVED: 'Accepted',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};

export const INSPECTION_STATUSES = ['PENDING', 'PASSED', 'PARTIAL', 'FAILED'] as const;
export type InspectionStatus = (typeof INSPECTION_STATUSES)[number];
export const INSPECTION_LABELS: Record<InspectionStatus, string> = { PENDING: 'Pending', PASSED: 'Passed', PARTIAL: 'Partly passed', FAILED: 'Failed' };

export type ReturnStatus = 'NONE' | 'PENDING' | 'RETURNED' | 'REPLACED';
export const RETURN_LABELS: Record<ReturnStatus, string> = { NONE: 'No rejection', PENDING: 'Return pending', RETURNED: 'Returned to vendor', REPLACED: 'Replaced' };

export const INVOICE_STATUSES = ['DRAFT', 'SUBMITTED', 'ON_HOLD', 'VERIFIED', 'REJECTED', 'CANCELLED'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'To verify',
  ON_HOLD: 'On hold',
  VERIFIED: 'Verified',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};
export type MatchStatus = 'PENDING' | 'MATCHED' | 'MISMATCH';
export const MATCH_LABELS: Record<MatchStatus, string> = { PENDING: 'Not matched yet', MATCHED: 'Matched', MISMATCH: 'Mismatch' };
export type InvoicePaymentStatus = 'UNPAID' | 'PART_PAID' | 'PAID';
export const INVOICE_PAYMENT_LABELS: Record<InvoicePaymentStatus, string> = { UNPAID: 'Unpaid', PART_PAID: 'Part paid', PAID: 'Paid' };

export const PAYMENT_STATUSES = ['REQUESTED', 'APPROVED', 'PAID', 'REJECTED', 'CANCELLED'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  REQUESTED: 'Awaiting approval',
  APPROVED: 'Approved to pay',
  PAID: 'Paid',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};
export const PAYMENT_MODES = ['NEFT', 'RTGS', 'IMPS', 'CHEQUE', 'UPI', 'CASH', 'OTHER'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

type Brief = { id: string; code: string; name: string };
type VendorBrief = { id: string; code: string; name: string; gstin: string | null };
export type PoBrief = { id: string; code: string; displayCode: string; status: PoStatus };

// ---------- stores ----------

export type ReceiptRulesView = {
  overReceiptTolerance: number;
  rateTolerance: number;
  invoiceMultipleGrns: boolean;
  grnMultipleInvoices: boolean;
  creditDays: number;
};

export type StoresSummary = {
  grns: Partial<Record<GrnStatus, number>>;
  expected: number;
  overdue: number;
  awaitingMyApproval: number;
  rules: ReceiptRulesView;
};

export type ExpectedDelivery = {
  po: PoBrief;
  project: Brief | null;
  vendor: VendorBrief | null;
  deliveryDate: string;
  overdue: boolean;
  partlyReceived: boolean;
  lines: Array<{ description: string; uom: string; orderedQty: string; acceptedQty: string; balanceQty: string }>;
};

export type GrnListItem = {
  id: string;
  code: string;
  status: GrnStatus;
  receiptDate: string;
  deliveryNote: string;
  inspectionStatus: InspectionStatus;
  returnStatus: ReturnStatus;
  hasDiscrepancy: boolean;
  po: PoBrief | null;
  project: Brief | null;
  vendor: VendorBrief | null;
  lineCount: number;
  rejectedQty: string;
  acceptedValue: string;
  billing: GrnBilling;
  createdAt: string;
};

export type GrnLineView = {
  id: string;
  indentLineId: string;
  description: string;
  uom: string;
  orderedQty: string;
  challanQty: string;
  receivedQty: string;
  acceptedQty: string;
  rejectedQty: string;
  shortQty: string;
  rejectionReason: string | null;
  rate: string;
  taxPercent: string;
  billedQty: string;
};

export type GrnDetail = {
  grn: {
    id: string;
    code: string;
    status: GrnStatus;
    receiptDate: string;
    deliveryNote: string;
    deliveryNoteDate: string | null;
    vehicleNo: string | null;
    inspectionStatus: InspectionStatus;
    remarks: string | null;
    returnStatus: ReturnStatus;
    returnRemarks: string | null;
    decisionRemarks: string | null;
    poRevision: number;
    submittedAt: string | null;
    approvedAt: string | null;
    decidedBy: LeadPerson | null;
    createdBy: LeadPerson;
    createdAt: string;
    acceptedValue: string;
  };
  po: PoBrief | null;
  project: Brief | null;
  vendor: VendorBrief | null;
  lines: GrnLineView[];
  billing: { status: GrnBilling; toInvoice: string; invoices: InvoiceRef[] };
  discrepancies: string[];
  discrepanciesArePreview: boolean;
  rules: { overReceiptTolerance: number };
  can: { edit: boolean; submit: boolean; decide: boolean; updateReturn: boolean; cancel: boolean; invoice: boolean; openInvoices: boolean };
  createdByYouAndPending: boolean;
};

export type GrnLineInput = { indentLineId: string; challanQty: string; receivedQty: string; acceptedQty: string; rejectionReason: string | null };

export type GrnInput = {
  poId: string;
  receiptDate: string;
  deliveryNote: string;
  deliveryNoteDate: string | null;
  vehicleNo: string | null;
  inspectionStatus: InspectionStatus;
  remarks: string | null;
  lines: GrnLineInput[];
  submit: boolean;
};

/** How much of a GRN's accepted quantity is on supplier invoices. NONE: nothing accepted yet. */
export type GrnBilling = 'NONE' | 'NOT_INVOICED' | 'PART_INVOICED' | 'INVOICED';
export const GRN_BILLING_LABELS: Record<GrnBilling, string> = { NONE: '—', NOT_INVOICED: 'Not invoiced', PART_INVOICED: 'Part invoiced', INVOICED: 'Invoiced' };

export type PoStepKind =
  | 'PO_RELEASE'
  | 'GRN_SUBMIT'
  | 'GRN_APPROVE'
  | 'INVOICE_CREATE'
  | 'INVOICE_SUBMIT'
  | 'INVOICE_CLEAR'
  | 'INVOICE_VERIFY'
  | 'PAYMENT_REQUEST'
  | 'PAYMENT_APPROVE'
  | 'PAYMENT_RELEASE'
  | 'RECEIVE'
  | 'RETURN';
/** `mine`: the signed-in person is allowed to do it. */
export type PoStep = { kind: PoStepKind; targetId: string; code: string; amount: string | null; mine: boolean };

export type InvoiceRef = { id: string; code: string; invoiceNo: string; status: InvoiceStatus };
export type TrackedGrn = {
  id: string;
  code: string;
  status: GrnStatus;
  receiptDate: string;
  deliveryNote: string;
  returnStatus: ReturnStatus;
  acceptedValue: string;
  toInvoice: string;
  billing: GrnBilling;
  canInvoice: boolean;
  /** Accepted quantity not on an invoice yet. */
  left: Array<{ grnLineId: string; description: string; uom: string; quantity: string; acceptedQty: string }>;
  invoices: InvoiceRef[];
};
/** Payment figures are null for people who only record deliveries. */
export type TrackedInvoice = InvoiceRef & {
  matchStatus: MatchStatus;
  total: string;
  dueDate: string;
  grns: Array<{ id: string; code: string }>;
  paid: string | null;
  outstanding: string | null;
  paymentStatus: InvoicePaymentStatus | null;
  overdue: boolean;
};
/** Goods values include GST at PO rates; invoiceTotal, paid and toPay are the vendor's invoice amounts. */
export type PoTrack = {
  totals: {
    ordered: string;
    received: string;
    toReceive: string;
    invoiced: string;
    toInvoice: string;
    invoiceTotal: string;
    paid: string | null;
    toPay: string | null;
  };
  grns: TrackedGrn[];
  invoices: TrackedInvoice[];
  next: PoStep[];
};
export type TrackedPo = PoTrack & { po: PoBrief; project: Brief | null; vendor: VendorBrief | null; deliveryDate: string; late: boolean };
export type PoTracker = { orders: TrackedPo[]; can: { openInvoices: boolean } };
export type PendingInvoices = {
  groups: Array<{ po: PoBrief; project: Brief | null; vendor: VendorBrief | null; grns: TrackedGrn[]; toInvoice: string }>;
  grnCount: number;
  total: string;
  oneGrnPerInvoice: boolean;
  canInvoice: boolean;
};

export type PoReceipts = PoTrack & {
  po: PoBrief & { projectId: string; vendorId: string; total: string; deliveryDate: string };
  receiptStatus: 'NOT_RECEIVED' | 'PARTIAL' | 'RECEIVED';
  lines: Array<{
    id: string;
    indentLineId: string;
    description: string;
    uom: string;
    orderedQty: string;
    acceptedQty: string;
    pendingQty: string;
    rejectedQty: string;
    balanceQty: string;
    billedQty: string;
    toInvoiceQty: string;
    rate: string;
    taxPercent: string;
  }>;
  can: { receive: boolean; invoice: boolean; openInvoices: boolean };
};

export type MaterialStatus = {
  project: Brief;
  boqVersion: { id: string; versionNumber: number } | null;
  rows: Array<{
    key: string;
    itemNo: number | null;
    description: string;
    uom: string;
    boqQty: string | null;
    orderedQty: string;
    acceptedQty: string;
    pendingQty: string;
    rejectedQty: string;
    toReceiveQty: string;
    boqBalanceQty: string | null;
    nonBoq: boolean;
  }>;
};

// ---------- accounts ----------

export type MatchFinding = { kind: 'RATE' | 'TAX' | 'CHARGES' | 'VALUE' | 'GSTIN'; message: string };

export type InvoiceListItem = {
  id: string;
  code: string;
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  status: InvoiceStatus;
  matchStatus: MatchStatus;
  exceptionApproved: boolean;
  total: string;
  po: PoBrief | null;
  vendor: VendorBrief | null;
  project: Brief | null;
  paid: string;
  outstanding: string;
  paymentStatus: InvoicePaymentStatus;
  overdue: boolean;
  createdAt: string;
};

export type PaymentView = {
  id: string;
  code: string;
  amount: string;
  status: PaymentStatus;
  mode: PaymentMode;
  plannedDate: string;
  paidDate: string | null;
  reference: string | null;
  bankAccount: string | null;
  remarks: string | null;
  decisionRemarks: string | null;
  requestedBy: LeadPerson;
  decidedBy: LeadPerson | null;
  paidBy: LeadPerson | null;
  createdAt: string;
  can: { decide: boolean; pay: boolean; cancel: boolean };
};

export type InvoiceDetail = {
  invoice: {
    id: string;
    code: string;
    invoiceNo: string;
    invoiceDate: string;
    dueDate: string;
    vendorGstin: string | null;
    status: InvoiceStatus;
    matchStatus: MatchStatus;
    subtotal: string;
    taxAmount: string;
    freight: string;
    otherCharges: string;
    total: string;
    remarks: string | null;
    holdReason: string | null;
    accountCode: string | null;
    exceptionBy: LeadPerson | null;
    exceptionAt: string | null;
    exceptionRemarks: string | null;
    verifiedBy: LeadPerson | null;
    verifiedAt: string | null;
    closingRemarks: string | null;
    submittedAt: string | null;
    createdBy: LeadPerson;
    createdAt: string;
    paid: string;
    inProcess: string;
    outstanding: string;
    available: string;
    paymentStatus: InvoicePaymentStatus;
    overdue: boolean;
  };
  po: (PoBrief & { total: string; freight: string; otherCharges: string }) | null;
  vendor: VendorBrief | null;
  project: Brief | null;
  lines: Array<{
    id: string;
    grnLineId: string;
    grn: { id: string; code: string } | null;
    description: string;
    uom: string;
    quantity: string;
    rate: string;
    taxPercent: string;
    amount: string;
    taxAmount: string;
    total: string;
    poRate: string;
    poTaxPercent: string;
    rateAbovePo: boolean;
    taxDiffers: boolean;
  }>;
  findings: MatchFinding[];
  findingsArePreview: boolean;
  payments: PaymentView[];
  rules: { rateTolerance: number; invoiceMultipleGrns: boolean; grnMultipleInvoices: boolean };
  can: {
    edit: boolean;
    submit: boolean;
    decideException: boolean;
    hold: boolean;
    releaseHold: boolean;
    verify: boolean;
    reject: boolean;
    cancel: boolean;
    requestPayment: boolean;
  };
  createdByYouAndException: boolean;
};

export type BillableLine = {
  grnLineId: string;
  grnId: string;
  grnCode: string;
  description: string;
  uom: string;
  acceptedQty: string;
  billedQty: string;
  unbilledQty: string;
  poRate: string;
  poTaxPercent: string;
  grnOnOtherInvoice: boolean;
};

export type Billable = {
  po: PoBrief & { freight: string; otherCharges: string; total: string };
  vendor: VendorBrief | null;
  project: Brief | null;
  chargesBilled: string;
  poCharges: PoCharge[];
  rules: { invoiceMultipleGrns: boolean; grnMultipleInvoices: boolean; rateTolerance: number; creditDays: number };
  lines: BillableLine[];
};

export type InvoiceInput = {
  poId: string;
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string | null;
  vendorGstin: string | null;
  freight: string;
  otherCharges: string;
  remarks: string | null;
  lines: Array<{ grnLineId: string; quantity: string; rate: string; taxPercent: string }>;
  submit: boolean;
};

export type PaymentListItem = {
  id: string;
  code: string;
  amount: string;
  status: PaymentStatus;
  mode: PaymentMode;
  plannedDate: string;
  paidDate: string | null;
  reference: string | null;
  invoice: { id: string; code: string; invoiceNo: string; total: string } | null;
  vendor: VendorBrief | null;
  project: Brief | null;
  requestedBy: LeadPerson;
  decidedBy: LeadPerson | null;
  can: { decide: boolean; pay: boolean };
  createdAt: string;
};

export type AccountsSummary = {
  invoices: Partial<Record<InvoiceStatus, number>>;
  payments: Partial<Record<PaymentStatus, number>>;
  matchExceptions: number;
  toVerify: number;
  paymentsAwaitingMyApproval: number;
  paymentsToRelease: number;
  outstanding: string;
  overdue: string;
  dueThisWeek: string;
  vendorBalances: Array<{ vendor: VendorBrief; invoices: number; outstanding: string; overdue: string }>;
  can: { registerInvoice: boolean };
};

export type ProjectCosts = {
  projects: Array<{
    project: Brief;
    committed: string;
    received: string;
    invoiced: string;
    verified: string;
    paid: string;
    outstanding: string;
    toInvoice: string;
  }>;
  totals: { committed: string; received: string; invoiced: string; verified: string; paid: string; outstanding: string; toInvoice: string };
};
