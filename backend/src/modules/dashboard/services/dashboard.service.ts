import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { OPEN_OPPORTUNITY_STAGES } from '../../../shared/types/bd.js';
import type { HrActor } from '../../hr/services/hr-shared.js';
import { isActiveAssignment } from '../../../shared/types/projects.js';
import { sumMoney, sumQuantity } from '../../../shared/utils/decimal.js';
import { localToday } from '../../../shared/utils/people.js';
import { audienceUsers, listPending, loadDirectory, slaClock } from '../../approvals/services/pending.service.js';
import { hrSummary, myMonth, myWorkspace } from '../../hr/services/attendance.service.js';
import { summarizeOpportunities } from '../../opportunities/services/opportunity.service.js';
import { monthLabel, myPayslips } from '../../payroll/services/payroll.service.js';
import { procurementSummary } from '../../procurement/services/po.service.js';
import { listRfqs } from '../../procurement/services/rfq.service.js';
import type { ProcurementActor } from '../../procurement/services/procurement-shared.js';
import { isDelayed } from '../../projects/services/project.service.js';
import { expectedDeliveries, storesSummary } from '../../receipts/services/grn.service.js';
import { accountsSummary, projectCosts } from '../../receipts/services/payment.service.js';
import { isAccounts, type ReceiptsActor } from '../../receipts/services/receipts-shared.js';
import { runReport } from '../../reports/services/report.service.js';
import { words, type ColumnType, type ReportActor, type ReportColumn, type ReportOutput, type ReportRow } from '../../reports/services/report-types.js';
import { summarizeTenders } from '../../tenders/services/tender.service.js';

export type DashboardActor = {
  userId: string;
  opportunities: boolean;
  report: ReportActor;
  procurement: ProcurementActor;
  receipts: ReceiptsActor;
  hr: HrActor;
};

export type DashboardTile = {
  label: string;
  value: string | number | null;
  type: ColumnType;
  tone: 'navy' | 'blue' | 'gold' | 'green' | 'red';
  note: string | null;
  /** "report:key", "kind:id" or "place:"; the app turns it into a page address. */
  link: string | null;
  /** Good at zero; anything else needs attention. */
  alert: boolean;
};
/** Purchase money from order to payment, company-wide. */
export type DashboardFlow = { label: string; value: string; link: string }[];
export type DashboardChart = NonNullable<ReportOutput['chart']> & { link: string | null };
export type DashboardTable = { title: string; columns: ReportColumn[]; rows: ReportRow[]; empty: string; link: string | null };
export type DashboardSection = { flow?: DashboardFlow | null; tiles: DashboardTile[]; charts: DashboardChart[]; tables: DashboardTable[] };

type Report = Omit<ReportOutput, 'note'>;
type Context = { store: DataStore; tenantId: string; actor: DashboardActor; today: string; report(key: string): Promise<Report> };
type Definition = { key: string; title: string; allowed(actor: DashboardActor): boolean; build(context: Context): Promise<DashboardSection> };

const ROWS = 8;
const tile = (label: string, value: DashboardTile['value'], type: ColumnType, tone: DashboardTile['tone'], link: string | null = null, note: string | null = null): DashboardTile => ({ label, value, type, tone, note, link, alert: false });
/** A figure that is good at zero and needs attention otherwise. */
const alert = (label: string, value: number, link: string | null = null, note: string | null = null) =>
  ({ ...tile(label, value, 'number', value > 0 ? 'red' : 'green', link, note), alert: true });

