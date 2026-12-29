import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { EmployeeEventType, EmployeeRecord, SiteAssignmentRecord } from '../../../shared/types/hr.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { loadPeople, maybePerson, personOf } from '../../../shared/utils/people.js';
import type {
  AllocationInput,
  AssignmentInput,
  DecisionInput,
  EmployeeChangeInput,
  EmployeeInput,
  EmployeeListInput,
  EmployeeUpdateInput,
  RejoinInput,
  SeparationInput,
  SiteRequestInput,
} from '../validators/hr.schema.js';
import {
  addDays,
  auditWrite,
  displayStatus,
  employeeBrief,
  employeeOfUser,
  ensure,
  ensureHrReader,
  fullName,
  invalid,
  isAssignmentActiveOn,
  isEmployedOn,
  localToday,
  notFound,
  requireEmployee,
  requireMaster,
  requireSelf,
  requireSite,
  siteBrief,
  type HrActor,
} from './hr-shared.js';
import { leaveBalances } from './leave.service.js';

export function formatEmployeeCode(sequence: number): string {
  return `EMP-${String(sequence).padStart(4, '0')}`;
}

// ---------- presentation ----------

async function lookups(store: DataStore, tenantId: string) {
  const [masters, employees, sites] = await Promise.all([store.hr.masters.list(tenantId), store.hr.employees.list(tenantId), store.hr.sites.list(tenantId)]);
  return {
    masters: new Map(masters.map((master) => [master.id, { id: master.id, name: master.name }])),
    employees: new Map(employees.map((employee) => [employee.id, employee])),
    sites: new Map(sites.map((site) => [site.id, site])),
  };
}

type Lookups = Awaited<ReturnType<typeof lookups>>;

function listItem(employee: EmployeeRecord, refs: Lookups, today: string, siteNames: string[]) {
  const manager = employee.managerId ? refs.employees.get(employee.managerId) : undefined;
  return {
    id: employee.id,
    code: employee.code,
    name: fullName(employee),
    email: employee.email,
    mobile: employee.mobile,
    employmentType: employee.employmentType,
    joiningDate: employee.joiningDate,
    department: employee.departmentId ? (refs.masters.get(employee.departmentId) ?? null) : null,
    designation: employee.designationId ? (refs.masters.get(employee.designationId) ?? null) : null,
    manager: manager ? employeeBrief(manager) : null,
    status: displayStatus(employee, today),
    separationDate: employee.separationDate,
    hasLogin: employee.userId !== null,
    sites: siteNames,
  };
}

function assignmentView(assignment: SiteAssignmentRecord, refs: Lookups, people: Awaited<ReturnType<typeof loadPeople>>, today: string) {
  const site = refs.sites.get(assignment.siteId);
  const employee = refs.employees.get(assignment.employeeId);
  return {
    id: assignment.id,
    employee: employee ? employeeBrief(employee) : null,
    site: site ? { ...siteBrief(site), mapped: site.latitude !== null && site.longitude !== null, radiusM: site.radiusM } : null,
    validFrom: assignment.validFrom,
    validTo: assignment.validTo,
    status: assignment.status,
    activeToday: isAssignmentActiveOn(assignment, today),
    reason: assignment.reason,
    requestedBy: personOf(people, assignment.requestedById),
    decidedBy: maybePerson(people, assignment.decidedById),
    decidedAt: assignment.decidedAt,
    remarks: assignment.remarks,
    createdAt: assignment.createdAt,
  };
}

export async function assignmentViews(store: DataStore, tenantId: string, assignments: readonly SiteAssignmentRecord[]) {
  const [refs, people] = await Promise.all([
    lookups(store, tenantId),
    loadPeople(store, assignments.flatMap((assignment) => [assignment.requestedById, assignment.decidedById])),
  ]);
  const today = localToday();
  return assignments.map((assignment) => assignmentView(assignment, refs, people, today));
}

// ---------- directory ----------

