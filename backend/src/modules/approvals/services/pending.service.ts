import { PERMISSIONS } from '../../../shared/constants/security.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { LeaveRequestRecord, RegularisationRecord, SiteAssignmentRecord } from '../../../shared/types/hr.js';
import type { ApprovalStage, IndentRecord } from '../../../shared/types/indents.js';
import type { BoqVersionRecord, VendorRecord } from '../../../shared/types/masters.js';
import type { PayrollRunRecord } from '../../../shared/types/office.js';
import type { PurchaseOrderRecord } from '../../../shared/types/procurement.js';
import { isActiveAssignment, type ProjectRecord } from '../../../shared/types/projects.js';
import type { GrnRecord, InvoiceRecord, PaymentRecord } from '../../../shared/types/receipts.js';
import { slaRulesOf, workingHours, type SlaRules } from '../../../shared/utils/company-settings.js';
import { localToday } from '../../../shared/utils/people.js';
import { fullName, localDateOf } from '../../hr/services/hr-shared.js';
import { loadAll } from '../../receipts/services/receipts-shared.js';
import { pendingStep } from './approval-engine.js';

/**
 * Everything that waits for someone's decision, and who that someone is.
 * One description per kind of record, used by notifications, SLA reminders, dashboards and the SLA report.
 */

/** Any one of these people can decide. */
const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

export type Audience = {
  permission?: string;
  project?: { id: string; role: 'PROJECT_MANAGER' | 'PROJECT_HEAD' };
  userIds?: readonly (string | null)[];
  /** The person who raised it cannot decide it. */
  except?: string | null;
};

export type PendingItem = {
  type: string;
  code: string;
  about: string;
  waitingFor: string;
  value: string | null;
  since: Date;
  /** "kind:id" of the record to open. */
  link: string;
  audience: Audience;
  /** HR and payroll items are private to the people who handle them. */
  personal: boolean;
};

export const INDENT_ENTITY = 'INDENT';
export const PO_ENTITY = 'PO';

const STAGES: Record<ApprovalStage, string> = { PROJECT_MANAGER: 'Project manager', PROJECT_HEAD: 'Project head', DIRECTOR: 'Director', MD: 'MD', PURCHASE_APPROVER: 'Purchase approver' };

/** The open step of an approval route; it starts when the previous one was decided. */
async function openStep(store: DataStore, tenantId: string, entity: string, id: string, round: number, fallback: Date) {
  const steps = (await store.approvals.listForEntity(tenantId, entity, id)).filter((step) => step.round === round);
  const step = pendingStep(steps, round);
  const before = steps.filter((item) => step && item.sequence < step.sequence).map((item) => item.decidedAt?.getTime() ?? 0);
  return { stage: step?.stage ?? null, label: step ? STAGES[step.stage] : 'Approver', since: new Date(Math.max(step?.createdAt.getTime() ?? fallback.getTime(), ...before)) };
}

const projectLabel = async (store: DataStore, tenantId: string, id: string, known?: ReadonlyMap<string, string>) =>
  known?.get(id) ?? (await store.projects.findById(tenantId, id))?.name ?? '';

type Names = ReadonlyMap<string, string> | undefined;

export async function pendingIndent(store: DataStore, tenantId: string, indent: IndentRecord, names?: Names): Promise<PendingItem | null> {
  const base = { type: 'Indent', code: indent.code, value: indent.estimatedValue, link: `indent:${indent.id}`, personal: false };
  if (indent.status === 'PENDING_APPROVAL') {
    const step = await openStep(store, tenantId, INDENT_ENTITY, indent.id, indent.round, indent.submittedAt ?? indent.updatedAt);
    const audience: Audience =
      step.stage === 'PROJECT_MANAGER' || step.stage === 'PROJECT_HEAD'
        ? { project: { id: indent.projectId, role: step.stage } }
        : { permission: step.stage === 'MD' ? PERMISSIONS.indentsApproveMd : PERMISSIONS.indentsApproveDirector };
    return { ...base, about: await projectLabel(store, tenantId, indent.projectId, names), waitingFor: step.label, since: step.since, audience: { ...audience, except: indent.raisedById } };
  }
  if (indent.status === 'APPROVED' && indent.procurementStatus === 'PENDING') {
    return {
      ...base, about: await projectLabel(store, tenantId, indent.projectId, names), waitingFor: 'Purchase team review', since: indent.decidedAt ?? indent.updatedAt,
      audience: { permission: PERMISSIONS.procurementManage },
    };
  }
  return null;
}