async function purchaseFlow({ store, tenantId, actor }: Context): Promise<DashboardFlow | null> {
  if (!isAccounts(actor.receipts) && !actor.receipts.readAll && !actor.receipts.procurement) {
    return null;
  }
  const { totals } = await projectCosts(store, tenantId, actor.receipts);
  return Number(totals.committed) === 0
    ? null
    : [
        { label: 'Ordered', value: totals.committed, link: 'report:purchase-orders' },
        { label: 'Received', value: totals.received, link: 'report:goods-receipts' },
        { label: 'Invoiced', value: totals.invoiced, link: 'report:invoices' },
        { label: 'Paid', value: totals.paid, link: 'report:payments' },
      ];
}
const column = (key: string, label: string, type: ColumnType = 'text'): ReportColumn => ({ key, label, type });
const pick = (report: Report, ...keys: string[]) => keys.flatMap((key) => report.columns.find((item) => item.key === key) ?? []);
const kpi = (report: Report, label: string) => report.kpis.find((item) => item.label.startsWith(label))?.value ?? 0;
const chartOf = (report: Report, link: string): DashboardChart[] => (report.chart && report.chart.items.some((item) => item.value > 0) ? [{ ...report.chart, link }] : []);
const total = (rows: readonly ReportRow[], key: string) => sumMoney(rows.map((row) => String(row[key] ?? '0.00')));

const executive: Definition = {
  key: 'management',
  title: 'Management',
  allowed: (actor) => actor.report.readAll,
  async build(context) {
    const { store, tenantId, actor, report } = context;
    const [flow, approvals, projects, boq, orders, invoices, outstanding, pipeline] = await Promise.all([
      purchaseFlow(context), report('pending-approvals'), report('project-status'), report('boq-variance'), report('purchase-orders'), report('invoices'), report('vendor-outstanding'),
      actor.opportunities ? summarizeOpportunities(store, tenantId) : null,
    ]);
    const active = projects.rows.filter((row) => row.status === 'Active').length;
    const overdue = approvals.rows.filter((row) => row.sla === 'Overdue');
    return {
      flow,
      tiles: [
        ...(pipeline ? [tile('Open pipeline', pipeline.pipelineValue, 'money', 'blue', 'opportunities:', `${pipeline.open} opportunities`)] : []),
        tile('Active projects', active, 'number', 'navy', 'report:project-status', `${projects.rows.length} in total`),
        ...(flow ? [] : [tile('PO committed', kpi(orders, 'Committed'), 'money', 'gold', 'report:purchase-orders')]),
        tile('Vendor outstanding', kpi(outstanding, 'Outstanding'), 'money', 'gold', 'report:vendor-outstanding'),
        alert('Approvals past SLA', overdue.length, 'report:pending-approvals', `${approvals.rows.length} waiting`),
        alert('BOQ lines over limit', Number(kpi(boq, 'Lines over')), 'report:boq-variance'),
        alert('Projects with delays', Number(kpi(projects, 'With delayed')), 'report:project-status'),
        ...(flow ? [] : [tile('Paid to vendors', total(invoices.rows, 'paid'), 'money', 'green', 'report:payments')]),
      ],
      charts: [...chartOf(approvals, 'report:pending-approvals'), ...chartOf(outstanding, 'report:vendor-outstanding')],
      tables: [
        {
          title: 'Project cost', columns: pick(projects, 'code', 'name', 'status', 'progress', 'boq', 'committed', 'invoiced', 'paid'),
          rows: [...projects.rows].sort((a, b) => Number(b.committed ?? 0) - Number(a.committed ?? 0)).slice(0, ROWS), empty: 'No projects yet.', link: 'report:project-status',
        },
        { title: 'Approvals past SLA', columns: pick(approvals, 'type', 'code', 'about', 'waitingFor', 'waited'), rows: overdue.slice(0, ROWS), empty: 'Nothing is past its approval time.', link: 'report:pending-approvals' },
        {
          title: 'BOQ exceptions', columns: pick(boq, 'project', 'item', 'boq', 'indented', 'excess'),
          rows: boq.rows.filter((row) => row.state === 'Over BOQ').sort((a, b) => Number(b.excess) - Number(a.excess)).slice(0, ROWS), empty: 'No line is over its BOQ quantity.', link: 'report:boq-variance',
        },
      ],
    };
  },
};

