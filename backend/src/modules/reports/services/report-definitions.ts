import type { IndentRecord } from '../../../shared/types/indents.js';
import { LEAD_STATUSES } from '../../../shared/types/leads.js';
import type { ProjectRecord } from '../../../shared/types/projects.js';
import type { PurchaseOrderRecord } from '../../../shared/types/procurement.js';
import { compareQuantity, lineAmount, subtractMoney, subtractQuantity, sumMoney, sumQuantity } from '../../../shared/utils/decimal.js';
import { daysBetween, loadPeople, personOf } from '../../../shared/utils/people.js';
import { listPending, slaClock } from '../../approvals/services/pending.service.js';
import {
  datesBetween,
  dayAttendance,
  fullName,
  isEmployedOn,
  loadAttendanceInputs,
  loadCalendar,
  localDateOf,
} from '../../hr/services/hr-shared.js';
import { displayCode } from '../../procurement/services/po.service.js';
import { isDelayed, progressOf } from '../../projects/services/project.service.js';
import { paymentPosition } from '../../receipts/services/invoice.service.js';
import { loadAll, projectBriefs } from '../../receipts/services/receipts-shared.js';
import { AppError } from '../../../shared/errors/app-error.js';
import { groupBy, inRange, percent, words, type ReportContext, type ReportDefinition, type ReportRow } from './report-types.js';

// ---------- shared loading ----------

const LIVE_PO = (po: PurchaseOrderRecord) => po.status === 'APPROVED' || po.status === 'RELEASED' || (po.revision > 0 && po.status !== 'CANCELLED');
const LIVE_INVOICE = new Set(['SUBMITTED', 'ON_HOLD', 'VERIFIED']);

const money = (values: readonly (string | null)[]) => sumMoney(values.filter((value): value is string => value !== null));

async function projectsFor({ store, tenantId, filters, visibleProjects }: ReportContext): Promise<ProjectRecord[]> {
  const visible = await visibleProjects();
  const all = await loadAll((page, pageSize) => store.projects.list(tenantId, { q: null, status: null, visibleTo: null, page, pageSize }));
  return all.filter((project) => (visible === null || visible.includes(project.id)) && (filters.projectId === null || project.id === filters.projectId));
}

const allPos = ({ store, tenantId, filters }: ReportContext) =>
  loadAll((page, pageSize) => store.purchaseOrders.list(tenantId, { q: null, status: null, projectId: filters.projectId, vendorId: null, rfqId: null, page, pageSize }));
const allInvoices = ({ store, tenantId, filters }: ReportContext) =>
  loadAll((page, pageSize) => store.invoices.list(tenantId, { q: null, status: null, matchStatus: null, projectId: filters.projectId, poId: null, vendorId: null, page, pageSize }));
const allIndents = async ({ store, tenantId, filters, visibleProjects }: ReportContext) => {
  const projectIds = await visibleProjects();
  return loadAll((page, pageSize) => store.indents.list(tenantId, { q: null, status: null, projectId: filters.projectId, projectIds, page, pageSize }));
};
const allGrns = async ({ store, tenantId, filters, actor, visibleProjects }: ReportContext) => {
  const projectIds = actor.storesAll ? null : await visibleProjects();
  return loadAll((page, pageSize) => store.grns.list(tenantId, { q: null, status: null, projectId: filters.projectId, projectIds, poId: null, page, pageSize }));
};

async function vendorNames({ store, tenantId }: ReportContext) {
  const vendors = await loadAll((page, pageSize) => store.vendors.list(tenantId, { q: null, status: null, categoryId: null, page, pageSize }));
  return new Map(vendors.map((vendor) => [vendor.id, vendor.tradeName ?? vendor.legalName]));
}

const projectName = (projects: Awaited<ReturnType<typeof projectBriefs>>, id: string) => {
  const project = projects.get(id);
  return project ? `${project.code} · ${project.name}` : '';
};

/** Orders PO lines by purchase order so receipts can be compared with what was ordered. */
const byPo = <T extends { poId: string }>(rows: readonly T[]) => {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    map.set(row.poId, [...(map.get(row.poId) ?? []), row]);
  }
  return map;
};

// ---------- management ----------

const pendingApprovals: ReportDefinition = {
  key: 'pending-approvals',
  group: 'Management',
  title: 'Pending approvals and SLA',
  description: 'Everything waiting for a decision, who it waits for, and whether it is past the approval SLA.',
  dateLabel: null,
  byProject: false,
  allowed: (actor) => actor.readAll,
  async run(context) {
    const { store, tenantId } = context;
    // Leave, attendance and payroll decisions are personal, so they stay in the HR pages.
    const items = (await listPending(store, tenantId)).filter((item) => !item.personal);
    const clock = await slaClock(store, tenantId, items);
    const rules = clock.rules;
    const rows = items
      .map((item): ReportRow => {
        const waited = clock.waited(item.since);
        return {
          type: item.type, code: item.code, about: item.about, waitingFor: item.waitingFor, value: item.value, since: localDateOf(item.since), waited,
          sla: clock.overdue(item.since) ? 'Overdue' : 'Within SLA', _link: item.link,
        };
      })
      .sort((a, b) => Number(b.waited) - Number(a.waited));
    return {
      columns: [
        { key: 'type', label: 'Type', type: 'text' },
        { key: 'code', label: 'Document', type: 'text' },
        { key: 'about', label: 'Project / vendor', type: 'text' },
        { key: 'waitingFor', label: 'Waiting for', type: 'text' },
        { key: 'value', label: 'Value', type: 'money' },
        { key: 'since', label: 'Since', type: 'date' },
        { key: 'waited', label: 'Working hours', type: 'number' },
        { key: 'sla', label: 'SLA', type: 'status' },
      ],
      rows,
      kpis: [
        { label: 'Pending', value: rows.length, type: 'number' },
        { label: 'Past SLA', value: rows.filter((row) => row.sla === 'Overdue').length, type: 'number' },
        { label: 'Longest wait (working hours)', value: Number(rows[0]?.waited ?? 0), type: 'number' },
      ],
      chart: { title: 'Waiting for', type: 'number', items: groupBy(rows, (row) => String(row.waitingFor), () => 1) },
      note: `SLA: ${rules.hours} working hours per step, ${rules.start} to ${rules.end}. Change it in Settings > Approval SLA.`,
    };
  },
};

