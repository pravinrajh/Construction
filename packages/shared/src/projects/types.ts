import type { WorkPackage } from '../bd/catalog.js';
import type { ActivityEntry } from '../bd/types.js';
import type { LeadPerson } from '../leads/types.js';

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
export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  DRAFT: 'Draft',
  PENDING_PM_APPROVAL: 'Awaiting PM approval',
  PENDING_PH_APPROVAL: 'Awaiting PH approval',
  ACTIVE: 'Active',
  ON_HOLD: 'On hold',
  COMPLETED: 'Completed',
  CLOSED: 'Closed',
};

export const PROJECT_ROLES = ['PROJECT_HEAD', 'PROJECT_MANAGER', 'SITE_ENGINEER'] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];
export const PROJECT_ROLE_LABELS: Record<ProjectRole, string> = {
  PROJECT_HEAD: 'Project Head',
  PROJECT_MANAGER: 'Project Manager',
  SITE_ENGINEER: 'Site Engineer',
};

export const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
export const RISK_STATUSES = ['OPEN', 'MITIGATED', 'CLOSED'] as const;
export type RiskStatus = (typeof RISK_STATUSES)[number];

export type ProjectCapabilities = {
  edit: boolean;
  manageTeam: boolean;
  submit: boolean;
  approve: boolean;
  changeStatus: boolean;
  close: boolean;
  editMilestones: boolean;
  updateProgress: boolean;
  editRisks: boolean;
};

export type ProjectListItem = {
  id: string;
  code: string;
  name: string;
  clientName: string;
  city: string | null;
  status: ProjectStatus;
  contractValue: string;
  startDate: string;
  endDate: string;
  projectHead: LeadPerson | null;
  projectManager: LeadPerson | null;
  siteEngineers: LeadPerson[];
  myRoles: ProjectRole[];
  progress: number;
  delayedMilestones: number;
  openRisks: number;
};

export type ProjectSummary = {
  total: number;
  portfolioValue: string;
  byStatus: Partial<Record<ProjectStatus, { count: number; value: string }>>;
  awaitingMyApproval: number;
  scope: 'ALL' | 'ASSIGNED';
};

export type ApprovalQueueItem = {
  id: string;
  code: string;
  name: string;
  clientName: string;
  contractValue: string;
  status: ProjectStatus;
  waitingSince: string;
  stage: 'PROJECT_MANAGER' | 'PROJECT_HEAD';
};

export type ProjectView = {
  id: string;
  code: string;
  name: string;
  clientName: string;
  clientContact: string | null;
  clientEmail: string | null;
  clientMobile: string | null;
  siteAddress: string;
  city: string | null;
  state: string | null;
  contractValue: string;
  taxPercent: string;
  startDate: string;
  endDate: string;
  status: ProjectStatus;
  paymentTerms: string | null;
  advancePercent: string | null;
  retentionPercent: string | null;
  defectLiabilityMonths: number | null;
  commercialNotes: string | null;
  closureNotes: string | null;
  activatedAt: string | null;
  completedAt: string | null;
  closedAt: string | null;
  packages: Array<{ package: WorkPackage; contractValue: string; lineCount: number; scopeSummary: string | null }>;
  createdAt: string;
  updatedAt: string;
  createdBy: LeadPerson;
};

export type TeamMemberView = {
  id: string;
  role: ProjectRole;
  person: LeadPerson;
  validFrom: string;
  validTo: string | null;
  active: boolean;
  ended: boolean;
  endedAt: string | null;
  assignedBy: LeadPerson;
  endedBy: LeadPerson | null;
};

export type MilestoneView = {
  id: string;
  name: string;
  plannedStart: string;
  plannedEnd: string;
  actualEnd: string | null;
  weight: number;
  progress: number;
  notes: string | null;
  delayed: boolean;
  updatedBy: LeadPerson;
  updatedAt: string;
};

export type RiskView = {
  id: string;
  title: string;
  description: string | null;
  severity: RiskLevel;
  likelihood: RiskLevel;
  mitigation: string | null;
  status: RiskStatus;
  owner: LeadPerson;
  raisedBy: LeadPerson;
  createdAt: string;
  updatedAt: string;
};

export type ProjectDetail = {
  project: ProjectView;
  source: {
    lead: { id: string; code: string } | null;
    opportunity: { id: string; code: string } | null;
    tender: { id: string; code: string } | null;
    finalQuotation: { id: string; label: string; total: string; subtotal: string } | null;
  };
  team: TeamMemberView[];
  approvalRoute: 'PM_THEN_PH' | 'PM_ONLY' | 'NONE';
  approvals: Array<{
    id: string;
    round: number;
    stage: 'PROJECT_MANAGER' | 'PROJECT_HEAD';
    decision: 'APPROVED' | 'SENT_BACK';
    remarks: string | null;
    decidedBy: LeadPerson;
    decidedAt: string;
  }>;
  progress: number;
  milestones: MilestoneView[];
  risks: RiskView[];
  activity: ActivityEntry[];
  myRoles: ProjectRole[];
  can: ProjectCapabilities;
};

export type ProjectDetailsInput = {
  name: string;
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

export type ProjectCreateInput = ProjectDetailsInput & {
  tenderId: string;
  projectHeadId: string;
  projectManagerId: string;
  siteEngineerIds: string[];
};

export type ProjectForTender = {
  project: { id: string | null; code: string; status: ProjectStatus; canOpen: boolean } | null;
};
