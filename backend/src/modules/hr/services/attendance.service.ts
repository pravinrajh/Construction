import { AppError } from '../../../shared/errors/app-error.js';
import { payrollStatus } from '../../payroll/services/payroll.service.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { EmployeeRecord, PunchRecord, RegularisationRecord } from '../../../shared/types/hr.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { loadPeople, maybePerson } from '../../../shared/utils/people.js';
import type { DecisionInput, PunchInput, RegisterInput, RegularisationInput } from '../validators/hr.schema.js';
import { assignmentViews } from './employee.service.js';
import { leaveBalances, leaveViews } from './leave.service.js';
import { leaveTypeView } from './hr-masters.service.js';
import {
  addDays,
  auditWrite,
  dayAttendance,
  datesBetween,
  displayStatus,
  distanceMetres,
  employeeBrief,
  employeeOfUser,
  ensure,
  ensureHrReader,
  fullName,
  invalid,
  isAssignmentActiveOn,
  isEmployedOn,
  loadAttendanceInputs,
  loadCalendar,
  loadHrRules,
  localDateOf,
  localTime,
  localToday,
  monthRange,
  notFound,
  requireEmployee,
  requireSelf,
  siteBrief,
  type DayAttendance,
  type HrActor,
} from './hr-shared.js';

// ---------- punching ----------

/** BRD 5.3: punch only at an assigned site, inside its geofence, or as an exception when the company allows it. */
export async function punch(store: DataStore, tenantId: string, actor: HrActor, input: PunchInput, meta: RequestMeta) {
  const employee = await requireSelf(store, tenantId, actor);
  const now = new Date();
  const today = localDateOf(now);
  if (!isEmployedOn(employee, today)) {
    invalid('NOT_EMPLOYED', 'You are not on the employee roll today.');
  }
  const site = await store.hr.sites.findById(tenantId, input.siteId);
  if (!site || site.status !== 'ACTIVE') {
    invalid('INVALID_SITE', 'That site is not active.');
  }
  const assignments = await store.hr.assignments.list(tenantId, { where: { employeeId: employee.id, siteId: site.id } });
  if (!assignments.some((assignment) => isAssignmentActiveOn(assignment, today))) {
    throw new AppError(403, 'SITE_NOT_ASSIGNED', `You are not assigned to ${site.name} today. Request site access first.`);
  }
  if (input.latitude === null || input.longitude === null) {
    invalid('LOCATION_REQUIRED', 'Allow location access on this device to punch.');
  }
  const todays = (await store.hr.punches.list(tenantId, { where: { employeeId: employee.id, workDate: today } })).filter((item) => item.status !== 'REJECTED');
  const last = [...todays].sort((a, b) => a.punchedAt.getTime() - b.punchedAt.getTime()).at(-1);
  if (input.type === 'IN' && last?.type === 'IN') {
    invalid('ALREADY_IN', `You punched in at ${localTime(last.punchedAt)}. Punch out first.`);
  }
  if (input.type === 'OUT' && last?.type !== 'IN') {
    invalid('NOT_IN', 'Punch in before punching out.');
  }

  const mapped = site.latitude !== null && site.longitude !== null;
  const distanceM = mapped ? distanceMetres(input.latitude, input.longitude, site.latitude!, site.longitude!) : null;
  const withinGeofence = distanceM !== null && distanceM <= site.radiusM;
  let exceptionReason: string | null = null;
  if (!withinGeofence) {
    const rules = await loadHrRules(store, tenantId);
    if (mapped && rules.outOfRadius === 'BLOCK') {
      throw new AppError(422, 'OUT_OF_GEOFENCE', `You are ${distanceM} m from ${site.name}; punching is allowed within ${site.radiusM} m.`);
    }
    exceptionReason = mapped ? `Punched ${distanceM} m from the site (allowed ${site.radiusM} m).` : 'The site location is not set, so the punch could not be verified.';
  }
  const record = await store.transaction(async (transaction) => {
    const created = await transaction.hr.punches.insert({
      tenantId,
      employeeId: employee.id,
      siteId: site.id,
      type: input.type,
      punchedAt: now,
      workDate: today,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyM: input.accuracyM,
      distanceM,
      withinGeofence,
      deviceRef: input.deviceRef ?? meta.userAgent,
      ipAddress: meta.ipAddress,
      status: withinGeofence ? 'VALID' : 'EXCEPTION',
      exceptionReason,
      employeeNote: input.note,
      decidedById: null,
      decidedAt: null,
      remarks: null,
    });
    await auditWrite(transaction, {
      tenantId,
      actorUserId: actor.userId,
      action: `hr.attendance.punch_${input.type.toLowerCase()}`,
      entityType: 'attendance_punch',
      entityId: created.id,
      meta,
      extra: { site: site.code, status: created.status, ...(distanceM !== null ? { distanceM: String(distanceM) } : {}) },
    });
    return created;
  });
  return { punch: punchView(record, new Map([[site.id, siteBrief(site)]]), new Map([[employee.id, employee]]), new Map()), me: await myWorkspace(store, tenantId, actor) };
}

