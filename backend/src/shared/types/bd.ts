export const FOLLOW_UP_METHODS = ['CALL', 'MEETING', 'SITE_VISIT', 'EMAIL', 'WHATSAPP', 'VIDEO_CALL', 'OTHER'] as const;
export type FollowUpMethod = (typeof FOLLOW_UP_METHODS)[number];

export const OPPORTUNITY_STAGES = ['QUALIFICATION', 'NEEDS_ANALYSIS', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'] as const;
export type OpportunityStage = (typeof OPPORTUNITY_STAGES)[number];
export const OPEN_OPPORTUNITY_STAGES: readonly OpportunityStage[] = ['QUALIFICATION', 'NEEDS_ANALYSIS', 'PROPOSAL', 'NEGOTIATION'];

export const TENDER_STATUSES = ['DRAFT', 'SUBMITTED', 'CLARIFICATION', 'NEGOTIATION', 'WON', 'LOST'] as const;
export type TenderStatus = (typeof TENDER_STATUSES)[number];
export const OPEN_TENDER_STATUSES: readonly TenderStatus[] = ['DRAFT', 'SUBMITTED', 'CLARIFICATION', 'NEGOTIATION'];

export const QUOTATION_STATUSES = ['DRAFT', 'SUBMITTED'] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];

export const WORK_PACKAGES = ['INTERIOR', 'MEP', 'HVAC'] as const;
export type WorkPackage = (typeof WORK_PACKAGES)[number];

export type FollowUpRecord = {
  id: string;
  tenantId: string;
  leadId: string;
  opportunityId: string | null;
  followUpAt: Date;
  method: FollowUpMethod;
  summary: string;
  nextAction: string | null;
  nextFollowUpDate: string | null;
  ownerUserId: string;
  createdById: string;
  createdAt: Date;
};

export type OpportunityFields = {
  title: string;
  stage: OpportunityStage;
  estimatedValue: string | null;
  probability: number;
  expectedClosureDate: string | null;
  competition: string | null;
  notes: string | null;
  lossReason: string | null;
  closureNotes: string | null;
  closedAt: Date | null;
  ownerUserId: string;
  updatedById: string;
};

export type OpportunityRecord = OpportunityFields & {
  id: string;
  tenantId: string;
  leadId: string;
  code: string;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
};

export type OpportunityListQuery = {
  q: string | null;
  stage: OpportunityStage | null;
  ownerUserId: string | null;
  leadId: string | null;
  page: number;
  pageSize: number;
};

export type TenderFields = {
  title: string;
  clientReference: string | null;
  receivedDate: string;
  submissionDueDate: string | null;
  hasInterior: boolean;
  hasMep: boolean;
  hasHvac: boolean;
  status: TenderStatus;
  clarifications: string | null;
  negotiationNotes: string | null;
  exclusions: string | null;
  validityDays: number | null;
  taxNotes: string | null;
  lossReason: string | null;
  closureNotes: string | null;
  outcomeAt: Date | null;
  outcomeById: string | null;
  ownerUserId: string;
  updatedById: string;
};

export type TenderRecord = TenderFields & {
  id: string;
  tenantId: string;
  opportunityId: string;
  leadId: string;
  code: string;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
};

export type TenderListQuery = {
  q: string | null;
  status: TenderStatus | null;
  ownerUserId: string | null;
  opportunityId: string | null;
  page: number;
  pageSize: number;
};

export type QuotationLineRecord = {
  id: string;
  sortOrder: number;
  package: WorkPackage;
  description: string;
  uom: string;
  quantity: string;
  rate: string;
  amount: string;
  assumptions: string | null;
};

export type QuotationLineDraft = Omit<QuotationLineRecord, 'id'>;

export type QuotationContent = {
  quotationDate: string;
  changeSummary: string | null;
  taxPercent: string;
  subtotal: string;
  taxAmount: string;
  total: string;
  lines: QuotationLineDraft[];
};

export type QuotationRecord = Omit<QuotationContent, 'lines'> & {
  id: string;
  tenantId: string;
  tenderId: string;
  versionNumber: number;
  isFinal: boolean;
  status: QuotationStatus;
  submittedAt: Date | null;
  submittedById: string | null;
  authorId: string;
  createdAt: Date;
  updatedAt: Date;
  lines: QuotationLineRecord[];
};
