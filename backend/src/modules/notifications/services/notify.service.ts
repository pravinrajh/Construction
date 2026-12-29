import { env } from '../../../config/env/index.js';
import { logger } from '../../../config/logger/index.js';
import { PERMISSIONS } from '../../../shared/constants/security.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import {
  audienceUsers,
  loadDirectory,
  pendingBoq,
  pendingGrn,
  pendingIndent,
  pendingInvoice,
  pendingLeave,
  pendingPayment,
  pendingPayroll,
  pendingPo,
  pendingProject,
  pendingRegularisation,
  pendingSiteRequest,
  pendingVendor,
  projectRoleUsers,
  type Directory,
  type PendingItem,
} from '../../approvals/services/pending.service.js';
import { emailConfigured } from './email.service.js';
import { emailOn, eventConfigOf, settingsOf, type NotificationEvent } from './notification-config.js';

export type Notice = {
  event: NotificationEvent;
  users: readonly (string | null | undefined)[];
  title: string;
  body?: string | null;
  link: string;
  /** HR and payroll: extra roles from the settings are not added. */
  personal?: boolean;
  dedupeKey?: string;
};

/** Writes notices for the people concerned. The person who did the action is not told about it. */
export async function deliver(store: DataStore, tenantId: string, directory: Directory, notices: readonly Notice[], actorUserId: string | null): Promise<number> {
  if (notices.length === 0) {
    return 0;
  }
  const settings = await settingsOf(store, tenantId);
  let written = 0;
  for (const notice of notices) {
    const config = eventConfigOf(settings, notice.event);
    if (!config.enabled) {
      continue;
    }
    const extra = notice.personal ? [] : config.roleIds.flatMap((roleId) => directory.withRole(roleId));
    const users = new Set([...notice.users, ...extra].filter((id): id is string => typeof id === 'string' && id !== actorUserId && directory.active.has(id)));
    for (const userId of users) {
      const dedupeKey = notice.dedupeKey ?? null;
      if (dedupeKey && (await store.office.notifications.list(tenantId, { where: { userId, dedupeKey } })).length > 0) {
        continue;
      }
      const title = notice.title.slice(0, 200);
      const body = notice.body ? notice.body.slice(0, 1000) : null;
      await store.office.notifications.insert({ tenantId, userId, event: notice.event, title, body, link: notice.link, dedupeKey, readAt: null });
      written += 1;
      if (config.email && emailOn(settings) && emailConfigured()) {
        const text = [title, body, env.APP_URL ? `Open SIPL Workflow 360: ${env.APP_URL}` : null].filter(Boolean).join('\n\n');
        await store.office.emails.insert({ tenantId, userId, subject: title, body: text, status: 'PENDING', attempts: 0, lastError: null, sentAt: null });
      }
    }
  }
  return written;
}

// ---------- what each recorded action means for other people ----------

type AuditInput = Parameters<DataStore['audit']['write']>[0];
type Context = { store: DataStore; tenantId: string; id: string; data: Record<string, string>; directory: Directory };
type Rule = (context: Context) => Promise<Notice[]>;

const reason = (data: Record<string, string>) => data['remarks'] || data['reason'] || null;

export function waitingTitle(item: PendingItem): string {
  return `${item.type} ${item.code} needs your decision`;
}

export const waitingBody = (item: PendingItem) => `${item.about} · waiting for ${item.waitingFor}`;
export const overdueTitle = (item: PendingItem) => `Overdue: ${item.type} ${item.code} waits for ${item.waitingFor}`;

async function waiting({ store, tenantId, directory }: Context, item: PendingItem | null): Promise<Notice[]> {
  return item
    ? [{ event: 'approval_needed', users: await audienceUsers(store, tenantId, directory, item.audience), title: waitingTitle(item), body: waitingBody(item), link: item.link, personal: item.personal }]
    : [];
}

const decided = (user: string | null | undefined, title: string, why: string | null, link: string, personal = false): Notice => ({ event: 'decision', users: [user], title, body: why, link, personal });

const indentRule = (outcome: string | null): Rule => async (context) => {
  const indent = await context.store.indents.findById(context.tenantId, context.id);
  if (!indent) {
    return [];
  }
  return [
    ...(await waiting(context, await pendingIndent(context.store, context.tenantId, indent))),
    ...(outcome ? [decided(indent.raisedById, `Indent ${indent.code} ${outcome}`, reason(context.data), `indent:${indent.id}`)] : []),
  ];
};