export async function pendingPo(store: DataStore, tenantId: string, po: PurchaseOrderRecord, names?: Names): Promise<PendingItem | null> {
  if (po.status !== 'PENDING_APPROVAL') {
    return null;
  }
  const step = await openStep(store, tenantId, PO_ENTITY, po.id, po.round, po.submittedAt ?? po.updatedAt);
  const permission = step.stage === 'MD' ? PERMISSIONS.poApproveMd : step.stage === 'DIRECTOR' ? PERMISSIONS.poApproveDirector : PERMISSIONS.poApprove;
  return {
    type: 'Purchase order', code: po.revision > 0 ? `${po.code} R${po.revision}` : po.code, about: await projectLabel(store, tenantId, po.projectId, names), waitingFor: step.label, value: po.total,
    since: step.since, link: `po:${po.id}`, audience: { permission, except: po.createdById }, personal: false,
  };
}

export function pendingProject(project: ProjectRecord): PendingItem | null {
  if (project.status !== 'PENDING_PM_APPROVAL' && project.status !== 'PENDING_PH_APPROVAL') {
    return null;
  }
  const role = project.status === 'PENDING_PM_APPROVAL' ? ('PROJECT_MANAGER' as const) : ('PROJECT_HEAD' as const);
  return {
    type: 'Project setup', code: project.code, about: project.name, waitingFor: STAGES[role], value: project.contractValue, since: project.updatedAt, link: `project:${project.id}`,
    audience: { project: { id: project.id, role } }, personal: false,
  };
}

export function pendingBoq(project: ProjectRecord, version: BoqVersionRecord): PendingItem | null {
  if (version.status !== 'PENDING_APPROVAL') {
    return null;
  }
  return {
    type: 'BOQ', code: project.code, about: project.name, waitingFor: STAGES.PROJECT_HEAD, value: version.totalValue, since: version.submittedAt ?? version.updatedAt, link: `boq:${project.id}`,
    audience: { project: { id: project.id, role: 'PROJECT_HEAD' }, except: version.submittedById }, personal: false,
  };
}

export function pendingVendor(vendor: VendorRecord): PendingItem | null {
  return vendor.status === 'PENDING_APPROVAL'
    ? { type: 'Vendor', code: vendor.code, about: vendor.legalName, waitingFor: 'Vendor approver', value: null, since: vendor.updatedAt, link: `vendor:${vendor.id}`, audience: { permission: PERMISSIONS.vendorsApprove }, personal: false }
    : null;
}

export async function pendingGrn(store: DataStore, tenantId: string, grn: GrnRecord, names?: Names): Promise<PendingItem | null> {
  return grn.status === 'PENDING_APPROVAL'
    ? {
        type: 'GRN', code: grn.code, about: await projectLabel(store, tenantId, grn.projectId, names), waitingFor: 'GRN approver', value: null, since: grn.submittedAt ?? grn.updatedAt, link: `grn:${grn.id}`,
        audience: { permission: PERMISSIONS.grnApprove, except: grn.createdById }, personal: false,
      }
    : null;
}

export async function pendingInvoice(store: DataStore, tenantId: string, invoice: InvoiceRecord, names?: Names): Promise<PendingItem | null> {
  return invoice.status === 'ON_HOLD' && invoice.matchStatus === 'MISMATCH' && invoice.exceptionAt === null
    ? {
        type: 'Invoice exception', code: invoice.code, about: await projectLabel(store, tenantId, invoice.projectId, names), waitingFor: 'Finance approver', value: invoice.total,
        since: invoice.submittedAt ?? invoice.updatedAt, link: `invoice:${invoice.id}`, audience: { permission: PERMISSIONS.invoicesApproveException, except: invoice.createdById }, personal: false,
      }
    : null;
}

export async function pendingPayment(store: DataStore, tenantId: string, payment: PaymentRecord, names?: Names): Promise<PendingItem | null> {
  return payment.status === 'REQUESTED'
    ? {
        type: 'Payment', code: payment.code, about: await projectLabel(store, tenantId, payment.projectId, names), waitingFor: 'Payment approver', value: payment.amount, since: payment.createdAt,
        link: `invoice:${payment.invoiceId}`, audience: { permission: PERMISSIONS.paymentsApprove, except: payment.createdById }, personal: false,
      }
    : null;
}