// ---------- business development ----------

const leadPipeline: ReportDefinition = {
  key: 'lead-pipeline',
  group: 'Business Development',
  title: 'Lead pipeline',
  description: 'Leads by status, source and owner, with expected value.',
  dateLabel: 'Lead date',
  byProject: false,
  allowed: (actor) => actor.leads,
  async run({ store, tenantId, filters }) {
    const leads = await loadAll((page, pageSize) =>
      store.leads.list(tenantId, {
        q: null, status: null, source: null, ownerUserId: null, leadDateFrom: filters.from, leadDateTo: filters.to, followUpDate: null, includeArchived: false,
        page, pageSize, sortBy: 'leadDate', sortDir: 'desc',
      }),
    );
    const people = await loadPeople(store, leads.map((lead) => lead.ownerUserId));
    const count = (...statuses: string[]) => leads.filter((lead) => statuses.includes(lead.status)).length;
    const won = count('WON');
    const lost = count('LOST');
    return {
      columns: [
        { key: 'code', label: 'Lead', type: 'text' },
        { key: 'date', label: 'Date', type: 'date' },
        { key: 'client', label: 'Client', type: 'text' },
        { key: 'project', label: 'Project', type: 'text' },
        { key: 'source', label: 'Source', type: 'text' },
        { key: 'owner', label: 'Owner', type: 'text' },
        { key: 'status', label: 'Status', type: 'status' },
        { key: 'value', label: 'Expected value', type: 'money', total: true },
        { key: 'followUp', label: 'Next follow-up', type: 'date' },
      ],
      rows: leads.map((lead) => ({
        code: lead.code, date: lead.leadDate, client: lead.companyName, project: lead.projectName, source: words(lead.source), owner: personOf(people, lead.ownerUserId).name,
        status: words(lead.status), value: lead.expectedValue, followUp: lead.nextFollowUpDate, _link: `lead:${lead.id}`,
      })),
      kpis: [
        { label: 'Leads', value: leads.length, type: 'number' },
        { label: 'Won', value: won, type: 'number' },
        { label: 'Lost', value: lost, type: 'number' },
        { label: 'Win rate (won ÷ won + lost)', value: percent(won, won + lost) ?? '', type: 'percent' },
      ],
      chart: { title: 'Leads by status', type: 'number', items: groupBy(leads, (lead) => words(lead.status), () => 1, LEAD_STATUSES.map(words)) },
    };
  },
};

const followUps: ReportDefinition = {
  key: 'follow-ups',
  group: 'Business Development',
  title: 'Follow-ups due and overdue',
  description: 'Open leads whose next follow-up is today or already missed.',
  dateLabel: null,
  byProject: false,
  allowed: (actor) => actor.leads,
  async run({ store, tenantId, today }) {
    const leads = await store.leads.listFollowUpsDue(tenantId, { from: null, to: today, ownerUserId: null, limit: 5000 });
    const people = await loadPeople(store, leads.map((lead) => lead.ownerUserId));
    const rows: ReportRow[] = leads.map((lead) => ({
      code: lead.code, client: lead.companyName, contact: lead.contactPerson, mobile: lead.mobile, owner: personOf(people, lead.ownerUserId).name, status: words(lead.status),
      due: lead.nextFollowUpDate, days: daysBetween(lead.nextFollowUpDate!, today), _link: `lead:${lead.id}`,
    }));
    return {
      columns: [
        { key: 'code', label: 'Lead', type: 'text' },
        { key: 'client', label: 'Client', type: 'text' },
        { key: 'contact', label: 'Contact', type: 'text' },
        { key: 'mobile', label: 'Mobile', type: 'text' },
        { key: 'owner', label: 'Owner', type: 'text' },
        { key: 'status', label: 'Lead status', type: 'status' },
        { key: 'due', label: 'Follow-up date', type: 'date' },
        { key: 'days', label: 'Days overdue', type: 'number' },
      ],
      rows,
      kpis: [
        { label: 'Overdue', value: rows.filter((row) => Number(row.days) > 0).length, type: 'number' },
        { label: 'Due today', value: rows.filter((row) => row.days === 0).length, type: 'number' },
      ],
      chart: { title: 'By owner', type: 'number', items: groupBy(rows, (row) => String(row.owner), () => 1) },
    };
  },
};

