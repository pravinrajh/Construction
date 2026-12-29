/**
 * More demo data, from first lead to final payment, through the public API. Run by `npm run demo:data` after the Apex project.
 *
 *   Kovai Medical  – finished: everything ordered, received, invoiced and paid; project completed.
 *   Lotus Grand    – in progress: part deliveries, an overdue bill, BOQ variance, a PO and a GRN waiting for approval.
 *   Infinity DC    – just started: BOQ approved, an RFQ open with one quote, indents in approval and in purchase review.
 *   Silver Oak     – won, waiting for project approval.
 *
 * Each project, lead and employee is skipped if it already exists, so it is safe to re-run.
 */
import { addDays, localToday } from '../shared/utils/people.js';
import { demoCaller, type DemoLog, type DemoUser, type DemoUsers } from './demo-data.js';

type Json = Record<string, any>;

const MATERIALS = {
  ceiling: ['Mineral fibre acoustic ceiling tile', 'SQM', 'Interiors'],
  vinyl: ['Homogeneous vinyl flooring 2 mm', 'SQM', 'Interiors'],
  partition: ['Double-skin gypsum partition 100 mm', 'SQM', 'Interiors'],
  paint: ['Low-VOC acrylic emulsion', 'LTR', 'Interiors'],
  cable: ['XLPE armoured cable 4C x 16 sqmm', 'MTR', 'Electrical'],
  panel: ['LT distribution board 12-way', 'NOS', 'Electrical'],
  downlight: ['LED downlight 18W', 'NOS', 'Electrical'],
  duct: ['GI ducting 24 gauge', 'SQM', 'HVAC'],
  fcu: ['Fan coil unit 2 TR', 'NOS', 'HVAC'],
} as const;
type MaterialKey = keyof typeof MATERIALS;

const VENDORS = {
  kaveri: ['Kaveri Interior Products', '33AAKFK2210P1Z6', 'AAKFK2210P', 'Selvam', '9842210011', 'Coimbatore', ['Interiors']],
  bright: ['Brightway Electricals Pvt Ltd', '33AABCB9087L1Z4', 'AABCB9087L', 'Nirmala', '9841190087', 'Chennai', ['Electrical', 'Interiors']],
  arctic: ['Arctic Air Engineers', '33AAPFA6654D1Z9', 'AAPFA6654D', 'Joseph', '9789066540', 'Chennai', ['HVAC', 'Electrical', 'Interiors']],
} as const;
type VendorKey = keyof typeof VENDORS;

type Delivery = { vendor: VendorKey; daysAgo: number; share: number; reject?: number; approve?: boolean; invoice?: { creditDays: number; paid: number; rateUp?: number } };
type IndentPlan = {
  purpose: string;
  lines: [MaterialKey, string][];
  /** How far the indent goes: waiting for approval, waiting for the purchase team, RFQ open, or ordered. */
  stop: 'APPROVAL' | 'REVIEW' | 'RFQ' | 'ORDERED';
  /** Vendor and rate per material; the first vendor listed wins. */
  quotes?: Partial<Record<MaterialKey, [VendorKey, string][]>>;
  poPending?: VendorKey;
  deliveries?: Delivery[];
};
export type ProjectPlan = {
  title: string;
  client: [company: string, contact: string, email: string, mobile: string, city: string];
  source: string;
  type: string;
  value: string;
  leadDaysAgo: number;
  /** Discount on each quotation version against the BOQ rate, first to final. */
  versions: number[];
  site: string;
  start: number;
  days: number;
  approve: boolean;
  complete?: boolean;
  milestones: [name: string, from: number, to: number, weight: number, progress: number][];
  risks: [title: string, severity: string, likelihood: string, mitigation: string, status: string][];
  boq: [MaterialKey, string, string][];
  indents: IndentPlan[];
};

