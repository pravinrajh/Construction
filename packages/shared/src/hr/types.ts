import type { LeadPerson } from '../leads/types.js';

export const EMPLOYMENT_TYPES = ['PERMANENT', 'CONTRACT', 'TRAINEE', 'CONSULTANT'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = { PERMANENT: 'Permanent', CONTRACT: 'Contract', TRAINEE: 'Trainee', CONSULTANT: 'Consultant' };

export const EMPLOYEE_STATUSES = ['ACTIVE', 'ON_NOTICE', 'SEPARATED'] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];
export const EMPLOYEE_STATUS_LABELS: Record<EmployeeStatus, string> = { ACTIVE: 'Active', ON_NOTICE: 'On notice', SEPARATED: 'Separated' };

export type EmployeeEventType = 'ONBOARDED' | 'UPDATED' | 'TRANSFERRED' | 'ROLE_CHANGED' | 'SEPARATED' | 'REJOINED';
export const EMPLOYEE_EVENT_LABELS: Record<EmployeeEventType, string> = {
  ONBOARDED: 'Onboarded',
  UPDATED: 'Profile updated',
  TRANSFERRED: 'Transferred',
  ROLE_CHANGED: 'Role changed',
  SEPARATED: 'Separation',
  REJOINED: 'Rejoined',
};

export type SiteAssignmentStatus = 'REQUESTED' | 'ACTIVE' | 'REJECTED' | 'ENDED';
export const SITE_ASSIGNMENT_LABELS: Record<SiteAssignmentStatus, string> = { REQUESTED: 'Requested', ACTIVE: 'Active', REJECTED: 'Rejected', ENDED: 'Ended' };

export type PunchType = 'IN' | 'OUT';
export type PunchStatus = 'VALID' | 'EXCEPTION' | 'APPROVED' | 'REJECTED';
export const PUNCH_STATUS_LABELS: Record<PunchStatus, string> = { VALID: 'Inside geofence', EXCEPTION: 'Needs review', APPROVED: 'Approved', REJECTED: 'Rejected' };

export type HrRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export const HR_REQUEST_LABELS: Record<HrRequestStatus, string> = { PENDING: 'Pending', APPROVED: 'Approved', REJECTED: 'Rejected', CANCELLED: 'Cancelled' };

export type DayStatus =
  | 'PRESENT'
  | 'IN_PROGRESS'
  | 'MISSED_OUT'
  | 'PENDING_REVIEW'
  | 'ON_LEAVE'
  | 'HOLIDAY'
  | 'WEEKLY_OFF'
  | 'ABSENT'
  | 'NOT_MARKED'
  | 'UPCOMING'
  | 'NOT_EMPLOYED';
export const DAY_STATUS_LABELS: Record<DayStatus, string> = {
  PRESENT: 'Present',
  IN_PROGRESS: 'At work',
  MISSED_OUT: 'Missed punch-out',
  PENDING_REVIEW: 'Pending review',
  ON_LEAVE: 'On leave',
  HOLIDAY: 'Holiday',
  WEEKLY_OFF: 'Weekly off',
  ABSENT: 'Absent',
  NOT_MARKED: 'Not marked yet',
  UPCOMING: '—',
  NOT_EMPLOYED: '—',
};
export const WEEKDAY_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export type Brief = { id: string; code: string; name: string };
export type NamedRef = { id: string; name: string };

export type HrRules = {
  outOfRadius: 'EXCEPTION' | 'BLOCK';
  shiftStart: string;
  shiftEnd: string;
  lateGraceMinutes: number;
  weeklyOffs: number[];
  defaultRadiusM: number;
};

export type HrMasterView = { id: string; kind: 'DEPARTMENT' | 'DESIGNATION'; name: string; status: 'ACTIVE' | 'INACTIVE' };
export type WorkSiteView = {
  id: string;
  code: string;
  name: string;
  project: Brief | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  radiusM: number;
  mapped: boolean;
  status: 'ACTIVE' | 'INACTIVE';
};
export type SiteInput = Omit<WorkSiteView, 'id' | 'project' | 'mapped'> & { projectId: string | null };
export type LeaveTypeView = { id: string; code: string; name: string; annualDays: number; paid: boolean; allowHalfDay: boolean; status: 'ACTIVE' | 'INACTIVE' };
export type HolidayView = { id: string; date: string; name: string };

export type HrMasters = {
  departments: HrMasterView[];
  designations: HrMasterView[];
  sites: WorkSiteView[];
  leaveTypes: LeaveTypeView[];
  holidays: HolidayView[];
  holidayYear: number;
  rules: HrRules;
  projects: Brief[];
  can: { manage: boolean };
};

export type EmployeeListItem = {
  id: string;
  code: string;
  name: string;
  email: string | null;
  mobile: string | null;
  employmentType: EmploymentType;
  joiningDate: string;
  department: NamedRef | null;
  designation: NamedRef | null;
  manager: Brief | null;
  status: EmployeeStatus;
  separationDate: string | null;
  hasLogin: boolean;
  sites: string[];
};

export type AssignmentView = {
  id: string;
  employee: Brief | null;
  site: (Brief & { mapped: boolean; radiusM: number }) | null;
  validFrom: string;
  validTo: string | null;
  status: SiteAssignmentStatus;
  activeToday: boolean;
  reason: string | null;
  requestedBy: LeadPerson;
  decidedBy: LeadPerson | null;
  decidedAt: string | null;
  remarks: string | null;
  createdAt: string;
};

