import type { WorkPackage } from '../bd/catalog.js';
import type { LeadPerson } from '../leads/types.js';
import type { ProcurementReviewStatus } from '../procurement/types.js';

export const INDENT_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type IndentStatus = (typeof INDENT_STATUSES)[number];
export const INDENT_STATUS_LABELS: Record<IndentStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'In approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};
export type IndentLineClass = 'WITHIN_BOQ' | 'EXCESS_QUANTITY' | 'NON_BOQ';
export const INDENT_LINE_CLASS_LABELS: Record<IndentLineClass, string> = {
  WITHIN_BOQ: 'Within BOQ',
  EXCESS_QUANTITY: 'Excess over BOQ',
  NON_BOQ: 'Non-BOQ item',
};
export type VarianceFlag = 'NONE' | 'ABOVE_THRESHOLD' | 'MAJOR';
export const VARIANCE_FLAG_LABELS: Record<VarianceFlag, string> = {
  NONE: 'Within tolerance',
  ABOVE_THRESHOLD: 'Above threshold',
  MAJOR: 'Major exception',
};
export type ApprovalStage = 'PROJECT_MANAGER' | 'PROJECT_HEAD' | 'DIRECTOR' | 'MD' | 'PURCHASE_APPROVER';
export type ApprovalStepStatus = 'WAITING' | 'PENDING' | 'APPROVED' | 'SENT_BACK' | 'REJECTED' | 'CANCELLED';

export type IndentRules = {
  threshold: number;
  basis: 'LINE' | 'PROJECT';
  major: number;
  headApproval: 'ALWAYS' | 'EXCEPTION_ONLY';
  managementOrder: 'SEQUENTIAL' | 'EITHER';
};

export type IndentListItem = {
  id: string;
  code: string;
  status: IndentStatus;
  project: { id: string; code: string; name: string } | null;
  requiredBy: string;
  purpose: string;
  estimatedValue: string;
  varianceFlag: VarianceFlag;
  hasNonBoq: boolean;
  waitingFor: string | null;
  procurementStatus: ProcurementReviewStatus;
  raisedBy: LeadPerson;
  createdAt: string;
};

export type IndentLineView = {
  boqItemId: string | null;
  itemNo: number | null;
  material: { id: string; code: string } | null;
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
  balanceAfter: string | null;
  excessQuantity: string;
  excessPercent: string | null;
};

export type IndentDetail = {
  indent: {
    id: string;
    code: string;
    status: IndentStatus;
    requiredBy: string;
    deliveryLocation: string;
    purpose: string;
    estimatedValue: string;
    varianceFlag: VarianceFlag;
    hasNonBoq: boolean;
    projectVariancePct: string | null;
    maxLineVariancePct: string | null;
    round: number;
    submittedAt: string | null;
    decidedAt: string | null;
    closingRemarks: string | null;
    procurementStatus: ProcurementReviewStatus;
    procurementRemarks: string | null;
    procurementAt: string | null;
    raisedBy: LeadPerson;
    createdAt: string;
    updatedAt: string;
  };
  project: { id: string; code: string; name: string; status: string };
  rules: IndentRules;
  lines: IndentLineView[];
  check: {
    warnings: string[];
    consumptionPct: number | null;
    route: Array<{ stage: ApprovalStage; label: string; reason: string }>;
    error: string | null;
  };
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
  can: { edit: boolean; submit: boolean; decide: boolean; cancel: boolean };
  raisedByYouAndPending: boolean;
};

export type IndentOptions = {
  project: { id: string; code: string; name: string; status: string };
  boq: { id: string; label: string; totalValue: string } | null;
  items: Array<{
    boqItemId: string;
    itemNo: number;
    package: WorkPackage;
    material: { id: string; code: string } | null;
    description: string;
    uom: string;
    rate: string;
    boqQuantity: string;
    approvedQuantity: string;
    pendingQuantity: string;
    balance: string;
  }>;
  rules: IndentRules;
  canRaise: boolean;
};

export type IndentApprovalItem = {
  id: string;
  code: string;
  project: { id: string; code: string } | null;
  estimatedValue: string;
  varianceFlag: VarianceFlag;
  stage: ApprovalStage;
  stageLabel: string;
  reason: string;
  waitingSince: string;
};

export type IndentSummary = {
  byStatus: Partial<Record<IndentStatus, number>>;
  awaitingMyApproval: number;
  rules: IndentRules;
};

export type IndentLineInput = { boqItemId: string | null; materialId: string | null; quantity: string; rate: string | null; remarks: string | null };
export type IndentInput = { projectId: string; requiredBy: string; deliveryLocation: string; purpose: string; lines: IndentLineInput[] };