const poRule = (outcome: string | null): Rule => async (context) => {
  const po = await context.store.purchaseOrders.findById(context.tenantId, context.id);
  if (!po) {
    return [];
  }
  return [
    ...(await waiting(context, await pendingPo(context.store, context.tenantId, po))),
    ...(outcome ? [decided(po.createdById, `Purchase order ${po.code} ${outcome}`, reason(context.data), `po:${po.id}`)] : []),
  ];
};

const projectRule = (sentBack: boolean): Rule => async (context) => {
  const project = await context.store.projects.findById(context.tenantId, context.id);
  if (!project) {
    return [];
  }
  const outcome = sentBack ? 'sent back' : project.status === 'ACTIVE' ? 'approved and active' : null;
  return [...(await waiting(context, pendingProject(project))), ...(outcome ? [decided(project.createdById, `Project ${project.code} ${outcome}`, reason(context.data), `project:${project.id}`)] : [])];
};

const boqRule = (outcome: string | null): Rule => async (context) => {
  const project = await context.store.projects.findById(context.tenantId, context.id);
  const version = (await context.store.boq.listVersions(context.tenantId, context.id)).sort((a, b) => b.versionNumber - a.versionNumber)[0];
  if (!project || !version) {
    return [];
  }
  return outcome ? [decided(version.submittedById ?? version.requestedById, `BOQ of ${project.code} ${outcome}`, reason(context.data), `boq:${project.id}`)] : waiting(context, pendingBoq(project, version));
};

const vendorRule = (outcome: string | null): Rule => async (context) => {
  const vendor = await context.store.vendors.findById(context.tenantId, context.id);
  if (!vendor) {
    return [];
  }
  return outcome ? [decided(vendor.submittedById ?? vendor.createdById, `Vendor ${vendor.legalName} ${outcome}`, reason(context.data), `vendor:${vendor.id}`)] : waiting(context, pendingVendor(vendor));
};

const grnRule = (outcome: string | null): Rule => async (context) => {
  const grn = await context.store.grns.findById(context.tenantId, context.id);
  if (!grn) {
    return [];
  }
  return outcome ? [decided(grn.createdById, `GRN ${grn.code} ${outcome}`, reason(context.data), `grn:${grn.id}`)] : waiting(context, await pendingGrn(context.store, context.tenantId, grn));
};

const invoiceRule = (outcome: string | null): Rule => async (context) => {
  const invoice = await context.store.invoices.findById(context.tenantId, context.id);
  if (!invoice) {
    return [];
  }
  return outcome ? [decided(invoice.createdById, `Invoice ${invoice.code} ${outcome}`, reason(context.data), `invoice:${invoice.id}`)] : waiting(context, await pendingInvoice(context.store, context.tenantId, invoice));
};

const paymentRule = (outcome: string | null): Rule => async (context) => {
  const payment = await context.store.payments.findById(context.tenantId, context.id);
  if (!payment) {
    return [];
  }
  return outcome ? [decided(payment.createdById, `Payment ${payment.code} ${outcome}`, reason(context.data), `invoice:${payment.invoiceId}`)] : waiting(context, await pendingPayment(context.store, context.tenantId, payment));
};

/** The employee behind an attendance, leave or site request. */
const employeeUser = async ({ store, tenantId }: Context, employeeId: string) => (await store.hr.employees.findById(tenantId, employeeId))?.userId;

const leaveRule = (outcome: string | null): Rule => async (context) => {
  const request = await context.store.hr.leaveRequests.findById(context.tenantId, context.id);
  if (!request) {
    return [];
  }
  return outcome
    ? [decided(await employeeUser(context, request.employeeId), `Leave ${request.fromDate} to ${request.toDate} ${outcome}`, request.remarks, 'workspace:', true)]
    : waiting(context, await pendingLeave(context.store, context.tenantId, request));
};

const regularisationRule = (outcome: string | null): Rule => async (context) => {
  const request = await context.store.hr.regularisations.findById(context.tenantId, context.id);
  if (!request) {
    return [];
  }
  return outcome
    ? [decided(await employeeUser(context, request.employeeId), `Attendance correction for ${request.workDate} ${outcome}`, request.remarks, 'workspace:', true)]
    : waiting(context, await pendingRegularisation(context.store, context.tenantId, request));
};

