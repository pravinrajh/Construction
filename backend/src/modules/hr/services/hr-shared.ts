import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import {
  HR_SETTINGS,
  type EmployeeRecord,
  type HrRecordStatus,
  type LeaveRequestRecord,
  type PunchRecord,
  type RegularisationRecord,
  type SiteAssignmentRecord,
  type WorkSiteRecord,
} from '../../../shared/types/hr.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { addDays, localToday } from '../../../shared/utils/people.js';

export type HrActor = {
  userId: string;
  /** hr.read: employee directory and HR dashboard. */
  hrRead: boolean;
  /** hr.manage: employees, sites, assignments and HR masters. */
  hrManage: boolean;
  /** hr.attendance: attendance register, exceptions and regularisations. */
  hrAttendance: boolean;
  /** leave.approve: decide leave for anyone. */
  leaveApprove: boolean;
};

export function ensure(allowed: boolean, message: string): void {
  if (!allowed) {
    throw new AppError(403, 'PERMISSION_DENIED', message);
  }
}

export function isHrReader(actor: HrActor): boolean {
  return actor.hrRead || actor.hrManage || actor.hrAttendance || actor.leaveApprove;
}

export function ensureHrReader(actor: HrActor): void {
  ensure(isHrReader(actor), 'You do not have access to HR records.');
}

export function notFound(what: string): never {
  throw new AppError(404, 'NOT_FOUND', `${what} was not found.`);
}

export function invalid(code: string, message: string): never {
  throw new AppError(422, code, message);
}

// ---------- company rules ----------

export type HrRules = {
  /** What happens to a punch outside the site radius. */
  outOfRadius: 'EXCEPTION' | 'BLOCK';
  shiftStart: string;
  shiftEnd: string;
  lateGraceMinutes: number;
  /** Days of week that are off, 0 = Sunday. */
  weeklyOffs: number[];
  defaultRadiusM: number;
};

/** BRD 5.4: Monday to Friday, 9:00 AM to 6:00 PM until a company configures otherwise. */
export const DEFAULT_HR_RULES: HrRules = {
  outOfRadius: 'EXCEPTION',
  shiftStart: '09:00',
  shiftEnd: '18:00',
  lateGraceMinutes: 10,
  weeklyOffs: [0, 6],
  defaultRadiusM: 200,
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function loadHrRules(store: DataStore, tenantId: string): Promise<HrRules> {
  const settings = (await store.tenants.findById(tenantId))?.settings ?? {};
  const number = (key: string, fallback: number, max: number) => {
    const parsed = Number(settings[key]);
    return settings[key] !== undefined && settings[key] !== '' && Number.isInteger(parsed) && parsed >= 0 && parsed <= max ? parsed : fallback;
  };
  const time = (key: string, fallback: string) => (TIME.test(settings[key] ?? '') ? settings[key]! : fallback);
  const offs = settings[HR_SETTINGS.weeklyOffs];
  const weeklyOffs =
    offs === undefined
      ? DEFAULT_HR_RULES.weeklyOffs
      : [...new Set(offs.split(',').filter((part) => part.trim() !== '').map((part) => Number(part.trim())).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))].sort();
  return {
    outOfRadius: settings[HR_SETTINGS.outOfRadius] === 'BLOCK' ? 'BLOCK' : 'EXCEPTION',
    shiftStart: time(HR_SETTINGS.shiftStart, DEFAULT_HR_RULES.shiftStart),
    shiftEnd: time(HR_SETTINGS.shiftEnd, DEFAULT_HR_RULES.shiftEnd),
    lateGraceMinutes: number(HR_SETTINGS.lateGraceMinutes, DEFAULT_HR_RULES.lateGraceMinutes, 240),
    weeklyOffs,
    defaultRadiusM: number(HR_SETTINGS.defaultRadius, DEFAULT_HR_RULES.defaultRadiusM, 10_000) || DEFAULT_HR_RULES.defaultRadiusM,
  };
}

// ---------- dates and times ----------

export { addDays, localToday };

export const dayOfWeek = (isoDate: string) => new Date(`${isoDate}T00:00:00.000Z`).getUTCDay();

export function minutesOf(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours! * 60 + minutes!;
}

/** Local wall-clock HH:MM of an instant. */
export function localTime(at: Date): string {
  return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
}

/** Local calendar date of an instant. */
export function localDateOf(at: Date): string {
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
}

export function datesBetween(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    dates.push(date);
  }
  return dates;
}

