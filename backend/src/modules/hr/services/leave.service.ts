import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { EmployeeRecord, HrRequestStatus, LeaveRequestRecord } from '../../../shared/types/hr.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { loadPeople, maybePerson, personOf } from '../../../shared/utils/people.js';
import { documentCode } from '../../opportunities/services/bd-shared.js';
import type { DecisionInput, LeaveListInput, LeaveRequestInput } from '../validators/hr.schema.js';
import {
  auditWrite,
  employeeBrief,
  employeeOfUser,
  ensure,
  invalid,
  isEmployedOn,
  leaveDays,
  loadCalendar,
  localToday,
  notFound,
  requireEmployee,
  requireSelf,
  type HrActor,
} from './hr-shared.js';

const LIVE: HrRequestStatus[] = ['PENDING', 'APPROVED'];

export type LeaveBalance = {
  leaveType: { id: string; code: string; name: string; paid: boolean; allowHalfDay: boolean };
  year: number;
  entitlement: number;
  /** True when the type has no quota (e.g. loss of pay). */
  unlimited: boolean;
  taken: number;
  pending: number;
  available: number | null;
};

/** Entitlement (allocation override or the type's annual days) less approved and pending leave in the year. */
export async function leaveBalances(store: DataStore, tenantId: string, employee: EmployeeRecord, year: number): Promise<LeaveBalance[]> {
  const [types, allocations, requests] = await Promise.all([
    store.hr.leaveTypes.list(tenantId, { where: { status: 'ACTIVE' } }),
    store.hr.allocations.list(tenantId, { where: { employeeId: employee.id, year } }),
    store.hr.leaveRequests.list(tenantId, { where: { employeeId: employee.id, status: LIVE }, range: { field: 'fromDate', from: `${year}-01-01`, to: `${year}-12-31` } }),
  ]);
  return [...types]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((type) => {
      const allocation = allocations.find((item) => item.leaveTypeId === type.id);
      const entitlement = allocation?.days ?? type.annualDays;
      const unlimited = !allocation && type.annualDays === 0 && !type.paid;
      const sum = (status: HrRequestStatus) => requests.filter((item) => item.leaveTypeId === type.id && item.status === status).reduce((total, item) => total + item.days, 0);
      const taken = sum('APPROVED');
      const pending = sum('PENDING');
      return {
        leaveType: { id: type.id, code: type.code, name: type.name, paid: type.paid, allowHalfDay: type.allowHalfDay },
        year,
        entitlement,
        unlimited,
        taken,
        pending,
        available: unlimited ? null : entitlement - taken - pending,
      };
    });
}

/** The employee's reporting manager, or anyone holding leave.approve. Never the employee themself. */
async function decisionRights(store: DataStore, tenantId: string, actor: HrActor, employee: EmployeeRecord) {
  const self = await employeeOfUser(store, tenantId, actor.userId);
  const own = employee.userId === actor.userId || self?.id === employee.id;
  const manager = self !== null && employee.managerId === self.id;
  return { own, canDecide: !own && (manager || actor.leaveApprove) };
}

export async function leaveViews(store: DataStore, tenantId: string, actor: HrActor, requests: readonly LeaveRequestRecord[]) {
  const [employees, types, self] = await Promise.all([store.hr.employees.list(tenantId), store.hr.leaveTypes.list(tenantId), employeeOfUser(store, tenantId, actor.userId)]);
  const employeeMap = new Map(employees.map((employee) => [employee.id, employee]));
  const typeMap = new Map(types.map((type) => [type.id, type]));
  const people = await loadPeople(store, requests.flatMap((request) => [request.requestedById, request.decidedById]));
  const today = localToday();
  return requests.map((request) => {
    const employee = employeeMap.get(request.employeeId);
    const type = typeMap.get(request.leaveTypeId);
    const own = employee !== undefined && (employee.userId === actor.userId || self?.id === employee.id);
    const manager = employee !== undefined && self !== null && employee.managerId === self.id;
    const live = request.status === 'PENDING' || request.status === 'APPROVED';
    return {
      id: request.id,
      code: request.code,
      employee: employee ? employeeBrief(employee) : null,
      leaveType: type ? { id: type.id, code: type.code, name: type.name } : null,
      fromDate: request.fromDate,
      toDate: request.toDate,
      halfDay: request.halfDay,
      days: request.days,
      reason: request.reason,
      status: request.status,
      requestedBy: personOf(people, request.requestedById),
      decidedBy: maybePerson(people, request.decidedById),
      decidedAt: request.decidedAt,
      remarks: request.remarks,
      createdAt: request.createdAt,
      can: {
        decide: request.status === 'PENDING' && !own && (manager || actor.leaveApprove),
        cancel: live && ((own && (request.status === 'PENDING' || request.fromDate > today)) || actor.leaveApprove || actor.hrManage),
      },
    };
  });
}

