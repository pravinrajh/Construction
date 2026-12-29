import type { WorkPackage } from './bd.js';

export const PROJECT_STATUSES = [
  'DRAFT',
  'PENDING_PM_APPROVAL',
  'PENDING_PH_APPROVAL',
  'ACTIVE',
  'ON_HOLD',
  'COMPLETED',
  'CLOSED',
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_ROLES = ['PROJECT_HEAD', 'PROJECT_MANAGER', 'SITE_ENGINEER'] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

export type ProjectApprovalStage = 'PROJECT_MANAGER' | 'PROJECT_HEAD';
export type ApprovalDecision = 'APPROVED' | 'SENT_BACK';

export const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
export const RISK_STATUSES = ['OPEN', 'MITIGATED', 'CLOSED'] as const;
export type RiskStatus = (typeof RISK_STATUSES)[number];

/** Company setting `project_setup_approval`. */
export const SETUP_APPROVAL_ROUTES = ['PM_THEN_PH', 'PM_ONLY', 'NONE'] as const;
export type SetupApprovalRoute = (typeof SETUP_APPROVAL_ROUTES)[number];
export const SETUP_APPROVAL_SETTING = 'project_setup_approval';

export type ProjectFields = {
  name: string;
  clientName: string;
  clientContact: string | null;
  clientEmail: string | null;
  clientMobile: string | null;
  siteAddress: string;
  city: string | null;
  state: string | null;
  startDate: string;
  endDate: string;
  paymentTerms: string | null;
  advancePercent: string | null;
  retentionPercent: string | null;
  defectLiabilityMonths: number | null;
  commercialNotes: string | null;
};

export type ProjectStateFields = {
  status: ProjectStatus;
  closureNotes: string | null;
  activatedAt: Date | null;
  completedAt: Date | null;
  closedAt: Date | null;
  approvalRound: number;
  updatedById: string;
};

export type ProjectPackageRecord = {
  package: WorkPackage;
  contractValue: string;
  lineCount: number;
  scopeSummary: string | null;
};

export type ProjectRecord = ProjectFields &
  ProjectStateFields & {
    id: string;
    tenantId: string;
    code: string;
    tenderId: string;
    opportunityId: string;
    leadId: string;
    finalQuotationId: string;
    contractValue: string;
    taxPercent: string;
    createdById: string;
    createdAt: Date;
    updatedAt: Date;
    packages: ProjectPackageRecord[];
  };

export type ProjectInsert = Omit<ProjectRecord, 'id' | 'createdAt' | 'updatedAt'>;

export type ProjectListQuery = {
  q: string | null;
  status: ProjectStatus | null;
  /** When set, only projects where this user is on the active team today. */
  visibleTo: { userId: string; today: string } | null;
  page: number;
  pageSize: number;
};

export type TeamMemberRecord = {
  id: string;
  tenantId: string;
  projectId: string;
  userId: string;
  role: ProjectRole;
  validFrom: string;
  validTo: string | null;
  endedAt: Date | null;
  endedById: string | null;
  assignedById: string;
  createdAt: Date;
};

export type ProjectApprovalRecord = {
  id: string;
  tenantId: string;
  projectId: string;
  round: number;
  stage: ProjectApprovalStage;
  decision: ApprovalDecision;
  remarks: string | null;
  decidedById: string;
  decidedAt: Date;
};

export type MilestoneFields = {
  name: string;
  plannedStart: string;
  plannedEnd: string;
  actualEnd: string | null;
  weight: number;
  progress: number;
  notes: string | null;
  updatedById: string;
};

export type MilestoneRecord = MilestoneFields & {
  id: string;
  tenantId: string;
  projectId: string;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};

export type RiskFields = {
  title: string;
  description: string | null;
  severity: RiskLevel;
  likelihood: RiskLevel;
  mitigation: string | null;
  ownerUserId: string;
  status: RiskStatus;
};

export type RiskRecord = RiskFields & {
  id: string;
  tenantId: string;
  projectId: string;
  raisedById: string;
  createdAt: Date;
  updatedAt: Date;
};

/** Active on a given day: not ended, started, and not past its end date. */
export function isActiveAssignment(member: Pick<TeamMemberRecord, 'endedAt' | 'validFrom' | 'validTo'>, today: string): boolean {
  return member.endedAt === null && member.validFrom <= today && (member.validTo === null || member.validTo >= today);
}