const businessDevelopment: Definition = {
  key: 'bd',
  title: 'Business Development',
  allowed: (actor) => actor.report.leads,
  async build({ store, tenantId, actor, report }) {
    const [leads, followUps, pipeline] = await Promise.all([report('lead-pipeline'), report('follow-ups'), actor.opportunities ? summarizeOpportunities(store, tenantId) : null]);
    return {
      tiles: [
        tile('Leads', kpi(leads, 'Leads'), 'number', 'blue', 'report:lead-pipeline'),
        alert('Follow-ups overdue', Number(kpi(followUps, 'Overdue')), 'follow-ups:', `${kpi(followUps, 'Due today')} due today`),
        ...(pipeline
          ? [
              tile('Opportunity value', pipeline.pipelineValue, 'money', 'gold', 'opportunities:', `${pipeline.open} open`),
              tile('Won value', pipeline.wonValue, 'money', 'green', 'opportunities:', `${pipeline.won} won, ${pipeline.lost} lost`),
            ]
          : [tile('Win rate', kpi(leads, 'Win rate'), 'percent', 'green', 'report:lead-pipeline')]),
      ],
      charts: [
        ...chartOf(leads, 'report:lead-pipeline'),
        ...(pipeline && pipeline.open > 0
          ? [{ title: 'Open opportunity value by stage', type: 'money' as const, items: OPEN_OPPORTUNITY_STAGES.map((stage) => ({ label: words(stage), value: Number(pipeline.byStage[stage]?.value ?? 0) })), link: 'opportunities:' }]
          : []),
      ],
      tables: [
        {
          title: 'Follow-ups to make', columns: pick(followUps, 'code', 'client', 'contact', 'owner', 'due', 'days'), rows: [...followUps.rows].sort((a, b) => Number(b.days) - Number(a.days)).slice(0, ROWS),
          empty: 'No follow-up is due.', link: 'follow-ups:',
        },
      ],
    };
  },
};

const tenders: Definition = {
  key: 'tenders',
  title: 'Tenders',
  allowed: (actor) => actor.report.tenders,
  async build({ store, tenantId, report }) {
    const [register, summary] = await Promise.all([report('tenders'), summarizeTenders(store, tenantId)]);
    const open = register.rows.filter((row) => row.status !== 'Won' && row.status !== 'Lost');
    return {
      tiles: [
        tile('Open tenders', summary.open, 'number', 'blue', 'tenders:'),
        tile('Client decision pending', summary.pendingDecision, 'number', 'gold', 'tenders:'),
        tile('Won value', kpi(register, 'Won value'), 'money', 'green', 'report:tenders', `${summary.won} won`),
        tile('Lost value', kpi(register, 'Lost value'), 'money', 'navy', 'report:tenders', `${summary.lost} lost`),
      ],
      charts: chartOf(register, 'report:tenders'),
      tables: [{ title: 'Open tenders', columns: pick(register, 'code', 'title', 'client', 'versions', 'first', 'latest', 'final', 'status'), rows: open.slice(0, ROWS), empty: 'No open tender.', link: 'report:tenders' }],
    };
  },
};

/** Projects this person works on today; null means every project. */
async function myProjectIds({ store, tenantId, actor, today }: Context): Promise<string[] | null> {
  if (actor.report.readAll) {
    return null;
  }
  return [...new Set((await store.projectTeam.listOpenForUser(tenantId, actor.userId)).filter((member) => isActiveAssignment(member, today)).map((member) => member.projectId))];
}