const PLANS: ProjectPlan[] = [
  {
    title: 'Kovai Medical Centre – diagnostics wing',
    client: ['Kovai Medical Centre', 'Dr. Aravind Kumar', 'projects@kovaimedical.example.com', '9842011220', 'Coimbatore'],
    source: 'EXISTING_CLIENT', type: 'HEALTHCARE', value: '4200000', leadDaysAgo: 120, versions: [1.12, 1.05, 1],
    site: 'Kovai Medical Centre, Avinashi Road, Coimbatore 641014', start: -85, days: 80, approve: true, complete: true,
    milestones: [['Mobilisation', 0, 5, 10, 100], ['Partitions and ceiling', 5, 35, 35, 100], ['Electrical works', 15, 50, 30, 100], ['Flooring and painting', 45, 70, 15, 100], ['Handover', 70, 80, 10, 100]],
    risks: [['Work beside live patient area', 'HIGH', 'HIGH', 'Night shifts and dust barriers.', 'CLOSED']],
    boq: [['ceiling', '600', '1250'], ['vinyl', '700', '1480'], ['partition', '450', '1900'], ['downlight', '180', '1350'], ['panel', '6', '38500']],
    indents: [
      {
        purpose: 'Partitions, ceiling and flooring', stop: 'ORDERED', lines: [['ceiling', '600'], ['vinyl', '700'], ['partition', '450']],
        quotes: { ceiling: [['kaveri', '1180'], ['arctic', '1260']], vinyl: [['kaveri', '1420'], ['arctic', '1500']], partition: [['kaveri', '1840'], ['arctic', '1910']] },
        deliveries: [
          { vendor: 'kaveri', daysAgo: 62, share: 0.6, invoice: { creditDays: 30, paid: 1 } },
          { vendor: 'kaveri', daysAgo: 40, share: 0.4, invoice: { creditDays: 30, paid: 1 } },
        ],
      },
      {
        purpose: 'Lighting and distribution boards', stop: 'ORDERED', lines: [['downlight', '180'], ['panel', '6']],
        quotes: { downlight: [['bright', '1290'], ['arctic', '1380']], panel: [['bright', '37200'], ['arctic', '39900']] },
        deliveries: [{ vendor: 'bright', daysAgo: 48, share: 1, invoice: { creditDays: 30, paid: 1 } }],
      },
    ],
  },
  {
    title: 'Lotus Grand Hotel – banquet and guest rooms',
    client: ['Lotus Grand Hotels Ltd', 'Priyanka Nair', 'purchase@lotusgrand.example.com', '9884077001', 'Chennai'],
    source: 'REFERRAL', type: 'HOSPITALITY', value: '13500000', leadDaysAgo: 105, versions: [1.09, 1],
    site: 'Lotus Grand, Mount Road, Chennai 600002', start: -70, days: 180, approve: true,
    milestones: [['Demolition and survey', 0, 15, 10, 100], ['HVAC ducting', 10, 60, 25, 80], ['Partitions and ceiling', 30, 90, 30, 45], ['Electrical and lighting', 40, 110, 20, 25], ['Handover', 160, 180, 15, 0]],
    risks: [['Wedding season restricts lift use', 'MEDIUM', 'HIGH', 'Material shifting before 7 AM.', 'OPEN'], ['Ceiling void clashes with ducts', 'HIGH', 'MEDIUM', 'Weekly coordination drawing review.', 'MITIGATED']],
    boq: [['duct', '1800', '1650'], ['fcu', '42', '46000'], ['partition', '1600', '1950'], ['ceiling', '1900', '1280'], ['downlight', '640', '1400'], ['paint', '2200', '310']],
    indents: [
      {
        purpose: 'HVAC ducting and fan coil units', stop: 'ORDERED', lines: [['duct', '1200'], ['fcu', '24']],
        quotes: { duct: [['arctic', '1580'], ['bright', '1690']], fcu: [['arctic', '44800'], ['bright', '46500']] },
        deliveries: [
          { vendor: 'arctic', daysAgo: 45, share: 0.5, invoice: { creditDays: 15, paid: 0.5 } },
          { vendor: 'arctic', daysAgo: 12, share: 0.3, invoice: { creditDays: 45, paid: 0 } },
        ],
      },
      {
        purpose: 'Partition boards for banquet hall', stop: 'ORDERED', lines: [['partition', '900']],
        quotes: { partition: [['kaveri', '1890'], ['arctic', '1960']] },
        deliveries: [
          { vendor: 'kaveri', daysAgo: 20, share: 0.4, reject: 12, invoice: { creditDays: 30, paid: 0, rateUp: 40 } },
          { vendor: 'kaveri', daysAgo: 1, share: 0.3, reject: 5, approve: false },
        ],
      },
      { purpose: 'Banquet lighting', stop: 'ORDERED', lines: [['downlight', '320']], quotes: { downlight: [['bright', '1340'], ['arctic', '1420']] }, poPending: 'bright' },
      // 2,150 against a BOQ of 1,900 sq m: 13% over, so it also needs the Director and MD.
      { purpose: 'Acoustic ceiling, all floors, after the revised layout', stop: 'APPROVAL', lines: [['ceiling', '2150']] },
    ],
  },
  {
    title: 'Infinity Data Centre – electrical and HVAC',
    client: ['Infinity Cloud Infra Pvt Ltd', 'Rohit Sharma', 'facilities@infinitycloud.example.com', '9790012345', 'Chennai'],
    source: 'TENDER', type: 'INDUSTRIAL', value: '9800000', leadDaysAgo: 75, versions: [1.06, 1],
    site: 'SIPCOT IT Park, Siruseri, Chennai 603103', start: -14, days: 150, approve: true,
    milestones: [['Mobilisation and shop drawings', 0, 12, 15, 90], ['Cable laying', 10, 70, 35, 5], ['Precision cooling ducts', 20, 90, 30, 0], ['Testing and commissioning', 120, 150, 20, 0]],
    risks: [['Transformer shutdown window', 'CRITICAL', 'MEDIUM', 'Agree two shutdown dates with the client.', 'OPEN']],
    boq: [['cable', '5200', '780'], ['panel', '28', '41000'], ['duct', '1400', '1700'], ['downlight', '260', '1380']],
    indents: [
      { purpose: 'Armoured cable, first lot', stop: 'RFQ', lines: [['cable', '2600']], quotes: { cable: [['bright', '742']] } },
      { purpose: 'Distribution boards for hall A', stop: 'REVIEW', lines: [['panel', '14']] },
      { purpose: 'Supply ducts for hall A', stop: 'APPROVAL', lines: [['duct', '500']] },
    ],
  },
  {
    title: 'Silver Oak International School – library and labs',
    client: ['Silver Oak Education Trust', 'Fathima Begum', 'admin@silveroak.example.com', '9962200440', 'Madurai'],
    source: 'WEBSITE', type: 'INSTITUTIONAL', value: '3600000', leadDaysAgo: 60, versions: [1.04, 1],
    site: 'Silver Oak School, Alagar Kovil Road, Madurai 625002', start: 10, days: 90, approve: false,
    milestones: [], risks: [], boq: [['vinyl', '900', '1450'], ['partition', '380', '1880'], ['ceiling', '900', '1240'], ['downlight', '210', '1360']], indents: [],
  },
];