export async function listEmployees(store: DataStore, tenantId: string, actor: HrActor, query: EmployeeListInput) {
  ensureHrReader(actor);
  const today = localToday();
  const [refs, assignments] = await Promise.all([lookups(store, tenantId), store.hr.assignments.list(tenantId, { where: { status: ['ACTIVE', 'ENDED'] } })]);
  const activeSites = new Map<string, string[]>();
  for (const assignment of assignments.filter((item) => isAssignmentActiveOn(item, today))) {
    activeSites.set(assignment.employeeId, [...(activeSites.get(assignment.employeeId) ?? []), assignment.siteId]);
  }
  const needle = query.q?.toLowerCase() ?? null;
  const rows = [...refs.employees.values()]
    .filter(
      (employee) =>
        (!query.status || displayStatus(employee, today) === query.status) &&
        (!query.departmentId || employee.departmentId === query.departmentId) &&
        (!query.siteId || (activeSites.get(employee.id) ?? []).includes(query.siteId)) &&
        (!needle ||
          [employee.code, fullName(employee), employee.email ?? '', employee.mobile ?? ''].some((value) => value.toLowerCase().includes(needle))),
    )
    .sort((a, b) => a.code.localeCompare(b.code));
  const start = (query.page - 1) * query.pageSize;
  return {
    employees: rows.slice(start, start + query.pageSize).map((employee) =>
      listItem(
        employee,
        refs,
        today,
        (activeSites.get(employee.id) ?? []).map((siteId) => refs.sites.get(siteId)?.code ?? '?'),
      ),
    ),
    page: query.page,
    pageSize: query.pageSize,
    total: rows.length,
    can: { manage: actor.hrManage },
  };
}

/** Company members with a login who are not yet linked to an employee. */
export async function linkableUsers(store: DataStore, tenantId: string, actor: HrActor) {
  ensure(actor.hrManage, 'You cannot link logins to employees.');
  const [members, employees] = await Promise.all([store.leads.listOwners(tenantId), store.hr.employees.list(tenantId)]);
  const linked = new Set(employees.flatMap((employee) => (employee.userId ? [employee.userId] : [])));
  return members
    .filter((member) => !linked.has(member.id))
    .map((member) => ({ id: member.id, email: member.email, name: [member.firstName, member.lastName].filter(Boolean).join(' ') || member.email }));
}

export async function getEmployee(store: DataStore, tenantId: string, actor: HrActor, id: string) {
  const employee = await requireEmployee(store, tenantId, id);
  const self = await employeeOfUser(store, tenantId, actor.userId);
  const isManager = self !== null && employee.managerId === self.id;
  ensure(actor.hrRead || actor.hrManage || actor.hrAttendance || actor.leaveApprove || isManager || self?.id === id, 'You cannot view this employee.');
  const today = localToday();
  const [refs, events, assignments, balances] = await Promise.all([
    lookups(store, tenantId),
    store.hr.events.list(tenantId, { where: { employeeId: id } }),
    store.hr.assignments.list(tenantId, { where: { employeeId: id } }),
    leaveBalances(store, tenantId, employee, Number(today.slice(0, 4))),
  ]);
  const people = await loadPeople(store, [employee.userId, ...events.map((event) => event.actorUserId), ...assignments.flatMap((item) => [item.requestedById, item.decidedById])]);
  const reports = [...refs.employees.values()].filter((item) => item.managerId === id && displayStatus(item, today) !== 'SEPARATED');
  return {
    employee: {
      ...listItem(employee, refs, today, []),
      firstName: employee.firstName,
      lastName: employee.lastName,
      dateOfBirth: employee.dateOfBirth,
      gender: employee.gender,
      address: employee.address,
      emergencyContact: employee.emergencyContact,
      separationReason: employee.separationReason,
      departmentId: employee.departmentId,
      designationId: employee.designationId,
      managerId: employee.managerId,
      user: employee.userId ? personOf(people, employee.userId) : null,
      createdAt: employee.createdAt,
    },
    reports: reports.map(employeeBrief),
    assignments: [...assignments].reverse().map((assignment) => assignmentView(assignment, refs, people, today)),
    events: [...events]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((event) => ({ id: event.id, type: event.type, effectiveDate: event.effectiveDate, details: event.details, by: personOf(people, event.actorUserId), at: event.createdAt })),
    leaveBalances: balances,
    can: {
      manage: actor.hrManage,
      separate: actor.hrManage && employee.status !== 'SEPARATED',
      rejoin: actor.hrManage && employee.status !== 'ACTIVE',
    },
  };
}

// ---------- lifecycle ----------