const tenderRegister: ReportDefinition = {
  key: 'tenders',
  group: 'Business Development',
  title: 'Tender and quotation register',
  description: 'First, latest and final quotation per tender, with win or loss and the reason.',
  dateLabel: 'Received date',
  byProject: false,
  allowed: (actor) => actor.tenders,
  async run({ store, tenantId, filters }) {
    const all = await loadAll((page, pageSize) => store.tenders.list(tenantId, { q: null, status: null, ownerUserId: null, opportunityId: null, page, pageSize }));
    const tenders = all.filter((tender) => inRange(tender.receivedDate, filters));
    const [quotes, leads] = await Promise.all([
      Promise.all(tenders.map((tender) => store.quotations.listForTender(tenantId, tender.id))),
      store.leads.findManyByIds(tenantId, [...new Set(tenders.map((tender) => tender.leadId))]),
    ]);
    const clients = new Map(leads.map((lead) => [lead.id, lead.companyName]));
    const rows = tenders.map((tender, index): ReportRow => {
      const versions = [...quotes[index]!].sort((a, b) => a.versionNumber - b.versionNumber);
      const final = [...versions].reverse().find((quote) => quote.isFinal);
      return {
        code: tender.code, title: tender.title, client: clients.get(tender.leadId) ?? '', received: tender.receivedDate,
        packages: [tender.hasInterior && 'Interior', tender.hasMep && 'MEP', tender.hasHvac && 'HVAC'].filter(Boolean).join(', '),
        versions: versions.length, first: versions[0]?.subtotal ?? null, latest: versions.at(-1)?.subtotal ?? null, final: final?.subtotal ?? null,
        status: words(tender.status), reason: tender.lossReason, _link: `tender:${tender.id}`,
      };
    });
    const latest = (status: (value: string) => boolean) => money(tenders.map((tender, index) => (status(tender.status) ? ((rows[index]!.final ?? rows[index]!.latest) as string | null) : null)));
    return {
      columns: [
        { key: 'code', label: 'Tender', type: 'text' },
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'client', label: 'Client', type: 'text' },
        { key: 'received', label: 'Received', type: 'date' },
        { key: 'packages', label: 'Packages', type: 'text' },
        { key: 'versions', label: 'Versions', type: 'number' },
        { key: 'first', label: 'First quote', type: 'money' },
        { key: 'latest', label: 'Latest quote', type: 'money' },
        { key: 'final', label: 'Final quote', type: 'money' },
        { key: 'status', label: 'Status', type: 'status' },
        { key: 'reason', label: 'Loss reason', type: 'text' },
      ],
      rows,
      kpis: [
        { label: 'Tenders', value: tenders.length, type: 'number' },
        { label: 'Open value', value: latest((status) => status !== 'WON' && status !== 'LOST'), type: 'money' },
        { label: 'Won value', value: latest((status) => status === 'WON'), type: 'money' },
        { label: 'Lost value', value: latest((status) => status === 'LOST'), type: 'money' },
      ],
      chart: { title: 'Tenders by status', type: 'number', items: groupBy(tenders, (tender) => words(tender.status), () => 1) },
      note: 'Quotation values are before tax.',
    };
  },
};

// ---------- projects ----------

/** Cost columns are for people who may see procurement or accounts figures. */
const seesCosts = ({ actor }: ReportContext) => actor.readAll || actor.accounts || actor.procurement;

const projectStatus: ReportDefinition = {
  key: 'project-status',
  group: 'Projects',
  title: 'Project status and cost',
  description: 'Progress, delayed milestones, BOQ value and money committed, received, invoiced and paid.',
  dateLabel: 'Start date',
  byProject: true,
  allowed: () => true,
  async run(context) {
    const { store, tenantId, filters, today } = context;
    const projects = (await projectsFor(context)).filter((project) => inRange(project.startDate, filters));
    const ids = projects.map((project) => project.id);
    const costs = seesCosts(context);
    const [milestones, risks, pos, invoices] = await Promise.all([
      store.milestones.listForProjects(tenantId, ids),
      store.risks.openCounts(tenantId, ids),
      costs ? allPos(context) : [],
      costs ? allInvoices(context) : [],
    ]);
    const live = invoices.filter((invoice) => LIVE_INVOICE.has(invoice.status));
    const payments = live.length ? await store.payments.listForInvoices(tenantId, live.map((invoice) => invoice.id)) : [];
    const rows: ReportRow[] = [];
    for (const project of projects) {
      const own = milestones.filter((item) => item.projectId === project.id);
      const boq = (await store.boq.listVersions(tenantId, project.id)).find((version) => version.status === 'APPROVED');
      const committed = money(pos.filter((po) => po.projectId === project.id && LIVE_PO(po)).map((po) => po.total));
      const invoiced = money(live.filter((invoice) => invoice.projectId === project.id).map((invoice) => invoice.total));
      rows.push({
        code: project.code, name: project.name, client: project.clientName, status: words(project.status).replace('pm ', 'PM ').replace('ph ', 'PH '), start: project.startDate, end: project.endDate,
        progress: progressOf(own), delayed: own.filter((item) => isDelayed(item, today)).length, risks: risks[project.id] ?? 0,
        contract: project.contractValue, boq: boq?.totalValue ?? null,
        ...(costs
          ? { committed, invoiced, paid: money(payments.filter((payment) => payment.projectId === project.id && payment.status === 'PAID').map((payment) => payment.amount)) }
          : {}),
        _link: `project:${project.id}`,
      });
    }
    return {
      columns: [
        { key: 'code', label: 'Project', type: 'text' },
        { key: 'name', label: 'Name', type: 'text' },
        { key: 'client', label: 'Client', type: 'text' },
        { key: 'status', label: 'Status', type: 'status' },
        { key: 'start', label: 'Start', type: 'date' },
        { key: 'end', label: 'End', type: 'date' },
        { key: 'progress', label: 'Progress', type: 'percent' },
        { key: 'delayed', label: 'Delayed milestones', type: 'number' },
        { key: 'risks', label: 'Open risks', type: 'number' },
        { key: 'contract', label: 'Contract value', type: 'money', total: true },
        { key: 'boq', label: 'BOQ value', type: 'money', total: true },
        ...(costs
          ? ([
              { key: 'committed', label: 'PO committed', type: 'money', total: true },
              { key: 'invoiced', label: 'Invoiced', type: 'money', total: true },
              { key: 'paid', label: 'Paid', type: 'money', total: true },
            ] as const)
          : []),
      ],
      rows,
      kpis: [
        { label: 'Projects', value: rows.length, type: 'number' },
        { label: 'With delayed milestones', value: rows.filter((row) => Number(row.delayed) > 0).length, type: 'number' },
        { label: 'Contract value', value: money(projects.map((project) => project.contractValue)), type: 'money' },
        ...(costs ? [{ label: 'PO committed', value: money(rows.map((row) => row.committed as string)), type: 'money' as const }] : []),
      ],
      chart: { title: 'Contract value by project', type: 'money', items: groupBy(projects, (project) => project.code, (project) => Number(project.contractValue)) },
      note: `Contract and BOQ values are before tax.${costs ? ' PO, invoice and payment amounts include tax.' : ''}`,
    };
  },
};