/** [title, company, contact, city, source, type, value, days ago, final status, next follow-up in days] */
export type LeadPlan = [string, string, string, string, string, string, string, number, 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'LOST', number | null];
export type StaffPlan = [first: string, last: string, department: string, designation: string, mobile: string];
/** What to load. `leaver` is a trainee who has already left, to show the full employee lifecycle. */
export type DemoSet = { plans: ProjectPlan[]; leads: LeadPlan[]; staff: StaffPlan[]; leaver: [first: string, last: string]; emailDomain: string };

const LEADS: LeadPlan[] = [
  ['Blue Ocean Bank – 6 branch interiors', 'Blue Ocean Bank', 'Harish Rao', 'Chennai', 'REFERRAL', 'COMMERCIAL', '8800000', 18, 'QUALIFIED', 2],
  ['TechNova – hybrid workspace', 'TechNova Solutions', 'Divya Raman', 'Bengaluru', 'WEBSITE', 'COMMERCIAL', '12600000', 11, 'CONTACTED', -3],
  ['Sri Sai Clinics – new outlet', 'Sri Sai Clinics', 'Vasanth Kumar', 'Salem', 'COLD_CALL', 'HEALTHCARE', '1900000', 8, 'CONTACTED', 0],
  ['Marina Residency – club and gym', 'Marina Residency Assn', 'Deepa Mohan', 'Chennai', 'EXHIBITION', 'RESIDENTIAL', '2750000', 4, 'NEW', 5],
  ['Orion Auto – paint shop HVAC', 'Orion Auto Components', 'Gopal Krishnan', 'Hosur', 'TENDER', 'INDUSTRIAL', '6400000', 50, 'LOST', null],
];

const STAFF: StaffPlan[] = [
  ['Kavitha', 'Subramanian', 'Accounts', 'Accounts Executive', '9840100201'],
  ['Mohammed', 'Irfan', 'Stores', 'Store Keeper', '9840100202'],
  ['Lakshmi', 'Prasad', 'Procurement', 'Purchase Executive', '9840100203'],
  ['Arjun', 'Selvaraj', 'Projects', 'Site Engineer', '9840100204'],
];

const SIPL_SET: DemoSet = { plans: PLANS, leads: LEADS, staff: STAFF, leaver: ['Vignesh', 'Babu'], emailDomain: 'sipl.test' };
export const SIPL_STAFF_LOGINS = SIPL_SET.staff.map(([first]) => `${first.toLowerCase()}@${SIPL_SET.emailDomain}`);

