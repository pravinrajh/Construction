/** Phase 6: goods received notes, supplier invoices and payment releases. */

export const GRN_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type GrnStatus = (typeof GRN_STATUSES)[number];
export const INSPECTION_STATUSES = ['PENDING', 'PASSED', 'PARTIAL', 'FAILED'] as const;
export type InspectionStatus = (typeof INSPECTION_STATUSES)[number];
export const RETURN_STATUSES = ['NONE', 'PENDING', 'RETURNED', 'REPLACED'] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export const INVOICE_STATUSES = ['DRAFT', 'SUBMITTED', 'ON_HOLD', 'VERIFIED', 'REJECTED', 'CANCELLED'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export const MATCH_STATUSES = ['PENDING', 'MATCHED', 'MISMATCH'] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export const PAYMENT_STATUSES = ['REQUESTED', 'APPROVED', 'PAID', 'REJECTED', 'CANCELLED'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export const PAYMENT_MODES = ['NEFT', 'RTGS', 'IMPS', 'CHEQUE', 'UPI', 'CASH', 'OTHER'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

// ---------- GRN ----------

export type GrnFields = {
  receiptDate: string;
  deliveryNote: string;
  deliveryNoteDate: string | null;
  vehicleNo: string | null;
  inspectionStatus: InspectionStatus;
  remarks: string | null;
};

export type GrnStateFields = {
  status: GrnStatus;
  discrepancy: string | null;
  returnStatus: ReturnStatus;
  returnRemarks: string | null;
  decisionRemarks: string | null;
  submittedAt: Date | null;
  approvedAt: Date | null;
  decidedById: string | null;
};

export type GrnRecord = GrnFields &
  GrnStateFields & {
    id: string;
    tenantId: string;
    projectId: string;
    poId: string;
    poRevision: number;
    vendorId: string;
    code: string;
    createdById: string;
    createdAt: Date;
    updatedAt: Date;
  };

export type GrnLineDraft = {
  sortOrder: number;
  indentLineId: string;
  boqItemId: string | null;
  materialId: string;
  description: string;
  uom: string;
  orderedQty: string;
  challanQty: string;
  receivedQty: string;
  acceptedQty: string;
  rejectedQty: string;
  rate: string;
  taxPercent: string;
  rejectionReason: string | null;
};

export type GrnLineRecord = GrnLineDraft & { id: string; grnId: string };

export type GrnListQuery = {
  q: string | null;
  status: GrnStatus | null;
  projectId: string | null;
  projectIds: readonly string[] | null;
  poId: string | null;
  page: number;
  pageSize: number;
};

/** A GRN line with its GRN's status and PO, used to total received quantities. */
export type ReceivedLine = {
  grnId: string;
  grnStatus: GrnStatus;
  poId: string;
  grnLineId: string;
  indentLineId: string;
  receivedQty: string;
  acceptedQty: string;
  rejectedQty: string;
};

// ---------- invoices ----------

export type InvoiceFields = {
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  vendorGstin: string | null;
  freight: string;
  otherCharges: string;
  remarks: string | null;
};

export type InvoiceStateFields = {
  status: InvoiceStatus;
  subtotal: string;
  taxAmount: string;
  total: string;
  matchStatus: MatchStatus;
  /** JSON array of match findings. */
  matchNotes: string | null;
  exceptionById: string | null;
  exceptionAt: Date | null;
  exceptionRemarks: string | null;
  holdReason: string | null;
  accountCode: string | null;
  verifiedById: string | null;
  verifiedAt: Date | null;
  closingRemarks: string | null;
  submittedAt: Date | null;
};

export type InvoiceRecord = InvoiceFields &
  InvoiceStateFields & {
    id: string;
    tenantId: string;
    projectId: string;
    poId: string;
    vendorId: string;
    code: string;
    createdById: string;
    createdAt: Date;
    updatedAt: Date;
  };

export type InvoiceLineDraft = {
  sortOrder: number;
  grnId: string;
  grnLineId: string;
  indentLineId: string;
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
};

export type InvoiceLineRecord = InvoiceLineDraft & { id: string; invoiceId: string };

export type InvoiceListQuery = {
  q: string | null;
  status: InvoiceStatus | null;
  matchStatus: MatchStatus | null;
  projectId: string | null;
  poId: string | null;
  vendorId: string | null;
  page: number;
  pageSize: number;
};

/** Quantity of a GRN line billed on an invoice, with the invoice's status. */
export type BilledLine = { invoiceId: string; invoiceStatus: InvoiceStatus; grnId: string; grnLineId: string; quantity: string };

// ---------- payments ----------

export type PaymentFields = {
  amount: string;
  mode: PaymentMode;
  plannedDate: string;
  bankAccount: string | null;
  remarks: string | null;
};

export type PaymentStateFields = {
  status: PaymentStatus;
  reference: string | null;
  paidDate: string | null;
  decisionRemarks: string | null;
  decidedById: string | null;
  decidedAt: Date | null;
  paidById: string | null;
  paidAt: Date | null;
};

export type PaymentRecord = PaymentFields &
  PaymentStateFields & {
    id: string;
    tenantId: string;
    invoiceId: string;
    projectId: string;
    vendorId: string;
    code: string;
    createdById: string;
    createdAt: Date;
    updatedAt: Date;
  };

export type PaymentListQuery = {
  q: string | null;
  status: PaymentStatus | null;
  projectId: string | null;
  vendorId: string | null;
  invoiceId: string | null;
  page: number;
  pageSize: number;
};

/** Company settings for receipts and invoice matching. Unsigned BRD items, with defaults. */
export const RECEIPT_SETTINGS = {
  /** Accepted quantity may exceed the PO quantity by up to this % (flagged). Default 0. */
  overReceiptTolerance: 'grn_over_receipt_tolerance',
  /** Invoice rate may exceed the PO rate by up to this % before it is a mismatch. Default 0. */
  invoiceRateTolerance: 'invoice_rate_tolerance',
  /** "false" limits an invoice to a single GRN. Default true. */
  invoiceMultipleGrns: 'invoice_multiple_grns',
  /** "false" stops one GRN from being billed across several invoices. Default true. */
  grnMultipleInvoices: 'grn_multiple_invoices',
  /** Default days from invoice date to due date. Default 30. */
  invoiceCreditDays: 'invoice_credit_days',
} as const;