async function personOfEmployee(store: DataStore, tenantId: string, employeeId: string) {
  const employee = await store.hr.employees.findById(tenantId, employeeId);
  const manager = employee?.managerId ? await store.hr.employees.findById(tenantId, employee.managerId) : null;
  return { name: employee ? fullName(employee) : '', userId: employee?.userId ?? null, managerUserId: manager?.userId ?? null };
}

export async function pendingLeave(store: DataStore, tenantId: string, request: LeaveRequestRecord): Promise<PendingItem | null> {
  if (request.status !== 'PENDING') {
    return null;
  }
  const person = await personOfEmployee(store, tenantId, request.employeeId);
  return {
    type: 'Leave', code: request.code, about: `${person.name} · ${dayLabel(request.fromDate)}${request.toDate === request.fromDate ? '' : ` to ${dayLabel(request.toDate)}`}`, waitingFor: person.managerUserId ? 'Reporting manager or HR' : 'Leave approver', value: null,
    since: request.createdAt, link: 'leave:', audience: { permission: PERMISSIONS.leaveApprove, userIds: [person.managerUserId], except: person.userId }, personal: true,
  };
}

export async function pendingRegularisation(store: DataStore, tenantId: string, request: RegularisationRecord): Promise<PendingItem | null> {
  if (request.status !== 'PENDING') {
    return null;
  }
  const person = await personOfEmployee(store, tenantId, request.employeeId);
  return {
    type: 'Regularisation', code: request.workDate, about: person.name, waitingFor: 'HR attendance', value: null, since: request.createdAt, link: 'attendance:',
    audience: { permission: PERMISSIONS.hrAttendance, except: person.userId }, personal: true,
  };
}

export async function pendingSiteRequest(store: DataStore, tenantId: string, request: SiteAssignmentRecord): Promise<PendingItem | null> {
  if (request.status !== 'REQUESTED') {
    return null;
  }
  const [person, site] = [await personOfEmployee(store, tenantId, request.employeeId), await store.hr.sites.findById(tenantId, request.siteId)];
  return {
    type: 'Site access', code: site?.code ?? '', about: person.name, waitingFor: 'HR', value: null, since: request.createdAt, link: 'site-requests:',
    audience: { permission: PERMISSIONS.hrManage, except: person.userId }, personal: true,
  };
}

export function pendingPayroll(run: PayrollRunRecord): PendingItem | null {
  return run.status === 'SUBMITTED'
    ? {
        type: 'Payroll', code: run.month, about: `${run.employeeCount} employees`, waitingFor: 'Payroll approver', value: null, since: run.submittedAt ?? run.updatedAt, link: `payroll:${run.id}`,
        audience: { permission: PERMISSIONS.payrollApprove, except: run.submittedById }, personal: true,
      }
    : null;
}

