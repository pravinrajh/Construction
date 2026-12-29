export const INDENT_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type IndentStatus = (typeof INDENT_STATUSES)[number];
export type IndentLineClass = 'WITHIN_BOQ' | 'EXCESS_QUANTITY' | 'NON_BOQ';
export type VarianceFlag = 'NONE' | 'ABOVE_THRESHOLD' | 'MAJOR';

export const APPROVAL_STAGES = ['PROJECT_MANAGER', 'PROJECT_HEAD', 'DIRECTOR', 'MD', 'PURCHASE_APPROVER'] as const;
export type ApprovalStage = (typeof APPROVAL_STAGES)[number];
export type ApprovalStepStatus = 'WAITING' | 'PENDING' | 'APPROVED' | 'SENT_BACK' | 'REJECTED' | 'CANCELLED';

export type IndentFields = {
  requiredBy: string;
  deliveryLocation: string;
  purpose: string;
};

export type IndentStateFields = {
  status: IndentStatus;
  estimatedValue: string;
  varianceFlag: VarianceFlag;
  hasNonBoq: boolean;
  projectVariancePct: string | null;
  maxLineVariancePct: string | null;
  rulesSnapshot: string | null;
  round: number;
  submittedAt: Date | null;
  decidedAt: Date | null;
  closingRemarks: string | null;
  /** Purchase team review after approval (Phase 5). */
  procurementStatus: ProcurementReviewStatus;
  procurementRemarks: string | null;
  procurementById: string | null;
  procurementAt: Date | null;
};

export const PROCUREMENT_REVIEW_STATUSES = ['NONE', 'PENDING', 'ACCEPTED', 'SENT_BACK', 'REJECTED'] as const;
export type ProcurementReviewStatus = (typeof PROCUREMENT_REVIEW_STATUSES)[number];

export type IndentRecord = IndentFields &
  IndentStateFields & {
    id: string;
    tenantId: string;
    projectId: string;
    code: string;
    raisedById: string;
    createdAt: Date;
    updatedAt: Date;
  };

export type IndentLineDraft = {
  sortOrder: number;
  boqItemId: string | null;
  materialId: string;
  description: string;
  uom: string;
  quantity: string;
  rate: string;
  amount: string;
  remarks: string | null;
  classification: IndentLineClass;
  boqQuantity: string | null;
  priorQuantity: string;
  openQuantity: string;
  excessQuantity: string;
  excessPercent: string | null;
};

export type IndentLineRecord = IndentLineDraft & { id: string; indentId: string };

export type IndentListQuery = {
  q: string | null;
  status: IndentStatus | null;
  projectId: string | null;
  /** When set, only indents of these projects. */
  projectIds: readonly string[] | null;
  procurementStatus?: ProcurementReviewStatus | null;
  page: number;
  pageSize: number;
};

/** Line of an indent in a given status, used to compute consumption against the BOQ. */
export type CommittedLine = {
  indentId: string;
  indentStatus: IndentStatus;
  boqItemId: string | null;
  quantity: string;
  amount: string;
};

export type ApprovalStepRecord = {
  id: string;
  tenantId: string;
  entityType: string;
  entityId: string;
  round: number;
  sequence: number;
  stage: ApprovalStage;
  status: ApprovalStepStatus;
  reason: string;
  decidedById: string | null;
  decidedAt: Date | null;
  remarks: string | null;
  createdAt: Date;
};

/** Company settings that drive indent approval. Every one has a default; see indent-rules.ts. */
export const INDENT_SETTINGS = {
  threshold: 'indent_variance_threshold',
  basis: 'indent_variance_basis',
  major: 'indent_major_threshold',
  headApproval: 'indent_ph_approval',
  managementOrder: 'indent_management_order',
} as const;