const boqVariance: ReportDefinition = {
  key: 'boq-variance',
  group: 'Projects',
  title: 'BOQ vs actual',
  description: 'Approved BOQ quantity against what was indented, ordered and accepted on site, line by line.',
  dateLabel: null,
  byProject: true,
  allowed: () => true,
  async run(context) {
    const { store, tenantId } = context;
    const projects = await projectsFor(context);
    const pos = (await allPos(context)).filter(LIVE_PO);
    const grns = (await store.grns.listForPos(tenantId, pos.map((po) => po.id))).filter((grn) => grn.status === 'APPROVED');
    const [poLines, grnLines] = await Promise.all([
      store.purchaseOrders.listLines(tenantId, pos.map((po) => po.id)),
      store.grns.listLines(tenantId, grns.map((grn) => grn.id)),
    ]);
    const total = <T extends { boqItemId: string | null }>(lines: readonly T[], itemId: string, quantity: (line: T) => string) =>
      sumQuantity(lines.filter((line) => line.boqItemId === itemId).map(quantity));
    const rows: ReportRow[] = [];
    for (const project of projects) {
      const versions = await store.boq.listVersions(tenantId, project.id);
      const version = versions.find((item) => item.status === 'APPROVED');
      if (!version) {
        continue;
      }
      const [items, lines, committed] = await Promise.all([
        store.boq.listItems(tenantId, project.id),
        store.boq.listLines(tenantId, [version.id]),
        store.indents.committedLines(tenantId, project.id, ['APPROVED'], null),
      ]);
      const itemOf = new Map(items.map((item) => [item.id, item]));
      for (const line of lines) {
        const indented = total(committed, line.itemId, (row) => row.quantity);
        const over = compareQuantity(indented, line.quantity) > 0;
        rows.push({
          project: project.code, package: words(itemOf.get(line.itemId)?.package ?? '').replace('Mep', 'MEP').replace('Hvac', 'HVAC'), item: line.description, uom: line.uom,
          boq: line.quantity, indented, ordered: total(poLines, line.itemId, (row) => row.quantity), received: total(grnLines, line.itemId, (row) => row.acceptedQty),
          balance: subtractQuantity(line.quantity, indented), used: percent(indented, line.quantity),
          excess: over ? lineAmount(subtractQuantity(indented, line.quantity), line.rate) : '0.00',
          state: over ? 'Over BOQ' : compareQuantity(indented, '0') === 0 ? 'Not indented' : 'Within BOQ', _link: `boq:${project.id}`,
        });
      }
    }
    const over = rows.filter((row) => row.state === 'Over BOQ');
    return {
      columns: [
        { key: 'project', label: 'Project', type: 'text' },
        { key: 'package', label: 'Package', type: 'text' },
        { key: 'item', label: 'Item', type: 'text' },
        { key: 'uom', label: 'UOM', type: 'text' },
        { key: 'boq', label: 'BOQ qty', type: 'number' },
        { key: 'indented', label: 'Indented', type: 'number' },
        { key: 'ordered', label: 'Ordered', type: 'number' },
        { key: 'received', label: 'Accepted', type: 'number' },
        { key: 'balance', label: 'BOQ balance', type: 'number' },
        { key: 'used', label: 'Used', type: 'percent' },
        { key: 'excess', label: 'Excess value', type: 'money', total: true },
        { key: 'state', label: 'Status', type: 'status' },
      ],
      rows,
      kpis: [
        { label: 'BOQ lines', value: rows.length, type: 'number' },
        { label: 'Lines over BOQ', value: over.length, type: 'number' },
        { label: 'Excess value', value: money(over.map((row) => row.excess as string)), type: 'money' },
      ],
      chart: { title: 'BOQ lines by status', type: 'number', items: groupBy(rows, (row) => String(row.state), () => 1, ['Within BOQ', 'Over BOQ', 'Not indented']) },
      note: 'Indented counts approved indents only. Items that are not in the BOQ are on the indent register.',
    };
  },
};

const indentRegister: ReportDefinition = {
  key: 'indents',
  group: 'Projects',
  title: 'Indent register',
  description: 'Material requests with value, BOQ variance, approval and purchase review status.',
  dateLabel: 'Raised date',
  byProject: true,
  allowed: () => true,
  async run(context) {
    const { store, tenantId, filters } = context;
    const indents: IndentRecord[] = (await allIndents(context)).filter((indent) => inRange(localDateOf(indent.createdAt), filters));
    const [projects, people] = await Promise.all([projectBriefs(store, tenantId, indents.map((indent) => indent.projectId)), loadPeople(store, indents.map((indent) => indent.raisedById))]);
    const flags = { NONE: 'None', ABOVE_THRESHOLD: 'Above limit', MAJOR: 'Major exception' } as const;
    return {
      columns: [
        { key: 'code', label: 'Indent', type: 'text' },
        { key: 'date', label: 'Raised', type: 'date' },
        { key: 'project', label: 'Project', type: 'text' },
        { key: 'purpose', label: 'Purpose', type: 'text' },
        { key: 'raisedBy', label: 'Raised by', type: 'text' },
        { key: 'requiredBy', label: 'Required by', type: 'date' },
        { key: 'value', label: 'Estimated value', type: 'money', total: true },
        { key: 'variance', label: 'BOQ variance', type: 'status' },
        { key: 'nonBoq', label: 'Non-BOQ items', type: 'text' },
        { key: 'status', label: 'Approval', type: 'status' },
        { key: 'purchase', label: 'Purchase review', type: 'status' },
      ],
      rows: indents.map((indent) => ({
        code: indent.code, date: localDateOf(indent.createdAt), project: projectName(projects, indent.projectId), purpose: indent.purpose, raisedBy: personOf(people, indent.raisedById).name,
        requiredBy: indent.requiredBy, value: indent.estimatedValue, variance: flags[indent.varianceFlag], nonBoq: indent.hasNonBoq ? 'Yes' : 'No', status: words(indent.status),
        purchase: indent.procurementStatus === 'NONE' ? null : words(indent.procurementStatus), _link: `indent:${indent.id}`,
      })),
      kpis: [
        { label: 'Indents', value: indents.length, type: 'number' },
        { label: 'Waiting for approval', value: indents.filter((indent) => indent.status === 'PENDING_APPROVAL').length, type: 'number' },
        { label: 'With BOQ variance', value: indents.filter((indent) => indent.varianceFlag !== 'NONE').length, type: 'number' },
        { label: 'Approved value', value: money(indents.filter((indent) => indent.status === 'APPROVED').map((indent) => indent.estimatedValue)), type: 'money' },
      ],
      chart: { title: 'Indents by status', type: 'number', items: groupBy(indents, (indent) => words(indent.status), () => 1) },
    };
  },
};