/** Every open decision in the company. */
export async function listPending(store: DataStore, tenantId: string): Promise<PendingItem[]> {
  const page = { q: null, projectId: null } as const;
  const [projects, indents, approvedIndents, pos, vendors, grns, invoices, payments, leaves, regularisations, siteRequests, payrolls] = await Promise.all([
    loadAll((number, pageSize) => store.projects.list(tenantId, { q: null, status: null, visibleTo: null, page: number, pageSize })),
    loadAll((number, pageSize) => store.indents.list(tenantId, { ...page, status: 'PENDING_APPROVAL', projectIds: null, page: number, pageSize })),
    loadAll((number, pageSize) => store.indents.list(tenantId, { ...page, status: 'APPROVED', projectIds: null, procurementStatus: 'PENDING', page: number, pageSize })),
    loadAll((number, pageSize) => store.purchaseOrders.list(tenantId, { ...page, status: 'PENDING_APPROVAL', vendorId: null, rfqId: null, page: number, pageSize })),
    loadAll((number, pageSize) => store.vendors.list(tenantId, { q: null, status: 'PENDING_APPROVAL', categoryId: null, page: number, pageSize })),
    loadAll((number, pageSize) => store.grns.list(tenantId, { ...page, status: 'PENDING_APPROVAL', projectIds: null, poId: null, page: number, pageSize })),
    loadAll((number, pageSize) => store.invoices.list(tenantId, { ...page, status: 'ON_HOLD', matchStatus: 'MISMATCH', poId: null, vendorId: null, page: number, pageSize })),
    loadAll((number, pageSize) => store.payments.list(tenantId, { ...page, status: 'REQUESTED', vendorId: null, invoiceId: null, page: number, pageSize })),
    store.hr.leaveRequests.list(tenantId, { where: { status: 'PENDING' } }),
    store.hr.regularisations.list(tenantId, { where: { status: 'PENDING' } }),
    store.hr.assignments.list(tenantId, { where: { status: 'REQUESTED' } }),
    store.office.payrollRuns.list(tenantId, { where: { status: 'SUBMITTED' } }),
  ]);
  const names = new Map(projects.map((project) => [project.id, project.name]));
  const boqs = projects
    .filter((project) => project.status === 'ACTIVE' || project.status === 'ON_HOLD')
    .map(async (project) => (await store.boq.listVersions(tenantId, project.id)).map((version) => pendingBoq(project, version)));
  const items = await Promise.all([
    ...[...indents, ...approvedIndents].map((indent) => pendingIndent(store, tenantId, indent, names)),
    ...pos.map((po) => pendingPo(store, tenantId, po, names)),
    ...grns.map((grn) => pendingGrn(store, tenantId, grn, names)),
    ...invoices.map((invoice) => pendingInvoice(store, tenantId, invoice, names)),
    ...payments.map((payment) => pendingPayment(store, tenantId, payment, names)),
    ...leaves.map((request) => pendingLeave(store, tenantId, request)),
    ...regularisations.map((request) => pendingRegularisation(store, tenantId, request)),
    ...siteRequests.map((request) => pendingSiteRequest(store, tenantId, request)),
  ]);
  return [...items, ...(await Promise.all(boqs)).flat(), ...projects.map(pendingProject), ...vendors.map(pendingVendor), ...payrolls.map(pendingPayroll)].filter((item) => item !== null);
}

// ---------- people ----------

export type Directory = {
  active: ReadonlySet<string>;
  withPermission(code: string): string[];
  withRole(roleId: string): string[];
};

/** Active members of the company and what each can do. */
export async function loadDirectory(store: DataStore, tenantId: string): Promise<Directory> {
  const members = (await store.memberships.listForTenant(tenantId)).filter((member) => member.status === 'ACTIVE');
  const roles = await store.access.listRoles(tenantId);
  const having = (roleIds: ReadonlySet<string>) => members.filter((member) => member.roleIds.some((id) => roleIds.has(id))).map((member) => member.userId);
  return {
    active: new Set(members.map((member) => member.userId)),
    withPermission: (code) => having(new Set(roles.filter((role) => role.permissions.includes(code)).map((role) => role.id))),
    withRole: (roleId) => having(new Set([roleId])),
  };
}

export async function projectRoleUsers(store: DataStore, tenantId: string, projectId: string, roles: readonly string[]): Promise<string[]> {
  const today = localToday();
  return (await store.projectTeam.listForProject(tenantId, projectId)).filter((member) => roles.includes(member.role) && isActiveAssignment(member, today)).map((member) => member.userId);
}

export async function audienceUsers(store: DataStore, tenantId: string, directory: Directory, audience: Audience): Promise<string[]> {
  const users = [
    ...(audience.permission ? directory.withPermission(audience.permission) : []),
    ...(audience.project ? await projectRoleUsers(store, tenantId, audience.project.id, [audience.project.role]) : []),
    ...(audience.userIds ?? []),
  ];
  return [...new Set(users)].filter((id): id is string => id !== null && id !== audience.except && directory.active.has(id));
}

// ---------- SLA ----------

export async function slaClock(store: DataStore, tenantId: string, items: readonly { since: Date }[], now = new Date()): Promise<{ rules: SlaRules; waited(since: Date): number; overdue(since: Date): boolean }> {
  const rules = slaRulesOf((await store.tenants.findById(tenantId))?.settings ?? {});
  const today = localDateOf(now);
  const oldest = items.reduce((date, item) => (localDateOf(item.since) < date ? localDateOf(item.since) : date), today);
  const holidays = new Set((await store.hr.holidays.list(tenantId, { range: { field: 'date', from: oldest, to: today } })).map((holiday) => holiday.date));
  const waited = (since: Date) => workingHours(since, now, rules, holidays);
  return { rules, waited, overdue: (since) => waited(since) > rules.hours };
}
