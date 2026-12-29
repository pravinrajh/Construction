// HR, attendance and leave records (Phase 7, BRD section 5).

export const HR_MASTER_KINDS = ['DEPARTMENT', 'DESIGNATION'] as const;
export type HrMasterKind = (typeof HR_MASTER_KINDS)[number];

export const HR_RECORD_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type HrRecordStatus = (typeof HR_RECORD_STATUSES)[number];

export const EMPLOYMENT_TYPES = ['PERMANENT', 'CONTRACT', 'TRAINEE', 'CONSULTANT'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const EMPLOYEE_STATUSES = ['ACTIVE', 'ON_NOTICE', 'SEPARATED'] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const EMPLOYEE_EVENT_TYPES = ['ONBOARDED', 'UPDATED', 'TRANSFERRED', 'ROLE_CHANGED', 'SEPARATED', 'REJOINED'] as const;
export type EmployeeEventType = (typeof EMPLOYEE_EVENT_TYPES)[number];

export const SITE_ASSIGNMENT_STATUSES = ['REQUESTED', 'ACTIVE', 'REJECTED', 'ENDED'] as const;
export type SiteAssignmentStatus = (typeof SITE_ASSIGNMENT_STATUSES)[number];

export const PUNCH_TYPES = ['IN', 'OUT'] as const;
export type PunchType = (typeof PUNCH_TYPES)[number];

export const PUNCH_STATUSES = ['VALID', 'EXCEPTION', 'APPROVED', 'REJECTED'] as const;
export type PunchStatus = (typeof PUNCH_STATUSES)[number];

export const HR_REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type HrRequestStatus = (typeof HR_REQUEST_STATUSES)[number];

type Stamps = { id: string; tenantId: string; createdAt: Date; updatedAt: Date };

export type HrMasterRecord = Stamps & { kind: HrMasterKind; name: string; nameKey: string; status: HrRecordStatus };

export type WorkSiteRecord = Stamps & {
  code: string;
  name: string;
  projectId: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  radiusM: number;
  status: HrRecordStatus;
};

export type EmployeeRecord = Stamps & {
  code: string;
  userId: string | null;
  firstName: string;
  lastName: string | null;
  email: string | null;
  mobile: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  address: string | null;
  emergencyContact: string | null;
  joiningDate: string;
  employmentType: EmploymentType;
  departmentId: string | null;
  designationId: string | null;
  managerId: string | null;
  status: EmployeeStatus;
  separationDate: string | null;
  separationReason: string | null;
  createdById: string;
};

export type EmployeeEventRecord = Stamps & {
  employeeId: string;
  type: EmployeeEventType;
  effectiveDate: string;
  details: string;
  actorUserId: string;
};

export type SiteAssignmentRecord = Stamps & {
  employeeId: string;
  siteId: string;
  validFrom: string;
  validTo: string | null;
  status: SiteAssignmentStatus;
  reason: string | null;
  requestedById: string;
  decidedById: string | null;
  decidedAt: Date | null;
  remarks: string | null;
};

export type PunchRecord = Stamps & {
  employeeId: string;
  siteId: string;
  type: PunchType;
  punchedAt: Date;
  workDate: string;
  latitude: number | null;
  longitude: number | null;
  accuracyM: number | null;
  distanceM: number | null;
  withinGeofence: boolean;
  deviceRef: string | null;
  ipAddress: string | null;
  status: PunchStatus;
  exceptionReason: string | null;
  employeeNote: string | null;
  decidedById: string | null;
  decidedAt: Date | null;
  remarks: string | null;
};

export type RegularisationRecord = Stamps & {
  employeeId: string;
  workDate: string;
  siteId: string | null;
  inTime: string;
  outTime: string;
  reason: string;
  status: HrRequestStatus;
  decidedById: string | null;
  decidedAt: Date | null;
  remarks: string | null;
};

export type HolidayRecord = Stamps & { date: string; name: string };

export type LeaveTypeRecord = Stamps & {
  code: string;
  name: string;
  annualDays: number;
  paid: boolean;
  allowHalfDay: boolean;
  status: HrRecordStatus;
};

export type LeaveAllocationRecord = Stamps & { employeeId: string; leaveTypeId: string; year: number; days: number };

export type LeaveRequestRecord = Stamps & {
  code: string;
  employeeId: string;
  leaveTypeId: string;
  fromDate: string;
  toDate: string;
  halfDay: boolean;
  days: number;
  reason: string;
  status: HrRequestStatus;
  requestedById: string;
  decidedById: string | null;
  decidedAt: Date | null;
  remarks: string | null;
};

/** Every HR table, by store key. */
export type HrTables = {
  masters: HrMasterRecord;
  sites: WorkSiteRecord;
  employees: EmployeeRecord;
  events: EmployeeEventRecord;
  assignments: SiteAssignmentRecord;
  punches: PunchRecord;
  regularisations: RegularisationRecord;
  holidays: HolidayRecord;
  leaveTypes: LeaveTypeRecord;
  allocations: LeaveAllocationRecord;
  leaveRequests: LeaveRequestRecord;
};
export type HrTableName = keyof HrTables;

/** Date-only columns (YYYY-MM-DD strings in records), per table. */
export const HR_DATE_FIELDS: { [K in HrTableName]: readonly (keyof HrTables[K] & string)[] } = {
  masters: [],
  sites: [],
  employees: ['dateOfBirth', 'joiningDate', 'separationDate'],
  events: ['effectiveDate'],
  assignments: ['validFrom', 'validTo'],
  punches: ['workDate'],
  regularisations: ['workDate'],
  holidays: ['date'],
  leaveTypes: [],
  allocations: [],
  leaveRequests: ['fromDate', 'toDate'],
};

/** Unique keys enforced by the database, mirrored by the test store. */
export const HR_UNIQUE_KEYS: { [K in HrTableName]: readonly (readonly (keyof HrTables[K] & string)[])[] } = {
  masters: [['kind', 'nameKey']],
  sites: [['code']],
  employees: [['code'], ['userId']],
  events: [],
  assignments: [],
  punches: [],
  regularisations: [],
  holidays: [['date']],
  leaveTypes: [['code']],
  allocations: [['employeeId', 'leaveTypeId', 'year']],
  leaveRequests: [['code']],
};

export const HR_LABELS: Record<HrTableName, string> = {
  masters: 'A department or designation with this name',
  sites: 'A site with this code',
  employees: 'An employee with this code or login',
  events: 'This event',
  assignments: 'This assignment',
  punches: 'This punch',
  regularisations: 'This regularisation',
  holidays: 'A holiday on this date',
  leaveTypes: 'A leave type with this code',
  allocations: 'This leave allocation',
  leaveRequests: 'A leave request with this code',
};

type Value<V> = V | readonly NonNullable<V>[];
export type HrFilter<R> = {
  /** Equality per field; an array means "any of". */
  where?: { [K in keyof R]?: Value<R[K]> };
  /** Inclusive range on one date or date-time field. */
  range?: { field: keyof R & string; from?: string | Date | null; to?: string | Date | null };
};

export type HrInsert<R> = Omit<R, 'id' | 'createdAt' | 'updatedAt'>;
export type HrPatch<R> = Partial<Omit<R, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>>;

export type HrTable<R> = {
  insert(input: HrInsert<R>): Promise<R>;
  update(tenantId: string, id: string, patch: HrPatch<R>): Promise<R | null>;
  findById(tenantId: string, id: string): Promise<R | null>;
  /** All matching rows, oldest first. HR volumes per company are modest. */
  list(tenantId: string, filter?: HrFilter<R>): Promise<R[]>;
  remove(tenantId: string, id: string): Promise<boolean>;
};

export type HrStore = { [K in HrTableName]: HrTable<HrTables[K]> };

/** Company settings for attendance and leave. Defaults apply until a company sets them. */
export const HR_SETTINGS = {
  outOfRadius: 'attendance_out_of_radius',
  shiftStart: 'attendance_shift_start',
  shiftEnd: 'attendance_shift_end',
  lateGraceMinutes: 'attendance_late_grace_minutes',
  weeklyOffs: 'attendance_weekly_offs',
  defaultRadius: 'attendance_default_radius_m',
} as const;