export async function populateDemoProjects(users: DemoUsers, options: { base: string; staffPassword: string; set?: DemoSet }, log: DemoLog = console.log): Promise<Json> {
  const set = options.set ?? SIPL_SET;
  const { admin, manager, engineer } = users;
  const today = localToday();
  const warnings: string[] = [];
  const created: string[] = [];
  /** Staff logins opened on a first load, so later steps need not sign in again. */
  const people: DemoUser[] = [];
  const soft = async <T>(label: string, run: () => Promise<T>): Promise<T | null> => {
    try {
      return await run();
    } catch (error) {
      const text = `${label}: ${error instanceof Error ? error.message : String(error)}`;
      warnings.push(text);
      log(`  ! ${text}`);
      return null;
    }
  };
  /** Each approval step may belong to a different person, so the approvers are tried in turn. */
  const decideBy = async (path: string, body: Json, approvers: DemoUser[]) => {
    let last: unknown = null;
    for (const user of approvers) {
      try {
        return await user.call(path, 'POST', body);
      } catch (error) {
        last = error;
      }
    }
    throw last;
  };
  const approveAll = async (read: () => Promise<string>, path: string, remarks: string, approvers: DemoUser[]) => {
    for (let step = 0; step < 6 && (await read()).startsWith('PENDING'); step += 1) await decideBy(path, { decision: 'APPROVE', remarks }, approvers);
  };
  const leadExists = async (title: string) => {
    const found = await admin.call(`/leads?q=${encodeURIComponent(title)}&includeArchived=true&page=1&pageSize=20`);
    return ((found.leads ?? found.items ?? []) as Json[]).some((lead) => (lead.title ?? lead.projectName) === title || lead.projectName === title);
  };
  const setStatus = (id: string, status: string, remarks: string) => admin.call(`/leads/${id}/status`, 'PATCH', { status, remarks });

  // ---------- masters ----------
  log('Materials and vendors');
  const categories = ((await admin.call('/materials/categories')).categories ?? []) as Json[];
  const categoryIds = new Map<string, string>();
  for (const name of ['Interiors', 'Electrical', 'HVAC']) {
    const known = categories.find((item) => String(item.name).toLowerCase() === name.toLowerCase());
    categoryIds.set(name, (known ?? (await admin.call('/materials/categories', 'POST', { name })).category).id as string);
  }
  const materialIds = new Map<MaterialKey, string>();
  for (const [key, [description, uom, category]] of Object.entries(MATERIALS) as [MaterialKey, (typeof MATERIALS)[MaterialKey]][]) {
    const found = ((await admin.call(`/materials?q=${encodeURIComponent(description)}&page=1&pageSize=20`)).materials ?? []) as Json[];
    const match = found.find((item) => item.description === description);
    materialIds.set(key, (match ?? (await admin.call('/materials', 'POST', { description, uom, categoryId: categoryIds.get(category) })).material).id as string);
  }
  const vendorIds = new Map<VendorKey, string>();
  for (const [key, [legalName, gstin, pan, contactPerson, phone, city, supplies]] of Object.entries(VENDORS) as [VendorKey, (typeof VENDORS)[VendorKey]][]) {
    const known = (((await admin.call(`/vendors?q=${encodeURIComponent(legalName)}&page=1&pageSize=10`)).vendors ?? []) as Json[]).find((row) => row.legalName === legalName);
    const vendor =
      known ??
      (
        await admin.call('/vendors', 'POST', {
          legalName, gstin, pan, contactPerson, phone, city, state: 'Tamil Nadu', postalCode: '600032', paymentTerms: '30 days', creditDays: 30, categoryIds: supplies.map((name) => categoryIds.get(name)),
          bankName: 'HDFC Bank', bankAccountName: legalName, bankAccountNumber: `50200${phone.slice(-7)}`, bankIfsc: 'HDFC0001234',
        })
      ).vendor;
    if (vendor.status === 'DRAFT') await admin.call(`/vendors/${vendor.id}/submit`, 'POST');
    if (vendor.status !== 'APPROVED') await decideBy(`/vendors/${vendor.id}/decision`, { decision: 'APPROVE', remarks: 'KYC and bank details verified.' }, [manager, admin]);
    vendorIds.set(key, vendor.id as string);
  }

  // ---------- open leads ----------
  log('Open leads and follow-ups');
  for (const [title, companyName, contactPerson, city, source, projectType, expectedValue, daysAgo, status, followUp] of set.leads) {
    if (await leadExists(title)) continue;
    await soft(`Lead ${title}`, async () => {
      const lead = (
        await admin.call('/leads', 'POST', {
          title, source, leadDate: addDays(today, -daysAgo), ownerUserId: admin.id, companyName, contactPerson, mobile: `98400${String(daysAgo).padStart(2, '0')}321`, projectName: title, city, projectType, expectedValue,
          nextFollowUpDate: followUp === null ? null : addDays(today, followUp),
        })
      ).lead as Json;
      if (status !== 'NEW') {
        await admin.call(`/leads/${lead.id}/follow-ups`, 'POST', {
          followUpAt: `${addDays(today, -daysAgo + 1)}T11:00:00+05:30`, method: 'CALL', summary: 'Introduced the company and collected the scope.', nextAction: followUp === null ? null : 'Share company profile and rates',
          nextFollowUpDate: followUp === null ? null : addDays(today, followUp),
        });
        // A follow-up already moves a new lead to CONTACTED.
        if (status !== 'CONTACTED') await setStatus(lead.id, status, status === 'LOST' ? 'Client chose the existing contractor.' : 'Budget confirmed.');
      }
      created.push(lead.code as string);
    });
  }

  // ---------- projects ----------
  const runProject = async (plan: ProjectPlan) => {
    log(plan.title);
    const [companyName, contactPerson, email, mobile, city] = plan.client;
    const packages = [...new Set(plan.boq.map(([key]) => packageOf(key)))];
    const lead = (
      await admin.call('/leads', 'POST', {
        title: plan.title, source: plan.source, leadDate: addDays(today, -plan.leadDaysAgo), ownerUserId: admin.id, companyName, contactPerson, email, mobile, projectName: plan.title, city, state: 'Tamil Nadu',
        projectLocation: plan.site.slice(0, 200), projectType: plan.type, expectedValue: plan.value,
      })
    ).lead as Json;
    await admin.call(`/leads/${lead.id}/follow-ups`, 'POST', {
      followUpAt: `${addDays(today, -plan.leadDaysAgo + 3)}T10:30:00+05:30`, method: 'SITE_VISIT', summary: 'Site visit done. Scope and budget confirmed with the client.', nextAction: 'Send first quotation', nextFollowUpDate: null,
    });
    await setStatus(lead.id, 'QUALIFIED', 'Budget and scope confirmed.');
    const opportunity = (await admin.call('/opportunities', 'POST', { leadId: lead.id })).opportunity as Json;
    const received = -plan.leadDaysAgo + 7;
    const tender = (await admin.call('/tenders', 'POST', { opportunityId: opportunity.id, title: plan.title, receivedDate: addDays(today, received), packages })).tender as Json;
    for (const [index, factor] of plan.versions.entries()) {
      const last = index === plan.versions.length - 1;
      const quotation = (
        await admin.call(`/tenders/${tender.id}/quotations`, 'POST', {
          isFinal: last, quotationDate: addDays(today, Math.min(received + 4 + index * 5, 0)), changeSummary: index === 0 ? null : last ? 'Final rates after negotiation.' : 'Revised after clarification meeting.',
          lines: plan.boq.map(([key, quantity, rate]) => ({ package: packageOf(key), description: MATERIALS[key][0], uom: MATERIALS[key][1].toLowerCase(), quantity, rate: (Number(rate) * factor).toFixed(2), assumptions: null })),
        })
      ).quotation as Json;
      await admin.call(`/tenders/${tender.id}/quotations/${quotation.id}/submit`, 'POST');
    }
    await admin.call(`/tenders/${tender.id}/outcome`, 'PATCH', { outcome: 'WIN', closureNotes: 'Work order received.' });

    const start = addDays(today, plan.start);
    const project = (
      await admin.call('/projects', 'POST', {
        tenderId: tender.id, name: plan.title, siteAddress: plan.site, startDate: start, endDate: addDays(start, plan.days), projectHeadId: admin.id, projectManagerId: manager.id, siteEngineerIds: [engineer.id],
      })
    ).project as Json;
    created.push(project.code as string);
    await admin.call(`/projects/${project.id}/submit`, 'POST');
    const path = `/projects/${project.id}`;
    if (!plan.approve) {
      await soft('PM approval', () => manager.call(`${path}/decision`, 'POST', { decision: 'APPROVE', remarks: 'Team is available.' }));
      return;
    }
    await approveAll(async () => ((await admin.call(path)).project as Json).status as string, `${path}/decision`, 'Scope, team and dates confirmed.', [manager, admin]);

    for (const [name, from, to, weight, progress] of plan.milestones) {
      await soft(`Milestone ${name}`, async () => {
        const detail = await manager.call(`${path}/milestones`, 'POST', { name, plannedStart: addDays(start, from), plannedEnd: addDays(start, to), weight, notes: null });
        const milestone = (detail.milestones as Json[]).find((row) => row.name === name)!;
        if (progress > 0) await manager.call(`${path}/milestones/${milestone.id}/progress`, 'PATCH', { progress, actualEnd: progress === 100 ? addDays(start, to) : null });
      });
    }
    for (const [title, severity, likelihood, mitigation, status] of plan.risks) {
      await soft(`Risk ${title}`, () => manager.call(`${path}/risks`, 'POST', { title, description: null, severity, likelihood, mitigation, ownerUserId: manager.id, status }));
    }

    const version = (
      await manager.call(`${path}/boq/versions`, 'POST', { lines: plan.boq.map(([key, quantity, rate]) => ({ package: packageOf(key), materialId: materialIds.get(key), quantity, rate })) })
    ).version as Json;
    await manager.call(`${path}/boq/versions/${version.id}/submit`, 'POST');
    await admin.call(`${path}/boq/versions/${version.id}/decision`, 'POST', { decision: 'APPROVE' });

    const boqItems = (await engineer.call(`/indents/options?projectId=${project.id}`)).items as Json[];
    const boqItem = (key: MaterialKey) => boqItems.find((row) => row.material.id === materialIds.get(key))!.boqItemId as string;
    for (const [index, indent] of plan.indents.entries()) await soft(`${plan.title}: ${indent.purpose}`, () => runIndent(project.id as string, indent, index, boqItem));
    if (plan.complete) {
      await soft('Complete the project', () => admin.call(`${path}/status`, 'PATCH', { status: 'COMPLETED', remarks: 'Handed over to the client with no open snags.' }));
    }
  };

  const runIndent = async (projectId: string, plan: IndentPlan, index: number, boqItem: (key: MaterialKey) => string) => {
    const indent = (
      await engineer.call('/indents', 'POST', {
        projectId, requiredBy: addDays(today, 10 + index * 5), deliveryLocation: 'Site store', purpose: plan.purpose, lines: plan.lines.map(([key, quantity]) => ({ boqItemId: boqItem(key), quantity })),
      })
    ).indent as Json;
    await engineer.call(`/indents/${indent.id}/submit`, 'POST');
    if (plan.stop === 'APPROVAL') return;
    await approveAll(async () => ((await admin.call(`/indents/${indent.id}`)).indent as Json).status as string, `/indents/${indent.id}/decision`, 'Quantity checked against drawings.', [manager, admin]);
    if (plan.stop === 'REVIEW') return;
    await admin.call(`/procurement/review/${indent.id}`, 'POST', { decision: 'ACCEPT' });

    // RFQ, quotes and award.
    const open = ((await admin.call(`/procurement/open-lines?projectId=${projectId}`)).lines as Json[]).filter((row) => row.indent?.id === indent.id || row.indentId === indent.id);
    const quoted = plan.quotes ?? {};
    const bidders = [...new Set(Object.values(quoted).flatMap((list) => list.map(([vendor]) => vendor)))];
    const invited = plan.stop === 'RFQ' ? [...new Set<VendorKey>([...bidders, 'arctic'])] : bidders;
    const rfq = await admin.call('/procurement/rfqs', 'POST', {
      projectId, title: plan.purpose, dueDate: addDays(today, 5), notes: 'Rates to include delivery to site.', indentLineIds: open.map((row) => row.indentLineId), vendorIds: invited.map((vendor) => vendorIds.get(vendor)),
    });
    const rfqLine = (key: MaterialKey) => (rfq.lines as Json[]).find((row) => row.description === MATERIALS[key][0])!.id as string;
    const rfqVendor = (key: VendorKey) => (rfq.vendors as Json[]).find((row) => (row.vendor?.id ?? row.vendorId) === vendorIds.get(key))!.id as string;
    const rates = Object.entries(quoted) as [MaterialKey, [VendorKey, string][]][];
    for (const vendor of bidders) {
      await admin.call(`/procurement/rfqs/${rfq.rfq.id}/vendors/${rfqVendor(vendor)}/quote`, 'PUT', {
        quoteRef: `${vendor.slice(0, 3).toUpperCase()}/Q/${rfq.rfq.code.slice(-4)}`, quoteDate: today, freight: '0', otherCharges: '0', deliveryDays: 10, paymentTerms: '30 days', validityDays: 30,
        lines: rates.flatMap(([key, list]) => list.filter(([name]) => name === vendor).map(([, rate]) => ({ rfqLineId: rfqLine(key), rate, taxPercent: '18' }))),
      });
    }
    if (plan.stop === 'RFQ') return;
    const award = await admin.call(`/procurement/rfqs/${rfq.rfq.id}/award`, 'POST', { awards: rates.map(([key, list]) => ({ rfqLineId: rfqLine(key), rfqVendorId: rfqVendor(list[0]![0]) })) });

    for (const { id: poId } of award.purchaseOrders as Json[]) {
      const po = async () => (await admin.call(`/procurement/purchase-orders/${poId}`)).po as Json;
      await admin.call(`/procurement/purchase-orders/${poId}/submit`, 'POST');
      const vendorId = (await admin.call(`/procurement/purchase-orders/${poId}`)).vendor.id as string;
      const vendor = [...vendorIds].find(([, id]) => id === vendorId)![0];
      if (plan.poPending === vendor) continue;
      await approveAll(async () => (await po()).status as string, `/procurement/purchase-orders/${poId}/decision`, 'Lowest quote, rates within BOQ.', [manager, admin]);
      await admin.call(`/procurement/purchase-orders/${poId}/release`, 'POST');
      for (const [round, delivery] of (plan.deliveries ?? []).filter((item) => item.vendor === vendor).entries()) await receive(poId as string, delivery, round);
    }
  };

  /** One delivery: GRN, approval, supplier invoice, verification and payment. */
  const receive = async (poId: string, delivery: Delivery, round: number) => {
    const date = addDays(today, -delivery.daysAgo);
    const lines = (await engineer.call(`/stores/purchase-orders/${poId}`)).lines as Json[];
    const ref = `${delivery.vendor.slice(0, 3).toUpperCase()}/${poId.slice(0, 4).toUpperCase()}/${round + 1}`;
    const posted = await engineer.call('/stores/grns', 'POST', {
      poId, receiptDate: date, deliveryNote: `DC/${ref}`, deliveryNoteDate: date, vehicleNo: `TN 37 BZ ${4100 + round * 7 + delivery.daysAgo}`, inspectionStatus: delivery.reject ? 'PARTIAL' : 'PASSED', remarks: null, submit: true,
      lines: lines.map((line, index) => {
        const quantity = Math.round(Number(line.orderedQty ?? line.quantity) * delivery.share);
        const rejected = index === 0 ? (delivery.reject ?? 0) : 0;
        return {
          indentLineId: line.indentLineId, challanQty: String(quantity), receivedQty: String(quantity), acceptedQty: String(quantity - rejected), ...(rejected ? { rejectionReason: 'Damaged edges on arrival' } : {}),
        };
      }),
    });
    const grnId = posted.grn.id as string;
    if (delivery.approve === false) return;
    const grn = async () => admin.call(`/stores/grns/${grnId}`);
    await approveAll(async () => ((await grn()).grn as Json).status as string, `/stores/grns/${grnId}/decision`, 'Quantity and quality checked.', [manager, admin]);
    if (delivery.reject) await engineer.call(`/stores/grns/${grnId}/return`, 'POST', { returnStatus: 'RETURNED', remarks: 'Sent back with the same vehicle.' });
    if (!delivery.invoice) return;

    const { creditDays, paid, rateUp = 0 } = delivery.invoice;
    const invoiceDate = addDays(date, delivery.daysAgo > 2 ? 2 : 0);
    const { invoice } = await admin.call('/accounts/invoices', 'POST', {
      poId, invoiceNo: `INV/${ref}`, invoiceDate, dueDate: addDays(invoiceDate, creditDays), freight: '0', otherCharges: '0', submit: true,
      lines: ((await grn()).lines as Json[]).map((line) => {
        const rate = Number(lines.find((row) => row.indentLineId === line.indentLineId)!.rate) + rateUp;
        return { grnLineId: line.id, quantity: String(Number(line.acceptedQty)), rate: rate.toFixed(2), taxPercent: '18' };
      }),
    });
    if (rateUp) return; // stays on hold: the rate does not match the PO
    await admin.call(`/accounts/invoices/${invoice.id}/verify`, 'POST', { accountCode: '5100-MAT' });
    if (paid === 0) return;
    const amount = paid === 1 ? String(invoice.total) : (Number(invoice.total) * paid).toFixed(2);
    const paidDate = addDays(invoiceDate, Math.min(creditDays, delivery.daysAgo - 3));
    const requested = await admin.call('/accounts/payments', 'POST', { invoiceId: invoice.id, amount, mode: 'NEFT', plannedDate: paidDate, bankAccount: 'HDFC ****4321' });
    const payment = (requested.payments as Json[]).find((row) => row.status === 'REQUESTED')!;
    await manager.call(`/accounts/payments/${payment.id}/decision`, 'POST', { decision: 'APPROVE', remarks: 'Within credit terms.' });
    await admin.call(`/accounts/payments/${payment.id}/paid`, 'POST', { paidDate, mode: 'NEFT', reference: `DEMO${paidDate.replaceAll('-', '')}${round + 1}` });
  };

  for (const plan of set.plans) {
    if (await leadExists(plan.title)) {
      log(`${plan.title}: already loaded`);
      continue;
    }
    await soft(plan.title, () => runProject(plan));
  }

  await populateStaff();
  log(`Done: ${created.length} records started, ${warnings.length} step(s) skipped.`);
  return { created, warnings, people };

  // ---------- HR ----------
  async function populateStaff() {
    log('Employees, attendance and leave');
    if (!(await admin.call('/hr/me')).employee || !(await manager.call('/hr/me')).employee) {
      log('  The demo logins have no employee profile. Run the seed first.');
      return;
    }
    const masters = await admin.call('/hr/masters');
    const master = async (kind: 'DEPARTMENT' | 'DESIGNATION', name: string) =>
      (((kind === 'DEPARTMENT' ? masters.departments : masters.designations) as Json[]).find((row) => row.name === name)?.id as string | undefined) ??
      ((await admin.call('/hr/masters', 'POST', { kind, name })).id as string);
    const ho = (masters.sites as Json[]).find((row) => row.code === 'HO');
    const christmas = `${today.slice(0, 4)}-12-25`;
    if (!((masters.holidays ?? []) as Json[]).some((row) => row.date === christmas)) await soft('Christmas holiday', () => admin.call('/hr/holidays', 'POST', { date: christmas, name: 'Christmas' }));

    const employees = ((await admin.call('/hr/employees?page=1&pageSize=100')).employees ?? []) as Json[];
    const known = (first: string) => employees.some((row) => String(row.name).startsWith(first));
    const managerEmployee = (await manager.call('/hr/me')).employee as Json;
    const tenantId = (await admin.call('/auth/me')).activeTenant.id as string;
    const joiningDate = addDays(today, -200);
    for (const [first, last, department, designation, mobile] of set.staff) {
      if (known(first)) continue;
      await soft(`Employee ${first}`, async () => {
        const email = `${first.toLowerCase()}@${set.emailDomain}`;
        const register = await fetch(`${options.base}/api/v1/auth/register`, {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: options.staffPassword, firstName: first, lastName: last }),
        });
        const session = (await register.json()) as Json;
        if (!register.ok) throw new Error(session.error?.message ?? 'Could not create the login.');
        const own = demoCaller(options.base, session.data.accessToken as string);
        const invite = await admin.call(`/tenants/${tenantId}/invitations`, 'POST', { email, roleCode: 'member' });
        await own('/invitations/accept', 'POST', { token: new URL(invite.invitePath, 'http://localhost').searchParams.get('token') });
        const switched = await own('/tenants/switch', 'POST', { tenantId });
        const user: DemoUser = { id: session.data.user.id as string, call: demoCaller(options.base, switched.accessToken as string) };
        const employee = (
          await admin.call('/hr/employees', 'POST', {
            firstName: first, lastName: last, email, mobile, userId: user.id, employmentType: 'PERMANENT', joiningDate, managerId: managerEmployee.id,
            departmentId: await master('DEPARTMENT', department), designationId: await master('DESIGNATION', designation),
          })
        ).employee as Json;
        if (ho) await admin.call('/hr/assignments', 'POST', { employeeId: employee.id, siteId: ho.id, validFrom: joiningDate });
        people.push(user);
        created.push(employee.code as string);
      });
    }
    if (!known(set.leaver[0])) {
      await soft('Employee who left', async () => {
        const employee = (
          await admin.call('/hr/employees', 'POST', { firstName: set.leaver[0], lastName: set.leaver[1], mobile: '9840100205', employmentType: 'TRAINEE', joiningDate, managerId: managerEmployee.id, departmentId: await master('DEPARTMENT', 'Projects') })
        ).employee as Json;
        await admin.call(`/hr/employees/${employee.id}/separate`, 'POST', { separationDate: addDays(today, -45), reason: 'Left for higher studies.' });
        created.push(employee.code as string);
      });
    }
    if (people.length === 0) return;

    // Leave first, so those days are not also marked present.
    const casual = (masters.leaveTypes as Json[]).find((row) => row.code === 'CL');
    const weeklyOffs = (masters.rules?.weeklyOffs ?? [0]) as number[];
    const holidays = new Set([christmas, ...((masters.holidays ?? []) as Json[]).map((row) => row.date as string), `${Number(today.slice(0, 4)) + 1}-01-01`]);
    const isWorking = (date: string) => !holidays.has(date) && !weeklyOffs.includes(new Date(`${date}T00:00:00Z`).getUTCDay());
    const past = Array.from({ length: 30 }, (_, index) => addDays(today, -1 - index)).filter(isWorking);
    const next = Array.from({ length: 30 }, (_, index) => addDays(today, 3 + index)).filter(isWorking);
    if (casual) {
      const apply = (user: DemoUser, date: string, reason: string) => user.call('/hr/me/leave-requests', 'POST', { leaveTypeId: casual.id, fromDate: date, toDate: date, reason });
      await soft('Approved leave', async () => {
        const leave = await apply(people[0]!, past[4]!, 'Family function.');
        await manager.call(`/hr/leave-requests/${leave.id}/decision`, 'POST', { decision: 'APPROVE', remarks: null });
      });
      if (people[1]) await soft('Pending leave', () => apply(people[1]!, next[2]!, 'Travel to native place.'));
      if (people[2]) {
        await soft('Rejected leave', async () => {
          const leave = await apply(people[2]!, next[0]!, 'Personal work.');
          await manager.call(`/hr/leave-requests/${leave.id}/decision`, 'POST', { decision: 'REJECT', remarks: 'Vendor meeting that day. Please pick another date.' });
        });
      }
    }

    // About a month of attendance. Days that already have an entry are left as they are.
    const everyone = [...people, engineer, manager, admin];
    const booked = ((await admin.call('/hr/leave-requests')).requests as Json[]).filter((row) => row.status === 'APPROVED');
    for (const [who, user] of everyone.entries()) {
      const self = (await user.call('/hr/me')).employee.id as string;
      for (const [index, workDate] of past.entries()) {
        if (booked.some((row) => row.employee.id === self && row.fromDate <= workDate && row.toDate >= workDate) || (who * 7 + index) % 17 === 11) continue; // a few absences
        const late = (who * 5 + index) % 9 === 4;
        const minute = String((who * 7 + index * 3) % 10).padStart(2, '0');
        try {
          const request = await user.call('/hr/me/regularisations', 'POST', { workDate, inTime: late ? `09:4${minute[1]}` : `08:5${minute[1]}`, outTime: `18:${String(5 + ((who * 11 + index * 7) % 50)).padStart(2, '0')}`, reason: 'Entered from the office register.' });
          await (user === admin ? manager : admin).call(`/hr/regularisations/${request.id}/decision`, 'POST', { decision: 'APPROVE', remarks: null });
        } catch (error) {
          const text = error instanceof Error ? error.message : String(error);
          if (!/ALREADY|LEAVE|PUNCH|NOT_EMPLOYED/.test(text)) warnings.push(`Attendance ${workDate}: ${text}`);
        }
      }
    }
    if (ho?.latitude != null) {
      for (const user of people) {
        await soft('Punch in today', () => user.call('/hr/me/punch', 'POST', { siteId: ho.id, type: 'IN', latitude: Number(ho.latitude), longitude: Number(ho.longitude), accuracyM: 12, note: null }));
      }
    }
  }
}

function packageOf(key: MaterialKey): 'INTERIOR' | 'MEP' | 'HVAC' {
  const category = MATERIALS[key][2];
  return category === 'Interiors' ? 'INTERIOR' : category === 'Electrical' ? 'MEP' : 'HVAC';
}