// ---------- procurement and stores ----------

const poRegister: ReportDefinition = {
  key: 'purchase-orders',
  group: 'Procurement',
  title: 'Purchase order register',
  description: 'PO value, approval and release, and how much has been delivered.',
  dateLabel: 'PO date',
  byProject: true,
  allowed: (actor) => actor.procurement || actor.readAll,
  async run(context) {
    const { store, tenantId, filters, today } = context;
    const pos = (await allPos(context)).filter((po) => inRange(localDateOf(po.createdAt), filters));
    const ids = pos.map((po) => po.id);
    const [vendors, projects, lines, received] = await Promise.all([
      vendorNames(context),
      projectBriefs(store, tenantId, pos.map((po) => po.projectId)),
      store.purchaseOrders.listLines(tenantId, ids).then(byPo),
      store.grns.receivedLines(tenantId, ids).then((rows) => byPo(rows.filter((row) => row.grnStatus === 'APPROVED'))),
    ]);
    const rows = pos.map((po): ReportRow => {
      const own = lines.get(po.id) ?? [];
      const accepted = received.get(po.id) ?? [];
      // Delivered share by value, so lines in different units can be added up.
      const deliveredValue = money(own.map((line) => lineAmount(sumQuantity(accepted.filter((row) => row.indentLineId === line.indentLineId).map((row) => row.acceptedQty)), line.rate)));
      const delivered = po.status === 'DRAFT' || po.status === 'CANCELLED' ? null : percent(deliveredValue, money(own.map((line) => line.amount)));
      return {
        code: displayCode(po), date: localDateOf(po.createdAt), vendor: vendors.get(po.vendorId) ?? '', project: projectName(projects, po.projectId), total: po.total, status: words(po.status),
        deliveryDate: po.deliveryDate, delivered, late: po.status === 'RELEASED' && po.deliveryDate < today && (delivered ?? 0) < 100 ? 'Late' : 'No', _link: `po:${po.id}`,
      };
    });
    const live = pos.filter(LIVE_PO);
    return {
      columns: [
        { key: 'code', label: 'PO', type: 'text' },
        { key: 'date', label: 'Date', type: 'date' },
        { key: 'vendor', label: 'Vendor', type: 'text' },
        { key: 'project', label: 'Project', type: 'text' },
        { key: 'status', label: 'Status', type: 'status' },
        { key: 'deliveryDate', label: 'Deliver by', type: 'date' },
        { key: 'delivered', label: 'Accepted (by value)', type: 'percent' },
        { key: 'late', label: 'Late delivery', type: 'status' },
        { key: 'total', label: 'PO value', type: 'money', total: true },
      ],
      rows,
      kpis: [
        { label: 'Purchase orders', value: pos.length, type: 'number' },
        { label: 'Committed value', value: money(live.map((po) => po.total)), type: 'money' },
        { label: 'Late deliveries', value: rows.filter((row) => row.late === 'Late').length, type: 'number' },
      ],
      chart: { title: 'Committed value by vendor', type: 'money', items: groupBy(live, (po) => vendors.get(po.vendorId) ?? 'Unknown', (po) => Number(po.total)).sort((a, b) => b.value - a.value).slice(0, 10) },
      note: 'Committed value counts approved and released POs, with tax.',
    };
  },
};