async function applyFor(store: DataStore, tenantId: string, actor: HrActor, employee: EmployeeRecord, input: LeaveRequestInput, meta: RequestMeta) {
  if (!isEmployedOn(employee, input.fromDate) || !isEmployedOn(employee, input.toDate)) {
    invalid('NOT_EMPLOYED', 'Leave must fall within the period of employment.');
  }
  if (input.fromDate.slice(0, 4) !== input.toDate.slice(0, 4)) {
    invalid('CROSSES_YEAR', 'Apply separately for days in each calendar year.');
  }
  const type = await store.hr.leaveTypes.findById(tenantId, input.leaveTypeId);
  if (!type || type.status !== 'ACTIVE') {
    invalid('INVALID_LEAVE_TYPE', 'Choose an active leave type.');
  }
  if (input.halfDay && (input.fromDate !== input.toDate || !type.allowHalfDay)) {
    invalid('INVALID_HALF_DAY', type.allowHalfDay ? 'A half day must be a single date.' : `${type.name} cannot be taken as a half day.`);
  }
  const calendar = await loadCalendar(store, tenantId, input.fromDate, input.toDate);
  const days = leaveDays(calendar, input.fromDate, input.toDate, input.halfDay);
  if (days <= 0) {
    invalid('NO_WORKING_DAYS', 'Those dates are weekly offs or holidays. No leave is needed.');
  }
  const existing = await store.hr.leaveRequests.list(tenantId, { where: { employeeId: employee.id, status: LIVE }, range: { field: 'fromDate', to: input.toDate } });
  const clash = existing.find((request) => request.toDate >= input.fromDate);
  if (clash) {
    throw new AppError(409, 'LEAVE_OVERLAP', `These dates overlap ${clash.code} (${clash.fromDate} to ${clash.toDate}).`);
  }
  const balance = (await leaveBalances(store, tenantId, employee, Number(input.fromDate.slice(0, 4)))).find((item) => item.leaveType.id === type.id);
  if (balance && balance.available !== null && days > balance.available) {
    invalid('INSUFFICIENT_BALANCE', `Only ${balance.available} day(s) of ${type.name} are available; this request needs ${days}.`);
  }
  const record = await store.transaction(async (transaction) => {
    const year = Number(input.fromDate.slice(0, 4));
    const code = await documentCode(transaction, tenantId, 'LV', year, await transaction.sequences.next(tenantId, 'LV', year));
    const request = await transaction.hr.leaveRequests.insert({
      tenantId,
      code,
      employeeId: employee.id,
      leaveTypeId: type.id,
      fromDate: input.fromDate,
      toDate: input.toDate,
      halfDay: input.halfDay,
      days,
      reason: input.reason,
      status: 'PENDING',
      requestedById: actor.userId,
      decidedById: null,
      decidedAt: null,
      remarks: null,
    });
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.leave.apply', entityType: 'leave_request', entityId: request.id, meta, extra: { code, days: String(days) } });
    return request;
  });
  return (await leaveViews(store, tenantId, actor, [record]))[0]!;
}

export async function applyLeave(store: DataStore, tenantId: string, actor: HrActor, input: LeaveRequestInput, meta: RequestMeta) {
  return applyFor(store, tenantId, actor, await requireSelf(store, tenantId, actor), input, meta);
}