const projects: Definition = {
  key: 'projects',
  title: 'Projects',
  allowed: () => true,
  async build(context) {
    const { store, tenantId, today, report } = context;
    const [status, boq, visible] = await Promise.all([report('project-status'), report('boq-variance'), myProjectIds(context)]);
    const open = status.rows.filter((row) => row.status !== 'Completed' && row.status !== 'Closed');
    const ids = open.map((row) => String(row._link).split(':')[1]!).filter((id) => !visible || visible.includes(id));
    const names = new Map(open.map((row) => [String(row._link).split(':')[1]!, row.code]));
    const [milestones, team] = await Promise.all([store.milestones.listForProjects(tenantId, ids), Promise.all(ids.map((id) => store.projectTeam.listForProject(tenantId, id)))]);
    const ahead = milestones.filter((item) => item.progress < 100).sort((a, b) => a.plannedEnd.localeCompare(b.plannedEnd));
    const people = new Set(team.flat().filter((member) => isActiveAssignment(member, today)).map((member) => member.userId));
    return {
      tiles: [
        tile(visible ? 'My projects' : 'Open projects', open.length, 'number', 'blue', 'projects:', `${people.size} people on the teams`),
        alert('Delayed milestones', milestones.filter((item) => isDelayed(item, today)).length, 'report:project-status'),
        alert('Open risks', open.reduce((sum, row) => sum + Number(row.risks ?? 0), 0), 'report:project-status'),
        alert('BOQ lines over limit', Number(kpi(boq, 'Lines over')), 'report:boq-variance'),
      ],
      charts: [
        ...(open.length > 0 ? [{ title: 'Progress by project (%)', type: 'number' as const, items: open.slice(0, ROWS).map((row) => ({ label: String(row.code), value: Number(row.progress ?? 0) })), link: 'report:project-status' }] : []),
        ...chartOf(boq, 'report:boq-variance'),
      ],
      tables: [
        { title: 'Projects', columns: pick(status, 'code', 'name', 'client', 'status', 'end', 'progress', 'delayed', 'risks'), rows: open.slice(0, ROWS), empty: 'You are not on a project team yet.', link: 'projects:' },
        {
          title: 'Next milestones', columns: [column('code', 'Project'), column('name', 'Milestone'), column('end', 'Planned end', 'date'), column('progress', 'Progress', 'percent'), column('state', 'Status', 'status')],
          rows: ahead.slice(0, ROWS).map((item) => ({ code: names.get(item.projectId) ?? '', name: item.name, end: item.plannedEnd, progress: item.progress, state: isDelayed(item, today) ? 'Late' : 'On plan', _link: `project:${item.projectId}` })),
          empty: 'No open milestone.', link: null,
        },
      ],
    };
  },
};

const procurement: Definition = {
  key: 'procurement',
  title: 'Procurement',
  allowed: (actor) => actor.report.procurement || actor.report.readAll,
  async build(context) {
    const { store, tenantId, actor, report } = context;
    const [flow, summary, orders, rfqs, indents] = await Promise.all([
      purchaseFlow(context), procurementSummary(store, tenantId, actor.procurement), report('purchase-orders'),
      listRfqs(store, tenantId, actor.procurement, { q: null, status: 'ISSUED', projectId: null, page: 1, pageSize: 100 }), report('indents'),
    ]);
    const queue = indents.rows.filter((row) => row.status === 'Approved' && row.purchase === 'Pending');
    return {
      flow,
      tiles: [
        tile('Indents to review', summary.reviewPending, 'number', 'gold', 'procurement:'),
        tile('RFQs with vendors', summary.rfqs.ISSUED ?? 0, 'number', 'blue', 'procurement-rfqs:', `${rfqs.rfqs.filter((row) => row.quoted > 1).length} ready to compare`),
        tile('POs waiting for approval', summary.purchaseOrders.PENDING_APPROVAL ?? 0, 'number', 'navy', 'procurement-orders:', `${summary.purchaseOrders.APPROVED ?? 0} approved, to release`),
        tile('POs released', summary.purchaseOrders.RELEASED ?? 0, 'number', 'green', 'report:purchase-orders'),
        ...(flow ? [] : [tile('Committed value', kpi(orders, 'Committed'), 'money', 'gold', 'report:purchase-orders')]),
        alert('Late deliveries', Number(kpi(orders, 'Late')), 'report:purchase-orders'),
      ],
      charts: chartOf(orders, 'report:purchase-orders'),
      tables: [
        {
          title: 'Quotations to compare', columns: [column('code', 'RFQ'), column('project', 'Project'), column('lines', 'Items', 'number'), column('invited', 'Asked', 'number'), column('quoted', 'Quoted', 'number')],
          rows: rfqs.rfqs.slice(0, ROWS).map((row) => ({ code: row.code, project: row.project ? `${row.project.code} · ${row.project.name}` : '', lines: row.lineCount, invited: row.invited, quoted: row.quoted, _link: `rfq:${row.id}` })),
          empty: 'No RFQ is with vendors.', link: 'procurement-rfqs:',
        },
        { title: 'Indents to review', columns: pick(indents, 'code', 'project', 'requiredBy', 'value', 'variance'), rows: queue.slice(0, ROWS), empty: 'No approved indent is waiting.', link: 'procurement:' },
      ],
    };
  },
};