const punchRule = (outcome: string): Rule => async (context) => {
  const punch = await context.store.hr.punches.findById(context.tenantId, context.id);
  return punch ? [decided(await employeeUser(context, punch.employeeId), `Punch on ${punch.workDate} ${outcome}`, punch.remarks, 'workspace:', true)] : [];
};

const siteRule = (outcome: string | null): Rule => async (context) => {
  const request = await context.store.hr.assignments.findById(context.tenantId, context.id);
  if (!request) {
    return [];
  }
  const site = await context.store.hr.sites.findById(context.tenantId, request.siteId);
  return outcome
    ? [decided(await employeeUser(context, request.employeeId), `Site access to ${site?.name ?? 'the site'} ${outcome}`, request.remarks, 'workspace:', true)]
    : waiting(context, await pendingSiteRequest(context.store, context.tenantId, request));
};

const teamRule: Rule = async ({ store, tenantId, id, data }) => {
  const project = await store.projects.findById(tenantId, id);
  const role = (data['role'] ?? '').replaceAll('_', ' ').toLowerCase();
  return project ? [{ event: 'assignment', users: [data['userId']], title: `You are ${role} on ${project.code}`, body: project.name, link: `project:${id}` }] : [];
};

const RULES: Record<string, Rule> = {
  'indent.submitted': indentRule(null),
  'indent.stage_approved': indentRule(null),
  'indent.approved': indentRule('approved'),
  'indent.sent_back': indentRule('sent back'),
  'indent.rejected': indentRule('rejected'),
  'indent.procurement_accepted': indentRule('accepted by purchase'),
  'indent.procurement_sent_back': indentRule('sent back by purchase'),
  'indent.procurement_rejected': indentRule('rejected by purchase'),
  'indent.major_exception': async ({ store, tenantId, id, data, directory }) => {
    const indent = await store.indents.findById(tenantId, id);
    return indent
      ? [{
          event: 'major_exception',
          users: [...directory.withPermission(PERMISSIONS.indentsApproveDirector), ...directory.withPermission(PERMISSIONS.indentsApproveMd), ...(await projectRoleUsers(store, tenantId, indent.projectId, ['PROJECT_HEAD']))],
          title: `Major BOQ exception on ${indent.code}`,
          body: `Material on this project goes ${Number(data['projectOverrunPct'] ?? 0)}% beyond the BOQ.`,
          link: `indent:${id}`,
        }]
      : [];
  },
  'purchase_order.submitted': poRule(null),
  'purchase_order.stage_approved': poRule(null),
  'purchase_order.approved': poRule('approved'),
  'purchase_order.sent_back': poRule('sent back'),
  'purchase_order.rejected': poRule('rejected'),
  'purchase_order.released': async ({ store, tenantId, id }) => {
    const po = await store.purchaseOrders.findById(tenantId, id);
    return po
      ? [{ event: 'progress', users: await projectRoleUsers(store, tenantId, po.projectId, ['SITE_ENGINEER', 'PROJECT_MANAGER']), title: `${po.code} released: delivery by ${po.deliveryDate}`, body: `Deliver to ${po.deliveryLocation}. Record a GRN when material arrives.`, link: 'deliveries:' }]
      : [];
  },
  'project.submitted': projectRule(false),
  'project.approved': projectRule(false),
  'project.sent_back': projectRule(true),
  'project.team_assigned': teamRule,
  'project.team_replaced': teamRule,
  'boq.submitted': boqRule(null),
  'boq.approved': boqRule('approved'),
  'boq.sent_back': boqRule('sent back'),
  'vendor.submitted': vendorRule(null),
  'vendor.change_submitted': vendorRule(null),
  'vendor.approved': vendorRule('approved'),
  'vendor.sent_back': vendorRule('sent back'),
  'grn.submitted': grnRule(null),
  'grn.approved': grnRule('approved'),
  'grn.rejected': grnRule('rejected'),
  'invoice.match_exception': invoiceRule(null),
  'invoice.exception_approved': invoiceRule('mismatch approved'),
  'invoice.rejected': invoiceRule('rejected'),
  'invoice.held': invoiceRule('put on hold'),
  'invoice.verified': async ({ store, tenantId, id, directory }) => {
    const invoice = await store.invoices.findById(tenantId, id);
    return invoice ? [{ event: 'progress', users: directory.withPermission(PERMISSIONS.paymentsManage), title: `Invoice ${invoice.code} verified: payment due ${invoice.dueDate}`, link: `invoice:${id}` }] : [];
  },
  'payment.requested': paymentRule(null),
  'payment.approved': paymentRule('approved for release'),
  'payment.rejected': paymentRule('rejected'),
  'tender.won': async ({ store, tenantId, id, directory }) => {
    const tender = await store.tenders.findById(tenantId, id);
    return tender ? [{ event: 'progress', users: directory.withPermission(PERMISSIONS.projectsManage), title: `Tender ${tender.code} won: create the project`, body: tender.title, link: `tender:${id}` }] : [];
  },
  'lead.created': async ({ store, tenantId, id }) => {
    const lead = await store.leads.findById(tenantId, id);
    return lead ? [{ event: 'assignment', users: [lead.ownerUserId], title: `Lead ${lead.code} is yours`, body: lead.companyName, link: `lead:${id}` }] : [];
  },
  'hr.leave.apply': leaveRule(null),
  'hr.leave.approve': leaveRule('approved'),
  'hr.leave.reject': leaveRule('rejected'),
  'hr.attendance.regularise': regularisationRule(null),
  'hr.attendance.regularise_approve': regularisationRule('approved'),
  'hr.attendance.regularise_reject': regularisationRule('rejected'),
  'hr.attendance.punch_approve': punchRule('approved'),
  'hr.attendance.punch_reject': punchRule('rejected'),
  'hr.site.request': siteRule(null),
  'hr.site.request.approve': siteRule('approved'),
  'hr.site.request.reject': siteRule('rejected'),
  'payroll.submitted': async (context) => {
    const run = await context.store.office.payrollRuns.findById(context.tenantId, context.id);
    return run ? waiting(context, pendingPayroll(run)) : [];
  },
  'payroll.sent_back': async ({ store, tenantId, id, data }) => {
    const run = await store.office.payrollRuns.findById(tenantId, id);
    return run ? [decided(run.submittedById, `Payroll ${run.month} sent back`, reason(data), `payroll:${id}`, true)] : [];
  },
  'payroll.approved': async ({ store, tenantId, id }) => {
    const run = await store.office.payrollRuns.findById(tenantId, id);
    if (!run) {
      return [];
    }
    const users = new Map((await store.hr.employees.list(tenantId)).map((employee) => [employee.id, employee.userId]));
    const slips = await store.office.payslips.list(tenantId, { where: { runId: id } });
    return [
      decided(run.submittedById, `Payroll ${run.month} approved`, null, `payroll:${id}`, true),
      ...slips.map((slip): Notice => ({ event: 'payslip', users: [users.get(slip.employeeId)], title: `Your payslip for ${run.month} is ready`, link: `payslip:${slip.id}`, personal: true })),
    ];
  },
};

export const NOTIFYING_ACTIONS: ReadonlySet<string> = new Set(Object.keys(RULES));

async function notifyFor(store: DataStore, input: AuditInput): Promise<void> {
  const rule = RULES[input.action];
  if (!rule || !input.tenantId || !input.entityId) {
    return;
  }
  try {
    const directory = await loadDirectory(store, input.tenantId);
    const notices = await rule({ store, tenantId: input.tenantId, id: input.entityId, data: input.metadata ?? {}, directory });
    await deliver(store, input.tenantId, directory, notices, input.actorUserId);
  } catch (error) {
    // A notification must never undo the work it is about.
    logger.error('Notification failed', { action: input.action, entityId: input.entityId, error });
  }
}

/**
 * Every module already records what happened in the audit log, inside its transaction.
 * This adds the notifications at that one point, so no module has to know about them.
 */
export function withNotifications(store: DataStore): DataStore {
  return {
    ...store,
    audit: {
      ...store.audit,
      async write(input) {
        await store.audit.write(input);
        await notifyFor(store, input);
      },
    },
    transaction: (work) => store.transaction((transaction) => work(withNotifications(transaction))),
  };
}