const grnRegister: ReportDefinition = {
  key: 'goods-receipts',
  group: 'Stores',
  title: 'Goods receipt register',
  description: 'Received, accepted and rejected quantity on every GRN line.',
  dateLabel: 'Receipt date',
  byProject: true,
  allowed: (actor) => actor.stores,
  async run(context) {
    const { store, tenantId, filters } = context;
    const grns = (await allGrns(context)).filter((grn) => inRange(grn.receiptDate, filters));
    const [vendors, projects, lines, pos] = await Promise.all([
      vendorNames(context),
      projectBriefs(store, tenantId, grns.map((grn) => grn.projectId)),
      store.grns.listLines(tenantId, grns.map((grn) => grn.id)),
      store.purchaseOrders.findManyByIds(tenantId, [...new Set(grns.map((grn) => grn.poId))]),
    ]);
    const poOf = new Map(pos.map((po) => [po.id, po.code]));
    const rows = grns.flatMap((grn) =>
      lines
        .filter((line) => line.grnId === grn.id)
        .map((line): ReportRow => ({
          code: grn.code, date: grn.receiptDate, po: poOf.get(grn.poId) ?? '', vendor: vendors.get(grn.vendorId) ?? '', project: projectName(projects, grn.projectId), item: line.description, uom: line.uom,
          challan: line.challanQty, received: line.receivedQty, accepted: line.acceptedQty, rejected: line.rejectedQty, reason: line.rejectionReason, status: words(grn.status), _link: `grn:${grn.id}`,
        })),
    );
    const rejected = rows.filter((row) => Number(row.rejected) > 0);
    return {
      columns: [
        { key: 'code', label: 'GRN', type: 'text' },
        { key: 'date', label: 'Date', type: 'date' },
        { key: 'po', label: 'PO', type: 'text' },
        { key: 'vendor', label: 'Vendor', type: 'text' },
        { key: 'project', label: 'Project', type: 'text' },
        { key: 'item', label: 'Item', type: 'text' },
        { key: 'uom', label: 'UOM', type: 'text' },
        { key: 'challan', label: 'Challan', type: 'number' },
        { key: 'received', label: 'Received', type: 'number' },
        { key: 'accepted', label: 'Accepted', type: 'number' },
        { key: 'rejected', label: 'Rejected', type: 'number' },
        { key: 'reason', label: 'Rejection reason', type: 'text' },
        { key: 'status', label: 'Status', type: 'status' },
      ],
      rows,
      kpis: [
        { label: 'GRNs', value: grns.length, type: 'number' },
        { label: 'Waiting for approval', value: grns.filter((grn) => grn.status === 'PENDING_APPROVAL').length, type: 'number' },
        { label: 'Lines with rejections', value: rejected.length, type: 'number' },
      ],
      chart: { title: 'GRNs by vendor', type: 'number', items: groupBy(grns, (grn) => vendors.get(grn.vendorId) ?? 'Unknown', () => 1).sort((a, b) => b.value - a.value).slice(0, 10) },
    };
  },
};

// ---------- accounts ----------

const invoiceRegister: ReportDefinition = {
  key: 'invoices',
  group: 'Accounts',
  title: 'Supplier invoice register',
  description: 'Invoices with three-way match result, verification, paid and outstanding amounts.',
  dateLabel: 'Invoice date',
  byProject: true,
  allowed: (actor) => actor.accounts || actor.readAll,
  async run(context) {
    const { store, tenantId, filters } = context;
    const invoices = (await allInvoices(context)).filter((invoice) => inRange(invoice.invoiceDate, filters));
    const [vendors, projects, payments] = await Promise.all([
      vendorNames(context),
      projectBriefs(store, tenantId, invoices.map((invoice) => invoice.projectId)),
      store.payments.listForInvoices(tenantId, invoices.map((invoice) => invoice.id)),
    ]);
    const live = invoices.filter((invoice) => LIVE_INVOICE.has(invoice.status));
    const rows = invoices.map((invoice): ReportRow => {
      const position = paymentPosition(invoice, payments.filter((payment) => payment.invoiceId === invoice.id));
      const counts = LIVE_INVOICE.has(invoice.status);
      return {
        code: invoice.code, invoiceNo: invoice.invoiceNo, date: invoice.invoiceDate, vendor: vendors.get(invoice.vendorId) ?? '', project: projectName(projects, invoice.projectId), due: invoice.dueDate,
        match: invoice.matchStatus === 'MISMATCH' && invoice.exceptionAt ? 'Mismatch, cleared' : words(invoice.matchStatus), status: words(invoice.status),
        taxable: invoice.subtotal, tax: invoice.taxAmount, total: invoice.total, paid: position.paid, outstanding: counts ? position.outstanding : '0.00', _link: `invoice:${invoice.id}`,
      };
    });
    return {
      columns: [
        { key: 'code', label: 'Invoice', type: 'text' },
        { key: 'invoiceNo', label: 'Supplier no.', type: 'text' },
        { key: 'date', label: 'Date', type: 'date' },
        { key: 'vendor', label: 'Vendor', type: 'text' },
        { key: 'project', label: 'Project', type: 'text' },
        { key: 'due', label: 'Due', type: 'date' },
        { key: 'match', label: '3-way match', type: 'status' },
        { key: 'status', label: 'Status', type: 'status' },
        { key: 'taxable', label: 'Before tax', type: 'money', total: true },
        { key: 'tax', label: 'Tax', type: 'money', total: true },
        { key: 'total', label: 'Total', type: 'money', total: true },
        { key: 'paid', label: 'Paid', type: 'money', total: true },
        { key: 'outstanding', label: 'Outstanding', type: 'money', total: true },
      ],
      rows,
      kpis: [
        { label: 'Invoices', value: invoices.length, type: 'number' },
        { label: 'On hold', value: invoices.filter((invoice) => invoice.status === 'ON_HOLD').length, type: 'number' },
        { label: 'Invoiced', value: money(live.map((invoice) => invoice.total)), type: 'money' },
        { label: 'Outstanding', value: money(rows.map((row) => row.outstanding as string)), type: 'money' },
      ],
      chart: { title: 'Invoice value by status', type: 'money', items: groupBy(invoices, (invoice) => words(invoice.status), (invoice) => Number(invoice.total)) },
      note: 'Invoiced and outstanding leave out drafts and rejected or cancelled invoices.',
    };
  },
};