export function monthRange(month: string): { from: string; to: string } {
  const [year, value] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year!, value!, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

export type Calendar = { rules: HrRules; holidays: Map<string, string> };

export async function loadCalendar(store: DataStore, tenantId: string, from: string, to: string): Promise<Calendar> {
  const [rules, holidays] = await Promise.all([loadHrRules(store, tenantId), store.hr.holidays.list(tenantId, { range: { field: 'date', from, to } })]);
  return { rules, holidays: new Map(holidays.map((holiday) => [holiday.date, holiday.name])) };
}

export function isWorkingDay(calendar: Calendar, date: string): boolean {
  return !calendar.rules.weeklyOffs.includes(dayOfWeek(date)) && !calendar.holidays.has(date);
}

/** Working days in a leave range; a half day counts 0.5. */
export function leaveDays(calendar: Calendar, from: string, to: string, halfDay: boolean): number {
  const working = datesBetween(from, to).filter((date) => isWorkingDay(calendar, date)).length;
  return halfDay ? (working > 0 ? 0.5 : 0) : working;
}

// ---------- geofence ----------

/** Great-circle distance in metres. */
export function distanceMetres(fromLat: number, fromLng: number, toLat: number, toLng: number): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(toLat - fromLat);
  const dLng = radians(toLng - fromLng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(fromLat)) * Math.cos(radians(toLat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(a))));
}

// ---------- employment ----------

export function isEmployedOn(employee: EmployeeRecord, date: string): boolean {
  return employee.joiningDate <= date && (employee.separationDate === null || date <= employee.separationDate);
}

/** Stored status, with a notice period that has run out shown as separated. */
export function displayStatus(employee: EmployeeRecord, today: string): EmployeeRecord['status'] {
  return employee.status === 'ON_NOTICE' && employee.separationDate !== null && employee.separationDate < today ? 'SEPARATED' : employee.status;
}

export function fullName(employee: Pick<EmployeeRecord, 'firstName' | 'lastName'>): string {
  return [employee.firstName, employee.lastName].filter(Boolean).join(' ');
}

export function employeeBrief(employee: EmployeeRecord) {
  return { id: employee.id, code: employee.code, name: fullName(employee) };
}

export function siteBrief(site: WorkSiteRecord) {
  return { id: site.id, code: site.code, name: site.name };
}

export function isAssignmentActiveOn(assignment: SiteAssignmentRecord, date: string): boolean {
  return (
    (assignment.status === 'ACTIVE' || assignment.status === 'ENDED') &&
    assignment.validFrom <= date &&
    (assignment.validTo === null || date <= assignment.validTo)
  );
}

/** The employee profile linked to the signed-in user, if any. */
export async function employeeOfUser(store: DataStore, tenantId: string, userId: string): Promise<EmployeeRecord | null> {
  const [employee] = await store.hr.employees.list(tenantId, { where: { userId } });
  return employee ?? null;
}

export async function requireEmployee(store: DataStore, tenantId: string, id: string): Promise<EmployeeRecord> {
  return (await store.hr.employees.findById(tenantId, id)) ?? notFound('That employee');
}

export async function requireSelf(store: DataStore, tenantId: string, actor: HrActor): Promise<EmployeeRecord> {
  const employee = await employeeOfUser(store, tenantId, actor.userId);
  if (!employee) {
    throw new AppError(404, 'NO_EMPLOYEE_PROFILE', 'Your login is not linked to an employee profile. Ask HR to link it.');
  }
  return employee;
}

export async function requireMaster(store: DataStore, tenantId: string, id: string, kind: 'DEPARTMENT' | 'DESIGNATION', allowInactive = false) {
  const master = await store.hr.masters.findById(tenantId, id);
  if (!master || master.kind !== kind || (!allowInactive && master.status !== 'ACTIVE')) {
    invalid('INVALID_MASTER', kind === 'DEPARTMENT' ? 'Choose an active department.' : 'Choose an active designation.');
  }
  return master;
}

export async function requireSite(store: DataStore, tenantId: string, id: string, activeOnly = true): Promise<WorkSiteRecord> {
  const site = await store.hr.sites.findById(tenantId, id);
  if (!site || (activeOnly && site.status !== ('ACTIVE' satisfies HrRecordStatus))) {
    invalid('INVALID_SITE', 'Choose an active site.');
  }
  return site;
}

export function auditWrite(
  transaction: DataStore,
  input: { tenantId: string; actorUserId: string; action: string; entityType: string; entityId: string; meta: RequestMeta; extra?: Record<string, string> },
) {
  return transaction.audit.write({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    metadata: input.extra ?? {},
    meta: input.meta,
  });
}

// ---------- daily attendance ----------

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
  siteIds: string[];
};

export type DayInputs = {
  employee: EmployeeRecord;
  date: string;
  today: string;
  calendar: Calendar;
  punches: readonly PunchRecord[];
  regularisation: RegularisationRecord | null;
  leave: (LeaveRequestRecord & { typeCode: string }) | null;
};