/** HR records leave for an employee (for example one without a login). It still needs a decision. */
export async function applyLeaveOnBehalf(store: DataStore, tenantId: string, actor: HrActor, employeeId: string, input: LeaveRequestInput, meta: RequestMeta) {
  ensure(actor.hrManage || actor.leaveApprove, 'You cannot apply for leave on behalf of others.');
  return applyFor(store, tenantId, actor, await requireEmployee(store, tenantId, employeeId), input, meta);
}

export async function decideLeave(store: DataStore, tenantId: string, actor: HrActor, id: string, input: DecisionInput, meta: RequestMeta) {
  const request = (await store.hr.leaveRequests.findById(tenantId, id)) ?? notFound('That leave request');
  const employee = await requireEmployee(store, tenantId, request.employeeId);
  const rights = await decisionRights(store, tenantId, actor, employee);
  if (rights.own) {
    throw new AppError(403, 'SAME_PERSON', 'You cannot decide your own leave.');
  }
  ensure(rights.canDecide, 'Only the reporting manager or HR can decide this leave.');
  if (request.status !== 'PENDING') {
    invalid('INVALID_STATE', 'This leave request has already been decided.');
  }
  if (input.decision === 'APPROVE') {
    const balance = (await leaveBalances(store, tenantId, employee, Number(request.fromDate.slice(0, 4)))).find((item) => item.leaveType.id === request.leaveTypeId);
    // The request's own days are already counted as pending, so the balance only needs to stay at or above zero.
    if (balance && balance.available !== null && balance.available < 0) {
      invalid('INSUFFICIENT_BALANCE', `Approving this would take ${balance.leaveType.name} below zero.`);
    }
  }
  const updated = await store.transaction(async (transaction) => {
    const record = (await transaction.hr.leaveRequests.update(tenantId, id, {
      status: input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
      decidedById: actor.userId,
      decidedAt: new Date(),
      remarks: input.remarks,
    }))!;
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: `hr.leave.${input.decision.toLowerCase()}`, entityType: 'leave_request', entityId: id, meta, extra: { code: record.code } });
    return record;
  });
  return (await leaveViews(store, tenantId, actor, [updated]))[0]!;
}

export async function cancelLeave(store: DataStore, tenantId: string, actor: HrActor, id: string, reason: string, meta: RequestMeta) {
  const request = (await store.hr.leaveRequests.findById(tenantId, id)) ?? notFound('That leave request');
  const [view] = await leaveViews(store, tenantId, actor, [request]);
  ensure(view!.can.cancel, request.status === 'APPROVED' ? 'Approved leave that has started can only be cancelled by HR.' : 'You cannot cancel this leave request.');
  const updated = await store.transaction(async (transaction) => {
    const record = (await transaction.hr.leaveRequests.update(tenantId, id, { status: 'CANCELLED', remarks: reason }))!;
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.leave.cancel', entityType: 'leave_request', entityId: id, meta, extra: { code: record.code } });
    return record;
  });
  return (await leaveViews(store, tenantId, actor, [updated]))[0]!;
}

/** HR sees everything; a manager sees their direct reports. */
export async function listLeave(store: DataStore, tenantId: string, actor: HrActor, query: LeaveListInput) {
  const self = await employeeOfUser(store, tenantId, actor.userId);
  const all = actor.leaveApprove || actor.hrManage || actor.hrRead;
  const reports = self ? (await store.hr.employees.list(tenantId, { where: { managerId: self.id } })).map((employee) => employee.id) : [];
  ensure(all || reports.length > 0, 'You do not have access to leave requests.');
  const scope = all ? null : reports;
  if (query.employeeId && scope && !scope.includes(query.employeeId)) {
    return { requests: [] };
  }
  const where = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.employeeId ? { employeeId: query.employeeId } : scope ? { employeeId: scope } : {}),
  };
  const rows = await store.hr.leaveRequests.list(tenantId, { where });
  const sorted = [...rows].sort((a, b) => (a.status === 'PENDING' ? 0 : 1) - (b.status === 'PENDING' ? 0 : 1) || b.createdAt.getTime() - a.createdAt.getTime());
  return { requests: await leaveViews(store, tenantId, actor, sorted.slice(0, 300)) };
}
