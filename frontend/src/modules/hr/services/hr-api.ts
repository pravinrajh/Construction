import {
  hrPaths,
  type ApiSuccess,
  type AssignmentView,
  type AttendanceExceptions,
  type AttendanceMonth,
  type AttendanceRegister,
  type EmployeeDetail,
  type EmployeeInput,
  type EmployeeListItem,
  type HolidayView,
  type HrMasters,
  type HrMasterView,
  type HrRules,
  type HrSummary,
  type LeaveInput,
  type LeaveRequestView,
  type LeaveTypeView,
  type MyWorkspace,
  type Paged,
  type PunchType,
  type PunchView,
  type RegularisationView,
  type SiteInput,
  type WorkSiteView,
} from '@sipl/shared';
import { httpClient } from '@/services/http-client';

const data = <T,>(promise: Promise<{ data: ApiSuccess<T> }>) => promise.then((response) => response.data.data);
type Params = Record<string, string | number>;
export type Decision = { decision: 'APPROVE' | 'REJECT'; remarks: string | null };

// ---------- self-service ----------
export const fetchMe = () => data<MyWorkspace>(httpClient.get(hrPaths.me));
export const fetchMyMonth = (month: string) => data<AttendanceMonth>(httpClient.get(hrPaths.myAttendance, { params: { month } }));
export const punch = (input: { siteId: string; type: PunchType; latitude: number | null; longitude: number | null; accuracyM: number | null; note: string | null }) =>
  data<{ punch: PunchView; me: MyWorkspace }>(httpClient.post(hrPaths.punch, input));
export const requestRegularisation = (input: { workDate: string; siteId: string | null; inTime: string; outTime: string; reason: string }) =>
  data<RegularisationView>(httpClient.post(hrPaths.myRegularisations, input));
export const cancelRegularisation = (id: string) => data<MyWorkspace>(httpClient.post(hrPaths.cancelMyRegularisation(id)));
export const applyLeave = (input: LeaveInput) => data<LeaveRequestView>(httpClient.post(hrPaths.myLeave, input));
export const requestSite = (input: { siteId: string; validFrom: string; validTo: string | null; reason: string }) =>
  data<AssignmentView>(httpClient.post(hrPaths.mySiteRequests, input));

// ---------- HR ----------
export const fetchHrSummary = () => data<HrSummary>(httpClient.get(hrPaths.summary));
export const fetchHrMasters = (year?: number) => data<HrMasters>(httpClient.get(hrPaths.masters, { params: year ? { year } : {} }));
export const createMaster = (input: { kind: 'DEPARTMENT' | 'DESIGNATION'; name: string }) => data<HrMasterView>(httpClient.post(hrPaths.masters, input));
export const updateMaster = (id: string, input: { name: string; status: 'ACTIVE' | 'INACTIVE' }) => data<HrMasterView>(httpClient.put(hrPaths.master(id), input));
export const createSite = (input: SiteInput) => data<WorkSiteView>(httpClient.post(hrPaths.sites, input));
export const updateSite = (id: string, input: SiteInput) => data<WorkSiteView>(httpClient.put(hrPaths.site(id), input));
export const createHoliday = (input: { date: string; name: string }) => data<HolidayView>(httpClient.post(hrPaths.holidays, input));
export const deleteHoliday = (id: string) => data<{ removed: boolean }>(httpClient.delete(hrPaths.holiday(id)));
export const createLeaveType = (input: Omit<LeaveTypeView, 'id'>) => data<LeaveTypeView>(httpClient.post(hrPaths.leaveTypes, input));
export const updateLeaveType = (id: string, input: Omit<LeaveTypeView, 'id'>) => data<LeaveTypeView>(httpClient.put(hrPaths.leaveType(id), input));
export const updateRules = (input: HrRules) => data<HrRules>(httpClient.put(hrPaths.rules, input));

export const fetchEmployees = (params: Params) => data<Paged<EmployeeListItem, 'employees'> & { can: { manage: boolean } }>(httpClient.get(hrPaths.employees, { params }));
export const fetchLinkableUsers = () => data<{ id: string; email: string; name: string }[]>(httpClient.get(hrPaths.linkableUsers));
export const fetchEmployee = (id: string) => data<EmployeeDetail>(httpClient.get(hrPaths.employee(id)));
export const createEmployee = (input: EmployeeInput) => data<EmployeeDetail>(httpClient.post(hrPaths.employees, input));
export const updateEmployee = (id: string, input: EmployeeInput) => data<EmployeeDetail>(httpClient.put(hrPaths.employee(id), input));
export const changeEmployee = (id: string, input: { departmentId: string | null; designationId: string | null; managerId: string | null; effectiveDate: string; remarks: string | null }) =>
  data<EmployeeDetail>(httpClient.post(hrPaths.employeeAction(id, 'change'), input));
export const separateEmployee = (id: string, input: { separationDate: string; reason: string }) => data<EmployeeDetail>(httpClient.post(hrPaths.employeeAction(id, 'separate'), input));
export const rejoinEmployee = (id: string, input: { rejoinDate: string; remarks: string | null }) => data<EmployeeDetail>(httpClient.post(hrPaths.employeeAction(id, 'rejoin'), input));
export const setAllocation = (id: string, input: { leaveTypeId: string; year: number; days: number }) => data<EmployeeDetail>(httpClient.put(hrPaths.employeeAction(id, 'allocations'), input));
export const fetchEmployeeMonth = (id: string, month: string) => data<AttendanceMonth>(httpClient.get(hrPaths.employeeAction(id, 'attendance'), { params: { month } }));

export const assignSite = (input: { employeeId: string; siteId: string; validFrom: string; validTo: string | null }) => data<AssignmentView>(httpClient.post(hrPaths.assignments, input));
export const endAssignment = (id: string, validTo: string) => data<AssignmentView>(httpClient.post(hrPaths.endAssignment(id), { validTo }));
export const fetchSiteRequests = (status?: string) => data<{ requests: AssignmentView[]; can: { decide: boolean } }>(httpClient.get(hrPaths.siteRequests, { params: status ? { status } : {} }));
export const decideSiteRequest = (id: string, input: Decision) => data<AssignmentView>(httpClient.post(hrPaths.siteRequestDecision(id), input));

export const fetchRegister = (params: Params) => data<AttendanceRegister>(httpClient.get(hrPaths.attendance, { params }));
export const fetchExceptions = () => data<AttendanceExceptions>(httpClient.get(hrPaths.exceptions));
export const decidePunch = (id: string, input: Decision) => data<AttendanceExceptions>(httpClient.post(hrPaths.punchDecision(id), input));
export const decideRegularisation = (id: string, input: Decision) => data<AttendanceExceptions>(httpClient.post(hrPaths.regularisationDecision(id), input));

export const fetchLeaveRequests = (params: Params) => data<{ requests: LeaveRequestView[] }>(httpClient.get(hrPaths.leaveRequests, { params }));
export const applyLeaveFor = (input: LeaveInput & { employeeId: string }) => data<LeaveRequestView>(httpClient.post(hrPaths.leaveRequests, input));
export const decideLeave = (id: string, input: Decision) => data<LeaveRequestView>(httpClient.post(hrPaths.leaveAction(id, 'decision'), input));
export const cancelLeave = (id: string, reason: string) => data<LeaveRequestView>(httpClient.post(hrPaths.leaveAction(id, 'cancel'), { reason }));