const stores: Definition = {
  key: 'stores',
  title: 'Site and Stores',
  allowed: (actor) => actor.report.stores,
  async build({ store, tenantId, actor, report }) {
    const [summary, expected, receipts] = await Promise.all([storesSummary(store, tenantId, actor.receipts), expectedDeliveries(store, tenantId, actor.receipts), report('goods-receipts')]);
    const materials = new Map<string, { item: string; uom: string; ordered: string[]; accepted: string[]; balance: string[] }>();
    for (const line of expected.deliveries.flatMap((delivery) => delivery.lines)) {
      const key = `${line.description}|${line.uom}`;
      const row = materials.get(key) ?? { item: line.description, uom: line.uom, ordered: [], accepted: [], balance: [] };
      row.ordered.push(line.orderedQty);
      row.accepted.push(line.acceptedQty);
      row.balance.push(line.balanceQty);
      materials.set(key, row);
    }
    return {
      tiles: [
        tile('Deliveries expected', summary.expected, 'number', 'blue', 'deliveries:'),
        alert('Deliveries late', summary.overdue, 'deliveries:'),
        tile('GRNs waiting for approval', summary.grns.PENDING_APPROVAL ?? 0, 'number', 'gold', 'grns:', `${summary.grns.DRAFT ?? 0} in draft`),
        alert('Lines with rejections', Number(kpi(receipts, 'Lines with')), 'report:goods-receipts'),
      ],
      charts: chartOf(receipts, 'report:goods-receipts'),
      tables: [
        {
          title: 'Next deliveries', columns: [column('code', 'PO'), column('vendor', 'Vendor'), column('project', 'Project'), column('date', 'Deliver by', 'date'), column('state', 'Status', 'status')],
          rows: expected.deliveries.slice(0, ROWS).map((row) => ({
            code: row.po.code, vendor: row.vendor?.name ?? '', project: row.project ? `${row.project.code} · ${row.project.name}` : '', date: row.deliveryDate, state: row.overdue ? 'Late' : row.partlyReceived ? 'Part received' : 'Expected', _link: 'deliveries:',
          })),
          empty: 'Nothing is on its way.', link: 'deliveries:',
        },
        {
          title: 'Material balance', columns: [column('item', 'Material'), column('uom', 'UOM'), column('ordered', 'Ordered', 'number'), column('accepted', 'Accepted', 'number'), column('balance', 'To come', 'number')],
          rows: [...materials.values()].map((row) => ({ item: row.item, uom: row.uom, ordered: sumQuantity(row.ordered), accepted: sumQuantity(row.accepted), balance: sumQuantity(row.balance) })).slice(0, ROWS),
          empty: 'All ordered material has arrived.', link: 'report:boq-variance',
        },
      ],
    };
  },
};

const accounts: Definition = {
  key: 'accounts',
  title: 'Accounts',
  allowed: (actor) => actor.report.accounts || actor.report.readAll,
  async build(context) {
    const { store, tenantId, actor, report } = context;
    const [flow, summary, outstanding, payments, invoices] = await Promise.all([purchaseFlow(context), accountsSummary(store, tenantId, actor.receipts), report('vendor-outstanding'), report('payments'), report('invoices')]);
    const toDo = invoices.rows.filter((row) => row.status === 'Submitted' || row.status === 'On hold');
    return {
      flow,
      tiles: [
        tile('Invoices to verify', summary.toVerify, 'number', 'gold', 'invoices:'),
        alert('Mismatch on hold', summary.matchExceptions, 'invoices:', `${summary.invoices.ON_HOLD ?? 0} on hold in total`),
        tile('Due in 7 days', summary.dueThisWeek, 'money', 'blue', 'report:vendor-outstanding'),
        { ...tile('Overdue to vendors', summary.overdue, 'money', Number(summary.overdue) > 0 ? 'red' : 'green', 'report:vendor-outstanding'), alert: true },
        tile('Approved, to release', kpi(payments, 'Approved'), 'money', 'navy', 'payments:', `${summary.paymentsToRelease} payments`),
        ...(flow ? [] : [tile('Paid', kpi(payments, 'Paid'), 'money', 'green', 'report:payments')]),
      ],
      charts: [...chartOf(outstanding, 'report:vendor-outstanding'), ...chartOf(invoices, 'report:invoices')],
      tables: [
        { title: 'Invoices to act on', columns: pick(invoices, 'code', 'vendor', 'due', 'match', 'status', 'total'), rows: toDo.slice(0, ROWS), empty: 'Every invoice is verified.', link: 'invoices:' },
        {
          title: 'Largest balances', columns: [column('vendor', 'Vendor'), column('invoices', 'Invoices', 'number'), column('overdue', 'Overdue', 'money'), column('outstanding', 'Outstanding', 'money')],
          rows: summary.vendorBalances.slice(0, ROWS).map((row) => ({ vendor: row.vendor.name, invoices: row.invoices, overdue: row.overdue, outstanding: row.outstanding, _link: `vendor:${row.vendor.id}` })),
          empty: 'Nothing is owed to vendors.', link: 'report:vendor-outstanding',
        },
      ],
    };
  },
};