type SiteMap = Map<string, { id: string; code: string; name: string }>;

function punchView(punch: PunchRecord, sites: SiteMap, employees: Map<string, EmployeeRecord>, people: Awaited<ReturnType<typeof loadPeople>>) {
  const site = sites.get(punch.siteId);
  const employee = employees.get(punch.employeeId);
  return {
    id: punch.id,
    employee: employee ? employeeBrief(employee) : null,
    site: site ?? null,
    type: punch.type,
    punchedAt: punch.punchedAt,
    time: localTime(punch.punchedAt),
    workDate: punch.workDate,
    latitude: punch.latitude,
    longitude: punch.longitude,
    accuracyM: punch.accuracyM,
    distanceM: punch.distanceM,
    withinGeofence: punch.withinGeofence,
    status: punch.status,
    exceptionReason: punch.exceptionReason,
    employeeNote: punch.employeeNote,
    decidedBy: maybePerson(people, punch.decidedById),
    remarks: punch.remarks,
  };
}

async function siteMap(store: DataStore, tenantId: string): Promise<SiteMap> {
  return new Map((await store.hr.sites.list(tenantId)).map((site) => [site.id, siteBrief(site)]));
}

// ---------- day summaries ----------

async function daysFor(store: DataStore, tenantId: string, employees: readonly EmployeeRecord[], from: string, to: string) {
  const [calendar, inputs] = await Promise.all([
    loadCalendar(store, tenantId, from, to),
    loadAttendanceInputs(
      store,
      tenantId,
      employees.map((employee) => employee.id),
      from,
      to,
    ),
  ]);
  const today = localToday();
  return (employee: EmployeeRecord, date: string): DayAttendance =>
    dayAttendance({
      employee,
      date,
      today,
      calendar,
      punches: inputs.punchesOf(employee.id, date),
      regularisation: inputs.regularisationOf(employee.id, date),
      leave: inputs.leaveOf(employee.id, date),
    });
}

function monthTotals(days: readonly DayAttendance[]) {
  const count = (status: DayAttendance['status']) => days.filter((day) => day.status === status).length;
  return {
    present: count('PRESENT') + count('IN_PROGRESS'),
    late: days.filter((day) => day.late).length,
    absent: count('ABSENT'),
    missedOut: count('MISSED_OUT'),
    onLeave: count('ON_LEAVE'),
    holidays: count('HOLIDAY'),
    weeklyOffs: count('WEEKLY_OFF'),
    pendingReview: count('PENDING_REVIEW'),
    hours: Math.round(days.reduce((total, day) => total + (day.hours ?? 0), 0) * 100) / 100,
  };
}