const paymentRegister: ReportDefinition = {
  key: 'payments',
  group: 'Accounts',
  title: 'Payment register',
  description: 'Payment releases with approval, date paid and bank reference.',
  dateLabel: 'Paid date, or planned date if not paid',
  byProject: true,
  allowed: (actor) => actor.accounts || actor.readAll,
  async run(context) {
    const { store, tenantId, filters } = context;
    const all = await loadAll((page, pageSize) => store.payments.list(tenantId, { q: null, status: null, projectId: filters.projectId, vendorId: null, invoiceId: null, page, pageSize }));
    const payments = all.filter((payment) => inRange(payment.paidDate ?? payment.plannedDate, filters));
    const [vendors, projects, invoices] = await Promise.all([
      vendorNames(context),
      projectBriefs(store, tenantId, payments.map((payment) => payment.projectId)),
      store.invoices.findManyByIds(tenantId, [...new Set(payments.map((payment) => payment.invoiceId))]),
    ]);
    const invoiceOf = new Map(invoices.map((invoice) => [invoice.id, invoice.invoiceNo]));
    const total = (status: string) => money(payments.filter((payment) => payment.status === status).map((payment) => payment.amount));
    return {
      columns: [
        { key: 'code', label: 'Payment', type: 'text' },
        { key: 'invoice', label: 'Supplier invoice', type: 'text' },
        { key: 'vendor', label: 'Vendor', type: 'text' },
        { key: 'project', label: 'Project', type: 'text' },
        { key: 'planned', label: 'Planned', type: 'date' },
        { key: 'paid', label: 'Paid on', type: 'date' },
        { key: 'mode', label: 'Mode', type: 'text' },
        { key: 'reference', label: 'Reference', type: 'text' },
        { key: 'status', label: 'Status', type: 'status' },
        { key: 'amount', label: 'Amount', type: 'money', total: true },
      ],
      rows: payments.map((payment) => ({
        code: payment.code, invoice: invoiceOf.get(payment.invoiceId) ?? '', vendor: vendors.get(payment.vendorId) ?? '', project: projectName(projects, payment.projectId), planned: payment.plannedDate,
        paid: payment.paidDate, mode: payment.mode, reference: payment.reference, status: words(payment.status), amount: payment.amount, _link: `invoice:${payment.invoiceId}`,
      })),
      kpis: [
        { label: 'Paid', value: total('PAID'), type: 'money' },
        { label: 'Approved, to release', value: total('APPROVED'), type: 'money' },
        { label: 'Waiting for approval', value: total('REQUESTED'), type: 'money' },
      ],
      chart: { title: 'Paid by vendor', type: 'money', items: groupBy(payments.filter((payment) => payment.status === 'PAID'), (payment) => vendors.get(payment.vendorId) ?? 'Unknown', (payment) => Number(payment.amount)).sort((a, b) => b.value - a.value).slice(0, 10) },
    };
  },
};

const AGE_BUCKETS = ['Not due', '1 to 30 days', '31 to 60 days', 'Over 60 days'] as const;

const vendorOutstanding: ReportDefinition = {
  key: 'vendor-outstanding',
  group: 'Accounts',
  title: 'Vendor outstanding and ageing',
  description: 'What is still owed on verified invoices, by how long it is overdue.',
  dateLabel: null,
  byProject: true,
  allowed: (actor) => actor.accounts || actor.readAll,
  async run(context) {
    const { store, tenantId, today } = context;
    const invoices = (await allInvoices(context)).filter((invoice) => invoice.status === 'VERIFIED');
    const [vendors, payments] = await Promise.all([vendorNames(context), store.payments.listForInvoices(tenantId, invoices.map((invoice) => invoice.id))]);
    const byVendor = new Map<string, { vendorId: string; count: number; buckets: Record<(typeof AGE_BUCKETS)[number], string> }>();
    for (const invoice of invoices) {
      const { outstanding } = paymentPosition(invoice, payments.filter((payment) => payment.invoiceId === invoice.id));
      if (Number(outstanding) <= 0) {
        continue;
      }
      const overdue = daysBetween(invoice.dueDate, today);
      const bucket = overdue <= 0 ? AGE_BUCKETS[0] : overdue <= 30 ? AGE_BUCKETS[1] : overdue <= 60 ? AGE_BUCKETS[2] : AGE_BUCKETS[3];
      const row = byVendor.get(invoice.vendorId) ?? { vendorId: invoice.vendorId, count: 0, buckets: { 'Not due': '0.00', '1 to 30 days': '0.00', '31 to 60 days': '0.00', 'Over 60 days': '0.00' } };
      row.count += 1;
      row.buckets[bucket] = sumMoney([row.buckets[bucket], outstanding]);
      byVendor.set(invoice.vendorId, row);
    }
    const list = [...byVendor.values()];
    const sum = (bucket: (typeof AGE_BUCKETS)[number]) => money(list.map((row) => row.buckets[bucket]));
    const total = money(AGE_BUCKETS.map(sum));
    return {
      columns: [
        { key: 'vendor', label: 'Vendor', type: 'text' },
        { key: 'count', label: 'Open invoices', type: 'number' },
        ...AGE_BUCKETS.map((bucket) => ({ key: bucket, label: bucket, type: 'money' as const, total: true })),
        { key: 'total', label: 'Outstanding', type: 'money', total: true },
      ],
      rows: list
        .map((row): ReportRow => ({ vendor: vendors.get(row.vendorId) ?? '', count: row.count, ...row.buckets, total: money(Object.values(row.buckets)), _link: `vendor:${row.vendorId}` }))
        .sort((a, b) => Number(b.total) - Number(a.total)),
      kpis: [
        { label: 'Outstanding', value: total, type: 'money' },
        { label: 'Overdue', value: subtractMoney(total, sum('Not due')), type: 'money' },
        { label: 'Vendors', value: list.length, type: 'number' },
      ],
      chart: { title: 'Outstanding by age', type: 'money', items: AGE_BUCKETS.map((bucket) => ({ label: bucket, value: Number(sum(bucket)) })) },
      note: 'Days are counted from the due date. Invoices not yet verified are left out.',
    };
  },
};

// ---------- HR ----------