async function checkUserLink(store: DataStore, tenantId: string, userId: string | null, employeeId: string | null) {
  if (!userId) {
    return;
  }
  const members = await store.leads.listOwners(tenantId);
  if (!members.some((member) => member.id === userId)) {
    invalid('INVALID_USER', 'That login is not an active member of this company.');
  }
  const [linked] = await store.hr.employees.list(tenantId, { where: { userId } });
  if (linked && linked.id !== employeeId) {
    throw new AppError(409, 'USER_ALREADY_LINKED', `That login is already linked to ${linked.code} ${fullName(linked)}.`);
  }
}

/** A manager must be a current employee and cannot be the employee or anyone who reports up to them. */
async function checkManager(store: DataStore, tenantId: string, managerId: string | null, employeeId: string | null) {
  if (!managerId) {
    return;
  }
  const manager = await store.hr.employees.findById(tenantId, managerId);
  if (!manager || manager.status === 'SEPARATED') {
    invalid('INVALID_MANAGER', 'Choose a current employee as the reporting manager.');
  }
  if (employeeId === null) {
    return;
  }
  const all = new Map((await store.hr.employees.list(tenantId)).map((employee) => [employee.id, employee]));
  for (let cursor: string | null = managerId, steps = 0; cursor && steps < 100; steps += 1) {
    if (cursor === employeeId) {
      invalid('MANAGER_CYCLE', 'An employee cannot report to themselves or to someone who reports to them.');
    }
    cursor = all.get(cursor)?.managerId ?? null;
  }
}

async function addEvent(transaction: DataStore, tenantId: string, employeeId: string, type: EmployeeEventType, effectiveDate: string, details: string, actorUserId: string) {
  await transaction.hr.events.insert({ tenantId, employeeId, type, effectiveDate, details, actorUserId });
}

export async function createEmployee(store: DataStore, tenantId: string, actor: HrActor, input: EmployeeInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot add employees.');
  if (input.departmentId) await requireMaster(store, tenantId, input.departmentId, 'DEPARTMENT');
  if (input.designationId) await requireMaster(store, tenantId, input.designationId, 'DESIGNATION');
  await checkManager(store, tenantId, input.managerId, null);
  await checkUserLink(store, tenantId, input.userId, null);
  const id = await store.transaction(async (transaction) => {
    const code = formatEmployeeCode(await transaction.sequences.next(tenantId, 'EMPLOYEE', 0));
    const employee = await transaction.hr.employees.insert({
      tenantId,
      code,
      ...input,
      status: 'ACTIVE',
      separationDate: null,
      separationReason: null,
      createdById: actor.userId,
    });
    await addEvent(transaction, tenantId, employee.id, 'ONBOARDED', employee.joiningDate, `Joined as ${input.employmentType.toLowerCase()} employee.`, actor.userId);
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.employee.create', entityType: 'employee', entityId: employee.id, meta, extra: { code } });
    return employee.id;
  });
  return getEmployee(store, tenantId, actor, id);
}

const PROFILE_LABELS: Record<keyof EmployeeUpdateInput, string> = {
  firstName: 'first name',
  lastName: 'last name',
  email: 'email',
  mobile: 'mobile',
  dateOfBirth: 'date of birth',
  gender: 'gender',
  address: 'address',
  emergencyContact: 'emergency contact',
  employmentType: 'employment type',
  userId: 'login',
  joiningDate: 'joining date',
};

export async function updateEmployee(store: DataStore, tenantId: string, actor: HrActor, id: string, input: EmployeeUpdateInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot edit employees.');
  const current = await requireEmployee(store, tenantId, id);
  await checkUserLink(store, tenantId, input.userId, id);
  const changed = (Object.keys(PROFILE_LABELS) as (keyof EmployeeUpdateInput)[]).filter((key) => (current[key] ?? null) !== (input[key] ?? null));
  if (changed.length > 0) {
    await store.transaction(async (transaction) => {
      await transaction.hr.employees.update(tenantId, id, input);
      await addEvent(transaction, tenantId, id, 'UPDATED', localToday(), `Updated ${changed.map((key) => PROFILE_LABELS[key]).join(', ')}.`, actor.userId);
      await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.employee.update', entityType: 'employee', entityId: id, meta, extra: { fields: changed.join(',') } });
    });
  }
  return getEmployee(store, tenantId, actor, id);
}