async function monthFor(store: DataStore, tenantId: string, employee: EmployeeRecord, month: string) {
  const { from, to } = monthRange(month);
  const dayOf = await daysFor(store, tenantId, [employee], from, to);
  const days = datesBetween(from, to).map((date) => dayOf(employee, date));
  const sites = await siteMap(store, tenantId);
  const punches = await store.hr.punches.list(tenantId, { where: { employeeId: employee.id }, range: { field: 'workDate', from, to } });
  const people = await loadPeople(store, punches.map((item) => item.decidedById));
  return {
    month,
    days: days.map((day) => ({ ...day, sites: day.siteIds.map((id) => sites.get(id)?.code ?? '?') })),
    totals: monthTotals(days.filter((day) => day.status !== 'NOT_EMPLOYED')),
    punches: [...punches]
      .sort((a, b) => b.punchedAt.getTime() - a.punchedAt.getTime())
      .map((item) => punchView(item, sites, new Map([[employee.id, employee]]), people)),
  };
}

export async function employeeMonth(store: DataStore, tenantId: string, actor: HrActor, employeeId: string, month: string | undefined) {
  const employee = await requireEmployee(store, tenantId, employeeId);
  const self = await employeeOfUser(store, tenantId, actor.userId);
  ensure(actor.hrRead || actor.hrAttendance || actor.hrManage || self?.id === employeeId || (self !== null && employee.managerId === self.id), 'You cannot view this attendance.');
  return { employee: employeeBrief(employee), ...(await monthFor(store, tenantId, employee, month ?? localToday().slice(0, 7))) };
}

/** Attendance register for one date: every employee on the roll that day. */
export async function attendanceRegister(store: DataStore, tenantId: string, actor: HrActor, query: RegisterInput) {
  ensure(actor.hrRead || actor.hrAttendance || actor.hrManage, 'You do not have access to the attendance register.');
  const all = await store.hr.employees.list(tenantId);
  let employees = all.filter((employee) => isEmployedOn(employee, query.date) && (!query.departmentId || employee.departmentId === query.departmentId));
  if (query.siteId) {
    const assigned = await store.hr.assignments.list(tenantId, { where: { siteId: query.siteId } });
    const ids = new Set(assigned.filter((item) => isAssignmentActiveOn(item, query.date)).map((item) => item.employeeId));
    employees = employees.filter((employee) => ids.has(employee.id));
  }
  const [dayOf, sites, masters] = await Promise.all([daysFor(store, tenantId, employees, query.date, query.date), siteMap(store, tenantId), store.hr.masters.list(tenantId)]);
  const names = new Map(masters.map((master) => [master.id, master.name]));
  const rows = employees
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((employee) => {
      const day = dayOf(employee, query.date);
      return {
        employee: { ...employeeBrief(employee), department: employee.departmentId ? (names.get(employee.departmentId) ?? null) : null },
        ...day,
        sites: day.siteIds.map((id) => sites.get(id)?.code ?? '?'),
      };
    });
  return { date: query.date, rows, totals: monthTotals(rows), notMarked: rows.filter((row) => row.status === 'NOT_MARKED').length };
}

// ---------- exceptions and regularisation ----------

function regularisationView(item: RegularisationRecord, employees: Map<string, EmployeeRecord>, sites: SiteMap, people: Awaited<ReturnType<typeof loadPeople>>, actor: HrActor) {
  const employee = employees.get(item.employeeId);
  const own = employee?.userId === actor.userId;
  return {
    id: item.id,
    employee: employee ? employeeBrief(employee) : null,
    workDate: item.workDate,
    site: item.siteId ? (sites.get(item.siteId) ?? null) : null,
    inTime: item.inTime,
    outTime: item.outTime,
    reason: item.reason,
    status: item.status,
    decidedBy: maybePerson(people, item.decidedById),
    decidedAt: item.decidedAt,
    remarks: item.remarks,
    createdAt: item.createdAt,
    can: { decide: item.status === 'PENDING' && actor.hrAttendance && !own, cancel: item.status === 'PENDING' && own },
  };
}

async function regularisationViews(store: DataStore, tenantId: string, actor: HrActor, items: readonly RegularisationRecord[]) {
  const [employees, sites, people] = await Promise.all([
    store.hr.employees.list(tenantId),
    siteMap(store, tenantId),
    loadPeople(store, items.map((item) => item.decidedById)),
  ]);
  const map = new Map(employees.map((employee) => [employee.id, employee]));
  return items.map((item) => regularisationView(item, map, sites, people, actor));
}