const attendanceSummary: ReportDefinition = {
  key: 'attendance',
  group: 'HR',
  title: 'Attendance summary',
  description: 'Present, late, absent and leave days per employee.',
  dateLabel: 'Attendance dates (this month if left empty)',
  byProject: false,
  allowed: (actor) => actor.hr,
  async run({ store, tenantId, filters, today }) {
    const to = filters.to && filters.to < today ? filters.to : today;
    const from = filters.from ?? `${to.slice(0, 7)}-01`;
    if (from > to) {
      throw new AppError(422, 'INVALID_RANGE', 'Attendance is available up to today.');
    }
    if (daysBetween(from, to) > 92) {
      throw new AppError(422, 'RANGE_TOO_LONG', 'Choose at most three months of attendance.');
    }
    const [all, calendar, inputs, masters] = await Promise.all([
      store.hr.employees.list(tenantId),
      loadCalendar(store, tenantId, from, to),
      loadAttendanceInputs(store, tenantId, null, from, to),
      store.hr.masters.list(tenantId),
    ]);
    const dates = datesBetween(from, to);
    const departments = new Map(masters.map((master) => [master.id, master.name]));
    const employees = all.filter((employee) => dates.some((date) => isEmployedOn(employee, date))).sort((a, b) => a.code.localeCompare(b.code));
    const rows = employees.map((employee): ReportRow => {
      const days = dates.map((date) =>
        dayAttendance({
          employee, date, today, calendar, punches: inputs.punchesOf(employee.id, date), regularisation: inputs.regularisationOf(employee.id, date), leave: inputs.leaveOf(employee.id, date),
        }),
      );
      const count = (...statuses: string[]) => days.filter((day) => statuses.includes(day.status)).length;
      return {
        code: employee.code, name: fullName(employee), department: employee.departmentId ? (departments.get(employee.departmentId) ?? null) : null,
        present: count('PRESENT', 'IN_PROGRESS', 'MISSED_OUT'), late: days.filter((day) => day.late).length, absent: count('ABSENT'), leave: count('ON_LEAVE'), missedOut: count('MISSED_OUT'),
        review: count('PENDING_REVIEW'), hours: Math.round(days.reduce((sum, day) => sum + (day.hours ?? 0), 0) * 10) / 10, _link: `employee:${employee.id}`,
      };
    });
    const sum = (key: string) => rows.reduce((total, row) => total + Number(row[key]), 0);
    return {
      columns: [
        { key: 'code', label: 'Employee', type: 'text' },
        { key: 'name', label: 'Name', type: 'text' },
        { key: 'department', label: 'Department', type: 'text' },
        { key: 'present', label: 'Present', type: 'number', total: true },
        { key: 'late', label: 'Late', type: 'number', total: true },
        { key: 'absent', label: 'Absent', type: 'number', total: true },
        { key: 'leave', label: 'On leave', type: 'number', total: true },
        { key: 'missedOut', label: 'Missed punch-out', type: 'number', total: true },
        { key: 'review', label: 'Pending review', type: 'number', total: true },
        { key: 'hours', label: 'Hours', type: 'number', total: true },
      ],
      rows,
      kpis: [
        { label: 'Employees', value: rows.length, type: 'number' },
        { label: 'Absent days', value: sum('absent'), type: 'number' },
        { label: 'Late arrivals', value: sum('late'), type: 'number' },
      ],
      chart: {
        title: 'Days', type: 'number',
        items: ([['Present', 'present'], ['Absent', 'absent'], ['On leave', 'leave'], ['Pending review', 'review']] as const).map(([label, key]) => ({ label, value: sum(key) })),
      },
      note: `From ${from} to ${to}.`,
    };
  },
};

const leaveRegister: ReportDefinition = {
  key: 'leave',
  group: 'HR',
  title: 'Leave register',
  description: 'Leave requests with type, days and decision.',
  dateLabel: 'Leave dates',
  byProject: false,
  allowed: (actor) => actor.hr,
  async run({ store, tenantId, filters }) {
    const [requests, employees, types] = await Promise.all([store.hr.leaveRequests.list(tenantId), store.hr.employees.list(tenantId), store.hr.leaveTypes.list(tenantId)]);
    const people = new Map(employees.map((employee) => [employee.id, employee]));
    const typeOf = new Map(types.map((type) => [type.id, type.name]));
    // A request counts when any of its days falls in the range.
    const selected = requests.filter((item) => (filters.from === null || item.toDate >= filters.from) && (filters.to === null || item.fromDate <= filters.to)).reverse();
    const approved = selected.filter((item) => item.status === 'APPROVED');
    return {
      columns: [
        { key: 'code', label: 'Request', type: 'text' },
        { key: 'employee', label: 'Employee', type: 'text' },
        { key: 'type', label: 'Leave type', type: 'text' },
        { key: 'from', label: 'From', type: 'date' },
        { key: 'to', label: 'To', type: 'date' },
        { key: 'days', label: 'Days', type: 'number', total: true },
        { key: 'reason', label: 'Reason', type: 'text' },
        { key: 'status', label: 'Status', type: 'status' },
      ],
      rows: selected.map((item) => {
        const employee = people.get(item.employeeId);
        return {
          code: item.code, employee: employee ? `${employee.code} · ${fullName(employee)}` : '', type: typeOf.get(item.leaveTypeId) ?? '', from: item.fromDate, to: item.toDate, days: item.days,
          reason: item.reason, status: words(item.status), _link: `employee:${item.employeeId}`,
        };
      }),
      kpis: [
        { label: 'Requests', value: selected.length, type: 'number' },
        { label: 'Pending', value: selected.filter((item) => item.status === 'PENDING').length, type: 'number' },
        { label: 'Approved days', value: approved.reduce((sum, item) => sum + item.days, 0), type: 'number' },
      ],
      chart: { title: 'Approved days by type', type: 'number', items: groupBy(approved, (item) => typeOf.get(item.leaveTypeId) ?? 'Other', (item) => item.days) },
    };
  },
};

export const REPORTS: ReportDefinition[] = [
  pendingApprovals,
  leadPipeline,
  followUps,
  tenderRegister,
  projectStatus,
  boqVariance,
  indentRegister,
  poRegister,
  grnRegister,
  invoiceRegister,
  paymentRegister,
  vendorOutstanding,
  attendanceSummary,
  leaveRegister,
];