/** Transfer (department or manager) and role change (designation), with an effective date. */
export async function changeEmployee(store: DataStore, tenantId: string, actor: HrActor, id: string, input: EmployeeChangeInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot transfer employees or change roles.');
  const employee = await requireEmployee(store, tenantId, id);
  if (employee.status === 'SEPARATED') {
    invalid('EMPLOYEE_SEPARATED', 'Rejoin the employee before changing their role.');
  }
  if (input.departmentId && input.departmentId !== employee.departmentId) await requireMaster(store, tenantId, input.departmentId, 'DEPARTMENT');
  if (input.designationId && input.designationId !== employee.designationId) await requireMaster(store, tenantId, input.designationId, 'DESIGNATION');
  if (input.managerId !== employee.managerId) await checkManager(store, tenantId, input.managerId, id);
  const masters = new Map((await store.hr.masters.list(tenantId)).map((master) => [master.id, master.name]));
  const managers = new Map((await store.hr.employees.list(tenantId)).map((item) => [item.id, `${item.code} ${fullName(item)}`]));
  const label = (map: Map<string, string>, value: string | null) => (value ? (map.get(value) ?? '?') : 'none');

  const transfer: string[] = [];
  if (input.departmentId !== employee.departmentId) transfer.push(`Department ${label(masters, employee.departmentId)} → ${label(masters, input.departmentId)}`);
  if (input.managerId !== employee.managerId) transfer.push(`Manager ${label(managers, employee.managerId)} → ${label(managers, input.managerId)}`);
  const role = input.designationId !== employee.designationId ? `Designation ${label(masters, employee.designationId)} → ${label(masters, input.designationId)}` : null;
  if (transfer.length === 0 && !role) {
    invalid('NO_CHANGE', 'Nothing changed. Choose a new department, designation or manager.');
  }
  const note = input.remarks ? ` ${input.remarks}` : '';
  await store.transaction(async (transaction) => {
    await transaction.hr.employees.update(tenantId, id, { departmentId: input.departmentId, designationId: input.designationId, managerId: input.managerId });
    if (transfer.length > 0) await addEvent(transaction, tenantId, id, 'TRANSFERRED', input.effectiveDate, `${transfer.join('; ')}.${note}`, actor.userId);
    if (role) await addEvent(transaction, tenantId, id, 'ROLE_CHANGED', input.effectiveDate, `${role}.${note}`, actor.userId);
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.employee.change', entityType: 'employee', entityId: id, meta, extra: { effectiveDate: input.effectiveDate } });
  });
  return getEmployee(store, tenantId, actor, id);
}

/** Records the last working day. Site access ends that day; pending leave after it is cancelled. */
export async function separateEmployee(store: DataStore, tenantId: string, actor: HrActor, id: string, input: SeparationInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot record separations.');
  const employee = await requireEmployee(store, tenantId, id);
  if (employee.status === 'SEPARATED') {
    invalid('ALREADY_SEPARATED', 'This employee has already left.');
  }
  if (input.separationDate < employee.joiningDate) {
    invalid('INVALID_DATE', 'The last working day cannot be before the joining date.');
  }
  const today = localToday();
  await store.transaction(async (transaction) => {
    await transaction.hr.employees.update(tenantId, id, {
      status: input.separationDate < today ? 'SEPARATED' : 'ON_NOTICE',
      separationDate: input.separationDate,
      separationReason: input.reason,
    });
    const assignments = await transaction.hr.assignments.list(tenantId, { where: { employeeId: id, status: ['ACTIVE', 'REQUESTED'] } });
    for (const assignment of assignments) {
      if (assignment.status === 'REQUESTED') {
        await transaction.hr.assignments.update(tenantId, assignment.id, { status: 'REJECTED', decidedById: actor.userId, decidedAt: new Date(), remarks: 'Employee is leaving.' });
      } else if (assignment.validTo === null || assignment.validTo > input.separationDate) {
        await transaction.hr.assignments.update(tenantId, assignment.id, {
          validTo: input.separationDate < assignment.validFrom ? assignment.validFrom : input.separationDate,
          status: 'ENDED',
        });
      }
    }
    const leaves = await transaction.hr.leaveRequests.list(tenantId, { where: { employeeId: id, status: ['PENDING', 'APPROVED'] } });
    for (const leave of leaves.filter((item) => item.fromDate > input.separationDate)) {
      await transaction.hr.leaveRequests.update(tenantId, leave.id, { status: 'CANCELLED', remarks: 'Cancelled: employee is leaving.' });
    }
    await addEvent(transaction, tenantId, id, 'SEPARATED', input.separationDate, `Last working day ${input.separationDate}. ${input.reason}`, actor.userId);
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.employee.separate', entityType: 'employee', entityId: id, meta, extra: { separationDate: input.separationDate } });
  });
  return getEmployee(store, tenantId, actor, id);
}