const PAYROLL_STATE = { NOT_STARTED: 'Not started', DRAFT: 'Draft', SUBMITTED: 'Waiting for approval', APPROVED: 'Approved' } as const;

const people: Definition = {
  key: 'hr',
  title: 'HR',
  allowed: (actor) => actor.report.hr,
  async build({ store, tenantId, actor }) {
    const summary = await hrSummary(store, tenantId, actor.hr);
    const { today, queues, headcount } = summary;
    return {
      tiles: [
        tile('Headcount', headcount.active, 'number', 'blue', 'hr:', `${headcount.onNotice} on notice`),
        tile('Present today', today.present, 'number', 'green', 'register:', `${today.late} late`),
        alert('Not marked today', today.notMarked, 'register:', `${today.onLeave} on leave`),
        tile('Leave to decide', queues.leave, 'number', 'gold', 'leave:'),
        tile('Attendance to review', queues.punchExceptions + queues.regularisations, 'number', 'gold', 'attendance:'),
        tile('Site requests', queues.siteRequests, 'number', 'navy', 'site-requests:'),
        tile('Payroll', PAYROLL_STATE[summary.payroll.status], 'text', summary.payroll.status === 'APPROVED' ? 'green' : 'navy', 'payroll-runs:', monthLabel(summary.payroll.month)),
      ],
      charts: [
        {
          title: 'Attendance today', type: 'number', link: 'register:',
          items: [
            { label: 'Present', value: today.present }, { label: 'On leave', value: today.onLeave }, { label: 'Not marked', value: today.notMarked }, { label: 'Waiting for review', value: today.pendingReview }, { label: 'Holiday or week off', value: today.off },
          ],
        },
        { title: 'Headcount by department', type: 'number', link: 'hr:', items: headcount.byDepartment.slice(0, 10).map((row) => ({ label: row.name, value: row.count })) },
      ],
      tables: [],
    };
  },
};

const DAY_LABEL: Record<string, string> = { PRESENT: 'Present', IN_PROGRESS: 'At work', NOT_MARKED: 'Not marked', ON_LEAVE: 'On leave', HOLIDAY: 'Holiday', WEEKLY_OFF: 'Weekly off' };