/** Out-of-geofence punches and regularisation requests waiting for HR. */
export async function attendanceExceptions(store: DataStore, tenantId: string, actor: HrActor) {
  ensure(actor.hrAttendance || actor.hrRead || actor.hrManage, 'You do not have access to attendance exceptions.');
  const [punches, regularisations, employees, sites] = await Promise.all([
    store.hr.punches.list(tenantId, { where: { status: 'EXCEPTION' } }),
    store.hr.regularisations.list(tenantId, { where: { status: 'PENDING' } }),
    store.hr.employees.list(tenantId),
    siteMap(store, tenantId),
  ]);
  const map = new Map(employees.map((employee) => [employee.id, employee]));
  return {
    punches: punches.map((item) => ({ ...punchView(item, sites, map, new Map()), can: { decide: actor.hrAttendance && map.get(item.employeeId)?.userId !== actor.userId } })),
    regularisations: await regularisationViews(store, tenantId, actor, regularisations),
  };
}

export async function decidePunch(store: DataStore, tenantId: string, actor: HrActor, id: string, input: DecisionInput, meta: RequestMeta) {
  ensure(actor.hrAttendance, 'You cannot review attendance exceptions.');
  const record = (await store.hr.punches.findById(tenantId, id)) ?? notFound('That punch');
  if (record.status !== 'EXCEPTION') {
    invalid('INVALID_STATE', 'This punch is not waiting for review.');
  }
  const employee = await requireEmployee(store, tenantId, record.employeeId);
  if (employee.userId === actor.userId) {
    throw new AppError(403, 'SAME_PERSON', 'You cannot review your own punch.');
  }
  await store.transaction(async (transaction) => {
    await transaction.hr.punches.update(tenantId, id, { status: input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED', decidedById: actor.userId, decidedAt: new Date(), remarks: input.remarks });
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: `hr.attendance.punch_${input.decision.toLowerCase()}`, entityType: 'attendance_punch', entityId: id, meta });
  });
  return attendanceExceptions(store, tenantId, actor);
}

export async function requestRegularisation(store: DataStore, tenantId: string, actor: HrActor, input: RegularisationInput, meta: RequestMeta) {
  const employee = await requireSelf(store, tenantId, actor);
  const today = localToday();
  if (input.workDate > today) {
    invalid('FUTURE_DATE', 'You can only regularise today or an earlier date.');
  }
  if (input.workDate < addDays(today, -60)) {
    invalid('TOO_OLD', 'Regularisation is allowed for the last 60 days only.');
  }
  if (!isEmployedOn(employee, input.workDate)) {
    invalid('NOT_EMPLOYED', 'You were not on the employee roll that day.');
  }
  if (input.siteId) {
    const assignments = await store.hr.assignments.list(tenantId, { where: { employeeId: employee.id, siteId: input.siteId } });
    if (!assignments.some((assignment) => isAssignmentActiveOn(assignment, input.workDate))) {
      invalid('SITE_NOT_ASSIGNED', 'You were not assigned to that site on that date.');
    }
  }
  const existing = await store.hr.regularisations.list(tenantId, { where: { employeeId: employee.id, workDate: input.workDate, status: ['PENDING', 'APPROVED'] } });
  if (existing.length > 0) {
    throw new AppError(409, 'ALREADY_REQUESTED', `There is already a ${existing[0]!.status.toLowerCase()} regularisation for ${input.workDate}.`);
  }
  const record = await store.transaction(async (transaction) => {
    const created = await transaction.hr.regularisations.insert({
      tenantId,
      employeeId: employee.id,
      ...input,
      status: 'PENDING',
      decidedById: null,
      decidedAt: null,
      remarks: null,
    });
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.attendance.regularise', entityType: 'attendance_regularisation', entityId: created.id, meta, extra: { date: input.workDate } });
    return created;
  });
  return (await regularisationViews(store, tenantId, actor, [record]))[0]!;
}

