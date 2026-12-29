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

export const ACTIVE_LEAD_STATUSES: readonly LeadStatus[] = ['ASSIGNED', 'CONTACTED', 'QUALIFIED', 'ON_HOLD'];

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

export type LeadDraft = {
  title: string;
  source: LeadSource;
  leadDate: string;
  ownerUserId: string;
  companyName: string;
  companyNameKey: string;
  contactPerson: string;
  designation: string | null;
  email: string | null;
  emailKey: string | null;
  mobile: string | null;
  mobileKey: string | null;
  alternateNumber: string | null;
  projectName: string;
  projectNameKey: string;
  projectLocation: string | null;
  city: string | null;
  state: string | null;
  projectType: ProjectType;
  interiorScope: string | null;
  mepScope: string | null;
  hvacScope: string | null;
  expectedValue: string | null;
  scopeDescription: string | null;
  expectedClosureDate: string | null;
  nextFollowUpDate: string | null;
  remarks: string | null;
};

export type LeadRecord = LeadDraft & {
  id: string;
  tenantId: string;
  code: string;
  status: LeadStatus;
  archivedAt: Date | null;
  archivedById: string | null;
  createdById: string;
  updatedById: string;
  createdAt: Date;
  updatedAt: Date;
};

export type LeadListQuery = {
  q: string | null;
  status: LeadStatus | null;
  source: LeadSource | null;
  ownerUserId: string | null;
  leadDateFrom: string | null;
  leadDateTo: string | null;
  followUpDate: string | null;
  includeArchived: boolean;
  page: number;
  pageSize: number;
  sortBy: LeadSortField;
  sortDir: 'asc' | 'desc';
};

export type DuplicateKeys = {
  companyNameKey: string;
  emailKey: string | null;
  mobileKey: string | null;
  projectNameKey: string;
};

export type LeadStatusEvent = {
  id: string;
  tenantId: string;
  leadId: string;
  fromStatus: LeadStatus | null;
  toStatus: LeadStatus;
  remarks: string | null;
  changedById: string;
  createdAt: Date;
};

export type LeadDocumentRecord = {
  id: string;
  tenantId: string;
  leadId: string;
  fileName: string;
  storedName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  uploadedById: string;
  createdAt: Date;
};

export type LeadOwnerRow = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
};

export type AuditEntry = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorUserId: string | null;
  metadata: Record<string, string>;
  createdAt: Date;
};
