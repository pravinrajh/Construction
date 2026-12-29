export const LEAD_STATUSES = [
  'NEW',
  'ASSIGNED',
  'CONTACTED',
  'QUALIFIED',
  'UNQUALIFIED',
  'ON_HOLD',
  'CONVERTED',
  'WON',
  'LOST',
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  NEW: 'New',
  ASSIGNED: 'Assigned',
  CONTACTED: 'Contacted',
  QUALIFIED: 'Qualified',
  UNQUALIFIED: 'Unqualified',
  ON_HOLD: 'On Hold',
  CONVERTED: 'Converted',
  WON: 'Won',
  LOST: 'Lost',
};

export const ACTIVE_LEAD_STATUSES = ['ASSIGNED', 'CONTACTED', 'QUALIFIED', 'ON_HOLD'] as const;

export const LEAD_SOURCES = [
  'WEBSITE',
  'REFERRAL',
  'COLD_CALL',
  'EMAIL',
  'EXHIBITION',
  'EXISTING_CLIENT',
  'TENDER',
  'OTHER',
] as const;

export type LeadSource = (typeof LEAD_SOURCES)[number];

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  WEBSITE: 'Website',
  REFERRAL: 'Referral',
  COLD_CALL: 'Cold call',
  EMAIL: 'Email',
  EXHIBITION: 'Exhibition',
  EXISTING_CLIENT: 'Existing client',
  TENDER: 'Tender',
  OTHER: 'Other',
};

export const PROJECT_TYPES = [
  'COMMERCIAL',
  'RESIDENTIAL',
  'INDUSTRIAL',
  'HEALTHCARE',
  'HOSPITALITY',
  'INSTITUTIONAL',
  'OTHER',
] as const;

export type ProjectType = (typeof PROJECT_TYPES)[number];

export const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  COMMERCIAL: 'Commercial',
  RESIDENTIAL: 'Residential',
  INDUSTRIAL: 'Industrial',
  HEALTHCARE: 'Healthcare',
  HOSPITALITY: 'Hospitality',
  INSTITUTIONAL: 'Institutional',
  OTHER: 'Other',
};

export const LEAD_SORT_FIELDS = [
  'code',
  'leadDate',
  'companyName',
  'projectName',
  'expectedValue',
  'status',
  'nextFollowUpDate',
  'createdAt',
] as const;

export type LeadSortField = (typeof LEAD_SORT_FIELDS)[number];