export async function decideRegularisation(store: DataStore, tenantId: string, actor: HrActor, id: string, input: DecisionInput, meta: RequestMeta) {
  ensure(actor.hrAttendance, 'You cannot decide regularisations.');
  const record = (await store.hr.regularisations.findById(tenantId, id)) ?? notFound('That regularisation');
  if (record.status !== 'PENDING') {
    invalid('INVALID_STATE', 'This regularisation has already been decided.');
  }
  const employee = await requireEmployee(store, tenantId, record.employeeId);
  if (employee.userId === actor.userId) {
    throw new AppError(403, 'SAME_PERSON', 'You cannot decide your own regularisation.');
  }
  await store.transaction(async (transaction) => {
    await transaction.hr.regularisations.update(tenantId, id, { status: input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED', decidedById: actor.userId, decidedAt: new Date(), remarks: input.remarks });
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: `hr.attendance.regularise_${input.decision.toLowerCase()}`, entityType: 'attendance_regularisation', entityId: id, meta });
  });
  return attendanceExceptions(store, tenantId, actor);
}

export async function cancelRegularisation(store: DataStore, tenantId: string, actor: HrActor, id: string, meta: RequestMeta) {
  const employee = await requireSelf(store, tenantId, actor);
  const record = (await store.hr.regularisations.findById(tenantId, id)) ?? notFound('That regularisation');
  ensure(record.employeeId === employee.id && record.status === 'PENDING', 'Only your own pending request can be cancelled.');
  await store.transaction(async (transaction) => {
    await transaction.hr.regularisations.update(tenantId, id, { status: 'CANCELLED' });
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.attendance.regularise_cancel', entityType: 'attendance_regularisation', entityId: id, meta });
  });
  return myWorkspace(store, tenantId, actor);
}

// ---------- dashboards ----------