/** One employee's attendance for one day, from punches, an approved regularisation, approved leave and the calendar. */
export function dayAttendance(input: DayInputs): DayAttendance {
  const { employee, date, today, calendar } = input;
  const counted = input.punches.filter((punch) => punch.status === 'VALID' || punch.status === 'APPROVED').sort((a, b) => a.punchedAt.getTime() - b.punchedAt.getTime());
  const pendingExceptions = input.punches.filter((punch) => punch.status === 'EXCEPTION').length;
  const holiday = calendar.holidays.get(date) ?? null;
  const weeklyOff = calendar.rules.weeklyOffs.includes(dayOfWeek(date));
  const leave = input.leave ? { code: input.leave.typeCode, halfDay: input.leave.halfDay } : null;

  let firstIn: string | null = null;
  let lastOut: string | null = null;
  let regularised = false;
  if (input.regularisation) {
    firstIn = input.regularisation.inTime;
    lastOut = input.regularisation.outTime;
    regularised = true;
  } else {
    const firstInPunch = counted.find((punch) => punch.type === 'IN');
    const lastOutPunch = [...counted].reverse().find((punch) => punch.type === 'OUT');
    firstIn = firstInPunch ? localTime(firstInPunch.punchedAt) : null;
    lastOut = lastOutPunch && firstInPunch && lastOutPunch.punchedAt > firstInPunch.punchedAt ? localTime(lastOutPunch.punchedAt) : null;
  }
  const hours = firstIn && lastOut ? Math.round(((minutesOf(lastOut) - minutesOf(firstIn)) / 60) * 100) / 100 : null;
  const lateByMinutes = firstIn && !weeklyOff && !holiday ? Math.max(0, minutesOf(firstIn) - minutesOf(calendar.rules.shiftStart) - calendar.rules.lateGraceMinutes) : 0;

  let status: DayStatus;
  if (!isEmployedOn(employee, date)) {
    status = 'NOT_EMPLOYED';
  } else if (firstIn) {
    status = lastOut ? 'PRESENT' : date === today ? 'IN_PROGRESS' : 'MISSED_OUT';
  } else if (leave) {
    status = 'ON_LEAVE';
  } else if (holiday) {
    status = 'HOLIDAY';
  } else if (weeklyOff) {
    status = 'WEEKLY_OFF';
  } else if (pendingExceptions > 0) {
    status = 'PENDING_REVIEW';
  } else if (date > today) {
    status = 'UPCOMING';
  } else if (date === today) {
    status = 'NOT_MARKED';
  } else {
    status = 'ABSENT';
  }
  return {
    date,
    status,
    firstIn,
    lastOut,
    hours,
    late: lateByMinutes > 0,
    lateByMinutes,
    regularised,
    pendingExceptions,
    leave,
    holiday,
    siteIds: [...new Set(input.punches.filter((punch) => punch.status !== 'REJECTED').map((punch) => punch.siteId))],
  };
}

/** Punches, approved regularisations and approved leave for some employees over a date range, bucketed per employee and day. */
export async function loadAttendanceInputs(store: DataStore, tenantId: string, employeeIds: readonly string[] | null, from: string, to: string) {
  const byEmployee = employeeIds ? { employeeId: employeeIds } : {};
  const [punches, regularisations, leaves, types] = await Promise.all([
    store.hr.punches.list(tenantId, { where: byEmployee, range: { field: 'workDate', from, to } }),
    store.hr.regularisations.list(tenantId, { where: { ...byEmployee, status: 'APPROVED' }, range: { field: 'workDate', from, to } }),
    store.hr.leaveRequests.list(tenantId, { where: { ...byEmployee, status: 'APPROVED' }, range: { field: 'fromDate', to } }),
    store.hr.leaveTypes.list(tenantId),
  ]);
  const typeCodes = new Map(types.map((type) => [type.id, type.code]));
  const key = (employeeId: string, date: string) => `${employeeId}:${date}`;
  const punchMap = new Map<string, PunchRecord[]>();
  for (const punch of punches) {
    const bucket = punchMap.get(key(punch.employeeId, punch.workDate)) ?? [];
    bucket.push(punch);
    punchMap.set(key(punch.employeeId, punch.workDate), bucket);
  }
  const regularisationMap = new Map(regularisations.map((item) => [key(item.employeeId, item.workDate), item]));
  const relevantLeaves = leaves.filter((leave) => leave.toDate >= from);
  return {
    punchesOf: (employeeId: string, date: string) => punchMap.get(key(employeeId, date)) ?? [],
    regularisationOf: (employeeId: string, date: string) => regularisationMap.get(key(employeeId, date)) ?? null,
    leaveOf: (employeeId: string, date: string) => {
      const leave = relevantLeaves.find((item) => item.employeeId === employeeId && item.fromDate <= date && date <= item.toDate);
      return leave ? { ...leave, typeCode: typeCodes.get(leave.leaveTypeId) ?? 'LV' } : null;
    },
  };
}
