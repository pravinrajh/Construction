import type { LeadPerson } from '../leads/types.js';
import type { LeadStatus } from '../leads/catalog.js';
import type { FollowUpMethod, OpportunityStage, QuotationStatus, TenderStatus, WorkPackage } from './catalog.js';

export type LeadBrief = {
  id: string;
  code: string;
  companyName: string;
  contactPerson: string;
  projectName: string;
  status: LeadStatus;
};

export type OpportunityBrief = { id: string; code: string; title: string; stage: OpportunityStage };

export type FollowUpView = {
  id: string;
  leadId: string;
  opportunityId: string | null;
  opportunityCode: string | null;
  followUpAt: string;
  method: FollowUpMethod;
  summary: string;
  nextAction: string | null;
  nextFollowUpDate: string | null;
  owner: LeadPerson;
  createdBy: LeadPerson;
  createdAt: string;
};

export type FollowUpFormValues = {
  followUpAt: string;
  method: FollowUpMethod;
  summary: string;
  nextAction: string | null;
  nextFollowUpDate: string | null;
  opportunityId: string | null;
  ownerUserId: string | null;
};

export type FollowUpBucket = 'overdue' | 'today' | 'upcoming';

export type FollowUpQueueItem = {
  leadId: string;
  leadCode: string;
  companyName: string;
  contactPerson: string;
  mobile: string | null;
  email: string | null;
  projectName: string;
  status: LeadStatus;
  owner: LeadPerson;
  nextFollowUpDate: string;
  bucket: FollowUpBucket;
  daysOverdue: number;
};

export type FollowUpQueue = {
  today: string;
  upcomingWindowDays: number;
  counts: Record<FollowUpBucket, number>;
  items: FollowUpQueueItem[];
};

export type OpportunityView = {
  id: string;
  code: string;
  title: string;
  stage: OpportunityStage;
  estimatedValue: string | null;
  probability: number;
  weightedValue: string | null;
  expectedClosureDate: string | null;
  competition: string | null;
  notes: string | null;
  lossReason: string | null;
  closureNotes: string | null;
  closedAt: string | null;
  lead: LeadBrief | null;
  owner: LeadPerson;
  createdBy: LeadPerson;
  updatedBy: LeadPerson;
  createdAt: string;
  updatedAt: string;
};

export type ActivityEntry = {
  id: string;
  action: string;
  metadata: Record<string, string>;
  createdAt: string;
  actorName: string | null;
};

export type OpportunityDetail = {
  opportunity: OpportunityView;
  tenders: Array<{
    id: string;
    code: string;
    title: string;
    status: TenderStatus;
    submissionDueDate: string | null;
    latestQuotation: { label: string; total: string; status: QuotationStatus } | null;
  }>;
  followUps: FollowUpView[];
  activity: ActivityEntry[];
};

export type OpportunitySummary = {
  total: number;
  open: number;
  won: number;
  lost: number;
  winRate: number | null;
  pipelineValue: string;
  weightedValue: string;
  wonValue: string;
  byStage: Partial<Record<OpportunityStage, { count: number; value: string }>>;
};

export type TenderView = {
  id: string;
  code: string;
  title: string;
  clientReference: string | null;
  receivedDate: string;
  submissionDueDate: string | null;
  packages: WorkPackage[];
  status: TenderStatus;
  clarifications: string | null;
  negotiationNotes: string | null;
  exclusions: string | null;
  validityDays: number | null;
  taxNotes: string | null;
  lossReason: string | null;
  closureNotes: string | null;
  outcomeAt: string | null;
  outcomeBy: LeadPerson | null;
  lead: LeadBrief | null;
  opportunity: OpportunityBrief | null;
  latestQuotation: { id: string; label: string; status: QuotationStatus; total: string } | null;
  owner: LeadPerson;
  createdBy: LeadPerson;
  updatedBy: LeadPerson;
  createdAt: string;
  updatedAt: string;
};

export type QuotationLine = {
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

export type QuotationLineInput = {
  package: WorkPackage;
  description: string;
  uom: string;
  quantity: string;
  rate: string;
  assumptions: string | null;
};

export type QuotationView = {
  id: string;
  tenderId: string;
  versionNumber: number;
  label: string;
  isFinal: boolean;
  status: QuotationStatus;
  quotationDate: string;
  changeSummary: string | null;
  taxPercent: string;
  subtotal: string;
  taxAmount: string;
  total: string;
  packageTotals: Array<{ package: WorkPackage; amount: string; lineCount: number }>;
  changeFromPrevious: { previousLabel: string; totalDelta: string } | null;
  author: LeadPerson;
  submittedBy: LeadPerson | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  lines: QuotationLine[];
};

export type QuotationFormValues = {
  isFinal: boolean;
  quotationDate: string;
  changeSummary: string | null;
  taxPercent: string;
  lines?: QuotationLineInput[];
};

export type TenderDetail = {
  tender: TenderView;
  quotations: QuotationView[];
  activity: ActivityEntry[];
};

export type TenderSummary = {
  total: number;
  byStatus: Partial<Record<TenderStatus, number>>;
  open: number;
  pendingDecision: number;
  won: number;
  lost: number;
};

export type TenderFormValues = {
  title: string;
  clientReference: string | null;
  receivedDate: string;
  submissionDueDate: string | null;
  packages: WorkPackage[];
  exclusions: string | null;
  validityDays: number | null;
  taxNotes: string | null;
  ownerUserId: string | null;
};

export type TenderUpdateValues = Omit<TenderFormValues, 'ownerUserId'> & {
  ownerUserId: string;
  status: 'DRAFT' | 'SUBMITTED' | 'CLARIFICATION' | 'NEGOTIATION';
  clarifications: string | null;
  negotiationNotes: string | null;
};

export type TenderOutcomeValues = {
  outcome: 'WIN' | 'LOSS';
  lossReason: string | null;
  closureNotes: string;
};

export type Paged<T, K extends string> = { [key in K]: T[] } & { page: number; pageSize: number; total: number };