const personal: Definition = {
  key: 'me',
  title: 'My day',
  allowed: () => true,
  async build(context) {
    const { store, tenantId, actor, today } = context;
    const ids = actor.report.readAll ? (await store.projectTeam.listOpenForUser(tenantId, actor.userId)).filter((member) => isActiveAssignment(member, today)).map((member) => member.projectId) : ((await myProjectIds(context)) ?? []);
    const [me, mine] = await Promise.all([myWorkspace(store, tenantId, actor.hr), store.projects.findManyByIds(tenantId, [...new Set(ids)])]);
    const projectTable: DashboardTable = {
      title: 'My projects', columns: [column('code', 'Project'), column('name', 'Name'), column('client', 'Client'), column('status', 'Status', 'status')],
      rows: mine.slice(0, ROWS).map((project) => ({ code: project.code, name: project.name, client: project.clientName, status: words(project.status), _link: `project:${project.id}` })), empty: 'You are not on a project team yet.', link: 'projects:',
    };
    if (!me.employee) {
      return { tiles: [], charts: [], tables: [projectTable] };
    }
    const [month, slips] = await Promise.all([myMonth(store, tenantId, actor.hr, undefined), myPayslips(store, tenantId, actor.userId)]);
    const latest = slips.payslips[0];
    const balances = me.leaveBalances.filter((balance) => !balance.unlimited);
    const requests = me.leaveRequests.filter((request) => request.status === 'PENDING').length;
    return {
      tiles: [
        tile('Today', DAY_LABEL[me.today.status] ?? words(me.today.status), 'text', me.today.punchedIn ? 'green' : 'gold', 'workspace:', me.today.firstIn ? `In at ${me.today.firstIn}` : 'No punch yet'),
        tile('Days present this month', month.totals.present, 'number', 'blue', 'workspace:', `${month.totals.late} late, ${month.totals.absent} absent`),
        tile('Leave left', balances.reduce((sum, balance) => sum + (balance.available ?? 0), 0), 'number', 'navy', 'workspace:', `${requests} waiting for approval`),
        ...(latest ? [tile('Last payslip', latest.net, 'money', 'green', `payslip:${latest.id}`, monthLabel(latest.month))] : []),
      ],
      charts: balances.length > 0 ? [{ title: 'Leave left by type (days)', type: 'number', link: 'workspace:', items: balances.map((balance) => ({ label: balance.leaveType.name, value: balance.available ?? 0 })) }] : [],
      tables: [
        projectTable,
        {
          title: 'My sites', columns: [column('code', 'Site'), column('name', 'Name'), column('from', 'From', 'date'), column('to', 'To', 'date')],
          rows: me.assignments.filter((row) => row.activeToday && row.site).slice(0, ROWS).map((row) => ({ code: row.site!.code, name: row.site!.name, from: row.validFrom, to: row.validTo, _link: 'workspace:' })), empty: 'No site is assigned for today.', link: 'workspace:',
        },
      ],
    };
  },
};

const DEFINITIONS: readonly Definition[] = [executive, businessDevelopment, tenders, projects, procurement, stores, accounts, people, personal];

/** What waits for this person's own decision, oldest first. */
export async function myApprovals(store: DataStore, tenantId: string, userId: string) {
  const [items, directory] = await Promise.all([listPending(store, tenantId), loadDirectory(store, tenantId)]);
  const mine = (await Promise.all(items.map(async (item) => ((await audienceUsers(store, tenantId, directory, item.audience)).includes(userId) ? item : null)))).filter((item) => item !== null);
  const clock = await slaClock(store, tenantId, mine);
  const rows = mine
    .sort((a, b) => a.since.getTime() - b.since.getTime())
    .map((item) => ({ type: item.type, code: item.code, about: item.about, value: item.value, since: item.since.toISOString(), overdue: clock.overdue(item.since), link: item.link }));
  return { total: rows.length, overdue: rows.filter((row) => row.overdue).length, items: rows.slice(0, 20) };
}

export async function dashboardOverview(store: DataStore, tenantId: string, actor: DashboardActor) {
  return { sections: DEFINITIONS.filter((item) => item.allowed(actor)).map(({ key, title }) => ({ key, title })), approvals: await myApprovals(store, tenantId, actor.userId) };
}

export async function dashboardSection(store: DataStore, tenantId: string, actor: DashboardActor, key: string) {
  const definition = DEFINITIONS.find((item) => item.key === key);
  if (!definition) {
    throw new AppError(404, 'DASHBOARD_NOT_FOUND', 'That dashboard does not exist.');
  }
  if (!definition.allowed(actor)) {
    throw new AppError(403, 'PERMISSION_DENIED', 'You do not have access to this dashboard.');
  }
  const report = (name: string) => runReport(store, tenantId, actor.report, name, { from: null, to: null, projectId: null });
  return { key: definition.key, title: definition.title, flow: null, ...(await definition.build({ store, tenantId, actor, today: localToday(), report })) };
}
