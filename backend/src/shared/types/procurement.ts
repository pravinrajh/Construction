export const RFQ_STATUSES = ['DRAFT', 'ISSUED', 'AWARDED', 'CANCELLED'] as const;
export type RfqStatus = (typeof RFQ_STATUSES)[number];
export type RfqVendorStatus = 'INVITED' | 'QUOTED' | 'DECLINED';
export const PO_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'RELEASED', 'CANCELLED'] as const;
export type PoStatus = (typeof PO_STATUSES)[number];

export type RfqStateFields = {
  status: RfqStatus;
  issuedAt: Date | null;
  awardedAt: Date | null;
  notes: string | null;
};

export type RfqRecord = RfqStateFields & {
  id: string;
  tenantId: string;
  projectId: string;
  code: string;
  title: string;
  dueDate: string;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
};

export type RfqLineDraft = {
  sortOrder: number;
  indentLineId: string;
  indentId: string;
  boqItemId: string | null;
  materialId: string;
  description: string;
  uom: string;
  quantity: string;
  boqRate: string;
};

export type RfqLineRecord = RfqLineDraft & {
  id: string;
  rfqId: string;
  awardedVendorId: string | null;
  justification: string | null;
};

export type RfqVendorFields = {
  status: RfqVendorStatus;
  quoteRef: string | null;
  quoteDate: string | null;
  freight: string;
  otherCharges: string;
  deliveryDays: number | null;
  paymentTerms: string | null;
  validityDays: number | null;
  remarks: string | null;
};

export type RfqVendorRecord = RfqVendorFields & { id: string; rfqId: string; vendorId: string };

export type RfqQuoteDraft = {
  rfqLineId: string;
  rate: string;
  taxPercent: string;
  amount: string;
  taxAmount: string;
  total: string;
};

export type RfqQuoteRecord = RfqQuoteDraft & { id: string; rfqVendorId: string };

export type RfqListQuery = {
  q: string | null;
  status: RfqStatus | null;
  projectId: string | null;
  page: number;
  pageSize: number;
};

/** An RFQ line together with its RFQ's status, used to find indent lines already out for quotation. */
export type RfqLineUse = { rfqId: string; rfqCode: string; rfqStatus: RfqStatus; indentLineId: string };

export type PoFields = {
  deliveryLocation: string;
  deliveryDate: string;
  paymentTerms: string | null;
  otherTerms: string | null;
  freight: string;
  otherCharges: string;
};

export type PoStateFields = {
  status: PoStatus;
  revision: number;
  subtotal: string;
  taxAmount: string;
  total: string;
  round: number;
  rulesSnapshot: string | null;
  revisionReason: string | null;
  closingRemarks: string | null;
  submittedAt: Date | null;
  approvedAt: Date | null;
  releasedAt: Date | null;
  releasedById: string | null;
};

export type PurchaseOrderRecord = PoFields &
  PoStateFields & {
    id: string;
    tenantId: string;
    projectId: string;
    rfqId: string | null;
    /** Why there was no RFQ. Null when an RFQ was awarded. */
    directReason: string | null;
    vendorId: string;
    code: string;
    createdById: string;
    createdAt: Date;
    updatedAt: Date;
  };

export type PoLineDraft = {
  sortOrder: number;
  indentLineId: string;
  indentId: string;
  rfqLineId: string | null;
  boqItemId: string | null;
  materialId: string;
  description: string;
  uom: string;
  quantity: string;
  rate: string;
  taxPercent: string;
  amount: string;
  taxAmount: string;
  total: string;
  boqRate: string;
};

export type PoLineRecord = PoLineDraft & { id: string; poId: string };

export type PoRevisionRecord = {
  id: string;
  poId: string;
  revision: number;
  snapshot: string;
  reason: string;
  createdById: string;
  createdAt: Date;
};

export type PoListQuery = {
  q: string | null;
  status: PoStatus | null;
  projectId: string | null;
  vendorId: string | null;
  rfqId: string | null;
  page: number;
  pageSize: number;
};

/** Quantity of an indent line on a purchase order that is not cancelled. */
export type OrderedLine = { poId: string; poStatus: PoStatus; indentLineId: string; quantity: string };

/** Company settings that drive purchase order approval (delegation of authority). */
export const PO_SETTINGS = {
  approverLimit: 'po_approver_limit',
  mdLimit: 'po_md_limit',
  direct: 'po_direct_allowed',
} as const;