export async function rejoinEmployee(store: DataStore, tenantId: string, actor: HrActor, id: string, input: RejoinInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot record rejoining.');
  const employee = await requireEmployee(store, tenantId, id);
  if (employee.status === 'ACTIVE') {
    invalid('ALREADY_ACTIVE', 'This employee is already active.');
  }
  if (employee.separationDate && input.rejoinDate <= employee.separationDate && employee.status === 'SEPARATED') {
    invalid('INVALID_DATE', 'The rejoining date must be after the last working day.');
  }
  const withdrawn = employee.status === 'ON_NOTICE' && employee.separationDate !== null && employee.separationDate >= input.rejoinDate;
  await store.transaction(async (transaction) => {
    await transaction.hr.employees.update(tenantId, id, { status: 'ACTIVE', separationDate: null, separationReason: null });
    const details = withdrawn ? 'Resignation withdrawn; continues employment.' : `Rejoined on ${input.rejoinDate}.`;
    await addEvent(transaction, tenantId, id, 'REJOINED', input.rejoinDate, `${details}${input.remarks ? ` ${input.remarks}` : ''} Assign sites again if needed.`, actor.userId);
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.employee.rejoin', entityType: 'employee', entityId: id, meta, extra: { rejoinDate: input.rejoinDate } });
  });
  return getEmployee(store, tenantId, actor, id);
}

export async function setAllocation(store: DataStore, tenantId: string, actor: HrActor, id: string, input: AllocationInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot change leave entitlements.');
  await requireEmployee(store, tenantId, id);
  const type = await store.hr.leaveTypes.findById(tenantId, input.leaveTypeId);
  if (!type) {
    invalid('INVALID_LEAVE_TYPE', 'Choose a leave type.');
  }
  await store.transaction(async (transaction) => {
    const [existing] = await transaction.hr.allocations.list(tenantId, { where: { employeeId: id, leaveTypeId: input.leaveTypeId, year: input.year } });
    if (existing) {
      await transaction.hr.allocations.update(tenantId, existing.id, { days: input.days });
    } else {
      await transaction.hr.allocations.insert({ tenantId, employeeId: id, leaveTypeId: input.leaveTypeId, year: input.year, days: input.days });
    }
    await auditWrite(transaction, {
      tenantId,
      actorUserId: actor.userId,
      action: 'hr.leave.allocation',
      entityType: 'employee',
      entityId: id,
      meta,
      extra: { leaveType: type.code, year: String(input.year), days: String(input.days) },
    });
  });
  return getEmployee(store, tenantId, actor, id);
}

// ---------- site assignments ----------

function overlaps(a: { validFrom: string; validTo: string | null }, b: { validFrom: string; validTo: string | null }) {
  return a.validFrom <= (b.validTo ?? '9999-12-31') && b.validFrom <= (a.validTo ?? '9999-12-31');
}

async function assertNoOverlap(store: DataStore, tenantId: string, employeeId: string, siteId: string, range: { validFrom: string; validTo: string | null }) {
  const existing = await store.hr.assignments.list(tenantId, { where: { employeeId, siteId, status: ['ACTIVE', 'ENDED', 'REQUESTED'] } });
  const clash = existing.find((assignment) => overlaps(assignment, range));
  if (clash) {
    throw new AppError(
      409,
      'ASSIGNMENT_OVERLAP',
      clash.status === 'REQUESTED' ? 'There is already a pending request for this site.' : 'The employee is already assigned to this site for those dates.',
    );
  }
}

