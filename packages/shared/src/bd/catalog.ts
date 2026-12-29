export const FOLLOW_UP_METHODS = ['CALL', 'MEETING', 'SITE_VISIT', 'EMAIL', 'WHATSAPP', 'VIDEO_CALL', 'OTHER'] as const;
export type FollowUpMethod = (typeof FOLLOW_UP_METHODS)[number];
export const FOLLOW_UP_METHOD_LABELS: Record<FollowUpMethod, string> = {
  CALL: 'Phone call',
  MEETING: 'Meeting',
  SITE_VISIT: 'Site visit',
  EMAIL: 'Email',
  WHATSAPP: 'WhatsApp',
  VIDEO_CALL: 'Video call',
  OTHER: 'Other',
};

export const OPPORTUNITY_STAGES = ['QUALIFICATION', 'NEEDS_ANALYSIS', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'] as const;
export type OpportunityStage = (typeof OPPORTUNITY_STAGES)[number];
export const OPEN_OPPORTUNITY_STAGES = ['QUALIFICATION', 'NEEDS_ANALYSIS', 'PROPOSAL', 'NEGOTIATION'] as const;
export const OPPORTUNITY_STAGE_LABELS: Record<OpportunityStage, string> = {
  QUALIFICATION: 'Qualification',
  NEEDS_ANALYSIS: 'Needs analysis',
  PROPOSAL: 'Proposal',
  NEGOTIATION: 'Negotiation',
  WON: 'WIN',
  LOST: 'LOSS',
};

export const TENDER_STATUSES = ['DRAFT', 'SUBMITTED', 'CLARIFICATION', 'NEGOTIATION', 'WON', 'LOST'] as const;
export type TenderStatus = (typeof TENDER_STATUSES)[number];
export const OPEN_TENDER_STATUSES = ['DRAFT', 'SUBMITTED', 'CLARIFICATION', 'NEGOTIATION'] as const;
export const TENDER_STATUS_LABELS: Record<TenderStatus, string> = {
  DRAFT: 'In preparation',
  SUBMITTED: 'Submitted',
  CLARIFICATION: 'Clarification',
  NEGOTIATION: 'Negotiation',
  WON: 'WIN',
  LOST: 'LOSS',
};

export const WORK_PACKAGES = ['INTERIOR', 'MEP', 'HVAC'] as const;
export type WorkPackage = (typeof WORK_PACKAGES)[number];
export const WORK_PACKAGE_LABELS: Record<WorkPackage, string> = {
  INTERIOR: 'Interior',
  MEP: 'MEP',
  HVAC: 'HVAC',
};

export type QuotationStatus = 'DRAFT' | 'SUBMITTED';