/** BRD 15: headcount, today's attendance and HR queues. */
export async function hrSummary(store: DataStore, tenantId: string, actor: HrActor) {
  ensureHrReader(actor);
  const today = localToday();
  const [employees, masters, siteRequests, exceptions, regularisations, pendingLeave] = await Promise.all([
    store.hr.employees.list(tenantId),
    store.hr.masters.list(tenantId, { where: { kind: 'DEPARTMENT' } }),
    store.hr.assignments.list(tenantId, { where: { status: 'REQUESTED' } }),
    store.hr.punches.list(tenantId, { where: { status: 'EXCEPTION' } }),
    store.hr.regularisations.list(tenantId, { where: { status: 'PENDING' } }),
    store.hr.leaveRequests.list(tenantId, { where: { status: 'PENDING' } }),
  ]);
  const onRoll = employees.filter((employee) => isEmployedOn(employee, today));
  const dayOf = await daysFor(store, tenantId, onRoll, today, today);
  const days = onRoll.map((employee) => dayOf(employee, today));
  const count = (...statuses: DayAttendance['status'][]) => days.filter((day) => statuses.includes(day.status)).length;
  const departmentNames = new Map(masters.map((master) => [master.id, master.name]));
  const byDepartment = new Map<string, number>();
  for (const employee of onRoll) {
    const label = employee.departmentId ? (departmentNames.get(employee.departmentId) ?? 'Other') : 'Unassigned';
    byDepartment.set(label, (byDepartment.get(label) ?? 0) + 1);
  }
  const statuses = employees.map((employee) => displayStatus(employee, today));
  return {
    date: today,
    headcount: {
      active: onRoll.length,
      onNotice: statuses.filter((status) => status === 'ON_NOTICE').length,
      separated: statuses.filter((status) => status === 'SEPARATED').length,
      noLogin: onRoll.filter((employee) => employee.userId === null).length,
      byDepartment: [...byDepartment.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    },
    today: {
      present: count('PRESENT', 'IN_PROGRESS'),
      late: days.filter((day) => day.late).length,
      onLeave: count('ON_LEAVE'),
      notMarked: count('NOT_MARKED'),
      pendingReview: count('PENDING_REVIEW'),
      off: count('HOLIDAY', 'WEEKLY_OFF'),
    },
    queues: {
      siteRequests: siteRequests.length,
      punchExceptions: exceptions.length,
      regularisations: regularisations.length,
      leave: pendingLeave.length,
    },
    payroll: await payrollStatus(store, tenantId),
    can: { manage: actor.hrManage, attendance: actor.hrAttendance, leave: actor.leaveApprove },
  };
}

/** Employee self-service (BRD 15): today, sites, punches, leave and requests. */
export async function myWorkspace(store: DataStore, tenantId: string, actor: HrActor) {
  const employee = await employeeOfUser(store, tenantId, actor.userId);
  if (!employee) {
    return { employee: null };
  }
  const today = localToday();
  const [assignments, sites, leaveTypes, balances, leaveRequests, regularisations, todays, reports, masters] = await Promise.all([
    store.hr.assignments.list(tenantId, { where: { employeeId: employee.id } }),
    store.hr.sites.list(tenantId, { where: { status: 'ACTIVE' } }),
    store.hr.leaveTypes.list(tenantId, { where: { status: 'ACTIVE' } }),
    leaveBalances(store, tenantId, employee, Number(today.slice(0, 4))),
    store.hr.leaveRequests.list(tenantId, { where: { employeeId: employee.id } }),
    store.hr.regularisations.list(tenantId, { where: { employeeId: employee.id } }),
    store.hr.punches.list(tenantId, { where: { employeeId: employee.id, workDate: today } }),
    store.hr.employees.list(tenantId, { where: { managerId: employee.id } }),
    store.hr.masters.list(tenantId),
  ]);
  const dayOf = await daysFor(store, tenantId, [employee], today, today);
  const siteLookup = new Map(sites.map((site) => [site.id, siteBrief(site)]));
  const assignmentRows = await assignmentViews(store, tenantId, [...assignments].reverse());
  const teamPending = reports.length
    ? await store.hr.leaveRequests.list(tenantId, { where: { employeeId: reports.map((report) => report.id), status: 'PENDING' } })
    : [];
  const names = new Map(masters.map((master) => [master.id, master.name]));
  const manager = employee.managerId ? await store.hr.employees.findById(tenantId, employee.managerId) : null;
  const last = [...todays].filter((item) => item.status !== 'REJECTED').sort((a, b) => a.punchedAt.getTime() - b.punchedAt.getTime()).at(-1);
  return {
    employee: {
      ...employeeBrief(employee),
      email: employee.email,
      mobile: employee.mobile,
      joiningDate: employee.joiningDate,
      employmentType: employee.employmentType,
      department: employee.departmentId ? (names.get(employee.departmentId) ?? null) : null,
      designation: employee.designationId ? (names.get(employee.designationId) ?? null) : null,
      manager: manager ? { ...employeeBrief(manager), name: fullName(manager) } : null,
      status: displayStatus(employee, today),
    },
    today: {
      ...dayOf(employee, today),
      punchedIn: last?.type === 'IN',
      punches: [...todays].sort((a, b) => a.punchedAt.getTime() - b.punchedAt.getTime()).map((item) => punchView(item, siteLookup, new Map([[employee.id, employee]]), new Map())),
    },
    punchSites: assignmentRows.filter((row) => row.activeToday && row.site && siteLookup.has(row.site.id)).map((row) => row.site!),
    assignments: assignmentRows,
    requestableSites: sites.map((site) => siteBrief(site)),
    leaveTypes: leaveTypes.map(leaveTypeView),
    leaveBalances: balances,
    leaveRequests: await leaveViews(store, tenantId, actor, [...leaveRequests].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 50)),
    regularisations: await regularisationViews(store, tenantId, actor, [...regularisations].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 30)),
    team: {
      reports: reports.filter((report) => displayStatus(report, today) !== 'SEPARATED').map(employeeBrief),
      pendingLeave: await leaveViews(store, tenantId, actor, teamPending),
    },
  };
}

export async function myMonth(store: DataStore, tenantId: string, actor: HrActor, month: string | undefined) {
  const employee = await requireSelf(store, tenantId, actor);
  return monthFor(store, tenantId, employee, month ?? localToday().slice(0, 7));
}