/** HR assigns an employee to a site; the assignment is active straight away. */
export async function assignSite(store: DataStore, tenantId: string, actor: HrActor, input: AssignmentInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot assign sites.');
  const employee = await requireEmployee(store, tenantId, input.employeeId);
  if (employee.status === 'SEPARATED' || (employee.separationDate !== null && input.validFrom > employee.separationDate)) {
    invalid('EMPLOYEE_SEPARATED', 'This employee is not employed on those dates.');
  }
  const site = await requireSite(store, tenantId, input.siteId);
  await assertNoOverlap(store, tenantId, employee.id, site.id, input);
  const assignment = await store.transaction(async (transaction) => {
    const record = await transaction.hr.assignments.insert({
      tenantId,
      employeeId: employee.id,
      siteId: site.id,
      validFrom: input.validFrom,
      validTo: input.validTo,
      status: 'ACTIVE',
      reason: null,
      requestedById: actor.userId,
      decidedById: actor.userId,
      decidedAt: new Date(),
      remarks: null,
    });
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.site.assign', entityType: 'site_assignment', entityId: record.id, meta, extra: { employee: employee.code, site: site.code } });
    return record;
  });
  return (await assignmentViews(store, tenantId, [assignment]))[0]!;
}

export async function endAssignment(store: DataStore, tenantId: string, actor: HrActor, id: string, validTo: string, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot end site assignments.');
  const assignment = (await store.hr.assignments.findById(tenantId, id)) ?? notFound('That assignment');
  if (assignment.status !== 'ACTIVE') {
    invalid('INVALID_STATE', 'Only an active assignment can be ended.');
  }
  if (validTo < addDays(assignment.validFrom, -1)) {
    invalid('INVALID_DATE', 'The last day cannot be before the assignment started.');
  }
  const updated = await store.transaction(async (transaction) => {
    const record = (await transaction.hr.assignments.update(tenantId, id, { validTo, status: 'ENDED' }))!;
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.site.end', entityType: 'site_assignment', entityId: id, meta, extra: { validTo } });
    return record;
  });
  return (await assignmentViews(store, tenantId, [updated]))[0]!;
}

/** An employee asks for access to an additional site; HR decides. */
export async function requestSiteAccess(store: DataStore, tenantId: string, actor: HrActor, input: SiteRequestInput, meta: RequestMeta) {
  const employee = await requireSelf(store, tenantId, actor);
  if (!isEmployedOn(employee, input.validFrom)) {
    invalid('EMPLOYEE_SEPARATED', 'You are not employed on that start date.');
  }
  const site = await requireSite(store, tenantId, input.siteId);
  await assertNoOverlap(store, tenantId, employee.id, site.id, input);
  const assignment = await store.transaction(async (transaction) => {
    const record = await transaction.hr.assignments.insert({
      tenantId,
      employeeId: employee.id,
      siteId: site.id,
      validFrom: input.validFrom,
      validTo: input.validTo,
      status: 'REQUESTED',
      reason: input.reason,
      requestedById: actor.userId,
      decidedById: null,
      decidedAt: null,
      remarks: null,
    });
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.site.request', entityType: 'site_assignment', entityId: record.id, meta, extra: { site: site.code } });
    return record;
  });
  return (await assignmentViews(store, tenantId, [assignment]))[0]!;
}

export async function decideSiteRequest(store: DataStore, tenantId: string, actor: HrActor, id: string, input: DecisionInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot approve site access.');
  const assignment = (await store.hr.assignments.findById(tenantId, id)) ?? notFound('That site request');
  if (assignment.status !== 'REQUESTED') {
    invalid('INVALID_STATE', 'This request has already been decided.');
  }
  const employee = await requireEmployee(store, tenantId, assignment.employeeId);
  if (employee.userId === actor.userId) {
    throw new AppError(403, 'SAME_PERSON', 'You cannot approve your own site access request.');
  }
  const updated = await store.transaction(async (transaction) => {
    const record = (await transaction.hr.assignments.update(tenantId, id, {
      status: input.decision === 'APPROVE' ? 'ACTIVE' : 'REJECTED',
      decidedById: actor.userId,
      decidedAt: new Date(),
      remarks: input.remarks,
    }))!;
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: `hr.site.request.${input.decision.toLowerCase()}`, entityType: 'site_assignment', entityId: id, meta });
    return record;
  });
  return (await assignmentViews(store, tenantId, [updated]))[0]!;
}

export async function listSiteRequests(store: DataStore, tenantId: string, actor: HrActor, status: SiteAssignmentRecord['status'] | null) {
  ensureHrReader(actor);
  const rows = await store.hr.assignments.list(tenantId, { where: { status: status ?? 'REQUESTED' } });
  return { requests: await assignmentViews(store, tenantId, [...rows].reverse()), can: { decide: actor.hrManage } };
}