export type LeaveBalance = {
  leaveType: { id: string; code: string; name: string; paid: boolean; allowHalfDay: boolean };
  year: number;
  entitlement: number;
  unlimited: boolean;
  taken: number;
  pending: number;
  available: number | null;
};

export type EmployeeDetail = {
  employee: EmployeeListItem & {
    firstName: string;
    lastName: string | null;
    dateOfBirth: string | null;
    gender: string | null;
    address: string | null;
    emergencyContact: string | null;
    separationReason: string | null;
    departmentId: string | null;
    designationId: string | null;
    managerId: string | null;
    user: LeadPerson | null;
    createdAt: string;
  };
  reports: Brief[];
  assignments: AssignmentView[];
  events: { id: string; type: EmployeeEventType; effectiveDate: string; details: string; by: LeadPerson; at: string }[];
  leaveBalances: LeaveBalance[];
  can: { manage: boolean; separate: boolean; rejoin: boolean };
};

export type EmployeeInput = {
  firstName: string;
  lastName: string | null;
  email: string | null;
  mobile: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  address: string | null;
  emergencyContact: string | null;
  employmentType: EmploymentType;
  userId: string | null;
  joiningDate: string;
  departmentId?: string | null;
  designationId?: string | null;
  managerId?: string | null;
};

export type DayAttendance = {
  date: string;
  status: DayStatus;
  firstIn: string | null;
  lastOut: string | null;
  hours: number | null;
  late: boolean;
  lateByMinutes: number;
  regularised: boolean;
  pendingExceptions: number;
  leave: { code: string; halfDay: boolean } | null;
  holiday: string | null;
  sites: string[];
};

export type PunchView = {
  id: string;
  employee: Brief | null;
  site: Brief | null;
  type: PunchType;
  punchedAt: string;
  time: string;
  workDate: string;
  latitude: number | null;
  longitude: number | null;
  accuracyM: number | null;
  distanceM: number | null;
  withinGeofence: boolean;
  status: PunchStatus;
  exceptionReason: string | null;
  employeeNote: string | null;
  decidedBy: LeadPerson | null;
  remarks: string | null;
  can?: { decide: boolean };
};

export type MonthTotals = {
  present: number;
  late: number;
  absent: number;
  missedOut: number;
  onLeave: number;
  holidays: number;
  weeklyOffs: number;
  pendingReview: number;
  hours: number;
};

export type AttendanceMonth = { month: string; days: DayAttendance[]; totals: MonthTotals; punches: PunchView[]; employee?: Brief };

export type RegisterRow = DayAttendance & { employee: Brief & { department: string | null } };
export type AttendanceRegister = { date: string; rows: RegisterRow[]; totals: MonthTotals; notMarked: number };

export type RegularisationView = {
  id: string;
  employee: Brief | null;
  workDate: string;
  site: Brief | null;
  inTime: string;
  outTime: string;
  reason: string;
  status: HrRequestStatus;
  decidedBy: LeadPerson | null;
  decidedAt: string | null;
  remarks: string | null;
  createdAt: string;
  can: { decide: boolean; cancel: boolean };
};

export type AttendanceExceptions = { punches: (PunchView & { can: { decide: boolean } })[]; regularisations: RegularisationView[] };

export type LeaveRequestView = {
  id: string;
  code: string;
  employee: Brief | null;
  leaveType: Brief | null;
  fromDate: string;
  toDate: string;
  halfDay: boolean;
  days: number;
  reason: string;
  status: HrRequestStatus;
  requestedBy: LeadPerson;
  decidedBy: LeadPerson | null;
  decidedAt: string | null;
  remarks: string | null;
  createdAt: string;
  can: { decide: boolean; cancel: boolean };
};

export type LeaveInput = { leaveTypeId: string; fromDate: string; toDate: string; halfDay: boolean; reason: string };

export type MyWorkspace =
  | { employee: null }
  | {
      employee: Brief & {
        email: string | null;
        mobile: string | null;
        joiningDate: string;
        employmentType: EmploymentType;
        department: string | null;
        designation: string | null;
        manager: Brief | null;
        status: EmployeeStatus;
      };
      today: DayAttendance & { punchedIn: boolean; punches: PunchView[] };
      punchSites: (Brief & { mapped: boolean; radiusM: number })[];
      assignments: AssignmentView[];
      requestableSites: Brief[];
      leaveTypes: LeaveTypeView[];
      leaveBalances: LeaveBalance[];
      leaveRequests: LeaveRequestView[];
      regularisations: RegularisationView[];
      team: { reports: Brief[]; pendingLeave: LeaveRequestView[] };
    };

export type HrSummary = {
  date: string;
  headcount: { active: number; onNotice: number; separated: number; noLogin: number; byDepartment: { name: string; count: number }[] };
  today: { present: number; late: number; onLeave: number; notMarked: number; pendingReview: number; off: number };
  queues: { siteRequests: number; punchExceptions: number; regularisations: number; leave: number };
  payroll: { month: string; status: 'NOT_STARTED' | 'DRAFT' | 'SUBMITTED' | 'APPROVED' };
  can: { manage: boolean; attendance: boolean; leave: boolean };
};
