/**
 * End-to-end demo data, created through the public API so every rule, code sequence and audit entry is real.
 *
 *   lead pipeline → opportunity → tender & quotation → won project (milestones, risks) → BOQ → indents
 *   → procurement review → vendors → RFQ with two quotes → purchase orders → GRNs → invoices → payments
 *   + HR: punches, regularisations, leave, site-access requests, a geofence exception.
 *
 * Run against a running backend (seeded with `npm run prisma:seed`):
 *   npx tsx src/scripts/demo-data.ts            # http://localhost:5000
 *   DEMO_API=http://localhost:5001 npx tsx src/scripts/demo-data.ts
 *
 * The script stops without changing anything if its first lead already exists, so it is safe to re-run.
 */
import { pathToFileURL } from 'node:url';
import { addDays, localToday } from '../shared/utils/people.js';

type Json = Record<string, any>;
export type DemoCall = (path: string, method?: string, body?: unknown) => Promise<Json>;
export type DemoUser = { id: string; call: DemoCall };
/** admin is company admin and project head; manager approves (PM, PO, GRN, payments, leave); engineer works on site. */
export type DemoUsers = { admin: DemoUser; manager: DemoUser; engineer: DemoUser };
export type DemoLog = (line: string) => void;

export class DemoApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** A caller that unwraps `data` and throws DemoApiError on a non-2xx answer. */
export function demoCaller(base: string, token: string): DemoCall {
  return async (path, method = 'GET', body) => {
    const headers: Record<string, string> = { authorization: `Bearer ${token}` };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await fetch(`${base}/api/v1${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const text = await response.text();
    const parsed = text ? (JSON.parse(text) as Json) : {};
    if (!response.ok) {
      throw new DemoApiError(response.status, parsed.error?.code ?? 'HTTP_ERROR', `${method} ${path} → ${response.status} ${parsed.error?.code ?? ''}: ${parsed.error?.message ?? text}${parsed.error?.details ? ` ${JSON.stringify(parsed.error.details)}` : ''}`);
    }
    return (parsed.data ?? {}) as Json;
  };
}

const FIRST_LEAD = 'Apex Tech Park – Level 4 office fit-out';

export async function populateDemo(users: DemoUsers, log: DemoLog = console.log): Promise<Json> {
  const { admin, manager, engineer } = users;
  const today = localToday();
  const warnings: string[] = [];
  /** Optional steps: report and carry on, so one rule difference never loses the rest of the data. */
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
  /** Try each approver in turn — whoever the company rules allow. */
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

  const existing = await admin.call(`/leads?q=${encodeURIComponent('Apex Tech Park')}&includeArchived=true&page=1&pageSize=20`);
  const pipelineExists = (existing.leads ?? existing.items ?? []).some((lead: Json) => (lead.title ?? lead.projectName) === FIRST_LEAD);
  let interiorCat = '';
  let electricalCat = '';
  let projectId = '';
  let projectCode = '';
  let firstIndentId = '';

  if (!pipelineExists) {
  // ───────────────────────── Materials ─────────────────────────
  log('Materials');
  const categories = ((await admin.call('/materials/categories')).categories ?? []) as Json[];
  const category = async (name: string) =>
    (categories.find((item) => item.name.toLowerCase() === name.toLowerCase()) as Json | undefined)?.id ??
    ((await admin.call('/materials/categories', 'POST', { name })).category.id as string);
  interiorCat = await category('Interiors');
  electricalCat = await category('Electrical');
  const material = async (description: string, uom: string, categoryId: string) => {
    const found = ((await admin.call(`/materials?q=${encodeURIComponent(description)}&page=1&pageSize=20`)).materials ?? []) as Json[];
    const match = found.find((item) => item.description.toLowerCase() === description.toLowerCase());
    return (match?.id as string | undefined) ?? ((await admin.call('/materials', 'POST', { description, uom, categoryId })).material.id as string);
  };
  const gypsum = await material('Gypsum false ceiling 12.5 mm', 'SQM', interiorCat);
  const tiles = await material('Vitrified floor tile 600x600', 'SQM', interiorCat);
  const panels = await material('LED panel light 600x600 36W', 'NOS', electricalCat);
  const cable = await material('FR LSH copper cable 2.5 sqmm', 'MTR', electricalCat);

  // ───────────────────────── Business development ─────────────────────────
  log('Leads, opportunities, tenders');
  const lead = async (title: string, companyName: string, contactPerson: string, source: string, projectType: string, daysAgo: number) =>
    (
      await admin.call('/leads', 'POST', {
        title, source, leadDate: addDays(today, -daysAgo), ownerUserId: admin.id, companyName, contactPerson,
        email: `${contactPerson.replace(/^Dr\.\s*/, '').split(' ')[0]!.toLowerCase()}@${companyName.split(' ')[0]!.toLowerCase()}.example.com`, mobile: null,
        projectName: title, projectType,
      })
    ).lead as Json;
  const status = (id: string, value: string, remarks: string | null = null) => admin.call(`/leads/${id}/status`, 'PATCH', { status: value, remarks });

  const apex = await lead(FIRST_LEAD, 'Apex Tech Parks Pvt Ltd', 'Ravi Shankar', 'REFERRAL', 'COMMERCIAL', 45);
  const coastal = await lead('Coastal Care Hospital – OPD wing interiors', 'Coastal Care Hospitals', 'Dr. Meena Iyer', 'TENDER', 'HEALTHCARE', 30);
  const harbour = await lead('Harbour Bay Hotel – lobby refurbishment', 'Harbour Bay Hotels', 'Arjun Menon', 'EXISTING_CLIENT', 'HOSPITALITY', 40);
  const greenfield = await lead('Greenfield School – Block B classrooms', 'Greenfield Education Trust', 'Lakshmi Narayanan', 'WEBSITE', 'INSTITUTIONAL', 12);
  const sunrise = await lead('Sunrise Residency – clubhouse', 'Sunrise Builders', 'Karthik Raja', 'EXHIBITION', 'RESIDENTIAL', 3);
  const metro = await lead('Metro Logistics – warehouse office', 'Metro Logistics', 'Farhan Ali', 'COLD_CALL', 'INDUSTRIAL', 20);

  for (const item of [apex, coastal, harbour]) await status(item.id, 'QUALIFIED', 'Budget and scope confirmed in site visit.');
  await soft('Greenfield → contacted', () => status(greenfield.id, 'CONTACTED', 'Intro call done; site visit next week.'));
  await soft('Metro → lost', () => status(metro.id, 'LOST', 'Client postponed the project to next financial year.'));
  void sunrise;

  const tenderFor = async (leadId: string, title: string, packages: string[], daysAgo: number) => {
    const opportunity = (await admin.call('/opportunities', 'POST', { leadId })).opportunity as Json;
    const tender = (await admin.call('/tenders', 'POST', { opportunityId: opportunity.id, title, receivedDate: addDays(today, -daysAgo), packages })).tender as Json;
    return { opportunity, tender };
  };
  const quote = async (tenderId: string, lines: Json[], submit: boolean) => {
    const quotation = (await admin.call(`/tenders/${tenderId}/quotations`, 'POST', { isFinal: true, quotationDate: today, lines })).quotation as Json;
    if (submit) await admin.call(`/tenders/${tenderId}/quotations/${quotation.id}/submit`, 'POST');
    return quotation;
  };
  const apexLines = [
    { package: 'INTERIOR', description: 'Gypsum false ceiling with grid', uom: 'sqm', quantity: '1200', rate: '1450', assumptions: 'Height up to 3.6 m' },
    { package: 'INTERIOR', description: 'Vitrified flooring 600x600', uom: 'sqm', quantity: '900', rate: '1150', assumptions: null },
    { package: 'MEP', description: 'LED panel lights supply & fix', uom: 'nos', quantity: '260', rate: '2400', assumptions: null },
    { package: 'MEP', description: 'Wiring with FR LSH cable', uom: 'mtr', quantity: '4000', rate: '95', assumptions: null },
  ];
  const apexBd = await tenderFor(apex.id, 'Apex Tech Park L4 fit-out', ['INTERIOR', 'MEP'], 38);
  await quote(apexBd.tender.id, apexLines, true);
  await admin.call(`/tenders/${apexBd.tender.id}/outcome`, 'PATCH', { outcome: 'WIN', closureNotes: 'LOI received after second negotiation round.' });

  const coastalBd = await tenderFor(coastal.id, 'Coastal Care OPD wing', ['INTERIOR', 'MEP', 'HVAC'], 25);
  await quote(
    coastalBd.tender.id,
    [
      { package: 'INTERIOR', description: 'Antibacterial vinyl flooring', uom: 'sqm', quantity: '1500', rate: '1650', assumptions: null },
      { package: 'HVAC', description: 'Ducting and diffusers', uom: 'sqm', quantity: '800', rate: '1900', assumptions: 'Excludes chillers' },
    ],
    true,
  );

  const harbourBd = await tenderFor(harbour.id, 'Harbour Bay lobby', ['INTERIOR'], 35);
  await quote(harbourBd.tender.id, [{ package: 'INTERIOR', description: 'Lobby feature wall and ceiling', uom: 'lot', quantity: '1', rate: '4850000', assumptions: null }], true);
  await soft('Harbour tender → loss', () =>
    admin.call(`/tenders/${harbourBd.tender.id}/outcome`, 'PATCH', { outcome: 'LOSS', lossReason: 'Lost on price — L2 by 6%.', closureNotes: 'Competitor quoted lower rates for stone.' }),
  );

  // ───────────────────────── Project ─────────────────────────
  log('Project, team, milestones, risks');
  const start = addDays(today, -30);
  let project = (
    await admin.call('/projects', 'POST', {
      tenderId: apexBd.tender.id, name: 'Apex Tech Park – L4 fit-out', siteAddress: 'Apex Tech Park, OMR, Thoraipakkam, Chennai 600097',
      startDate: start, endDate: addDays(start, 150), projectHeadId: admin.id, projectManagerId: manager.id, siteEngineerIds: [engineer.id],
    })
  ).project as Json;
  project = ((await admin.call(`/projects/${project.id}/submit`, 'POST')).project ?? project) as Json;
  for (let step = 0; step < 3; step += 1) {
    const current = (await admin.call(`/projects/${project.id}`)).project as Json;
    if (current.status === 'PENDING_PM_APPROVAL') await manager.call(`/projects/${project.id}/decision`, 'POST', { decision: 'APPROVE', remarks: 'Scope and team confirmed.' });
    else if (current.status === 'PENDING_PH_APPROVAL') await admin.call(`/projects/${project.id}/decision`, 'POST', { decision: 'APPROVE', remarks: 'Go ahead.' });
    else break;
  }
  projectId = project.id as string;
  projectCode = (project.code as string | undefined) ?? '';
  const milestones: [string, number, number, number, number][] = [
    ['Site mobilisation & survey', 0, 7, 10, 100],
    ['False ceiling framing', 5, 45, 30, 60],
    ['Electrical first fix', 10, 50, 25, 40],
    ['Flooring', 40, 90, 20, 0],
    ['Handover & snag closure', 120, 150, 15, 0],
  ];
  for (const [name, from, to, weight, progress] of milestones) {
    await soft(`Milestone ${name}`, async () => {
      const created = await manager.call(`/projects/${projectId}/milestones`, 'POST', { name, plannedStart: addDays(start, from), plannedEnd: addDays(start, to), weight, notes: null });
      const milestoneId = (created.milestones as Json[]).find((row) => row.name === name)!.id as string;
      if (progress > 0) {
        await manager.call(`/projects/${projectId}/milestones/${milestoneId}/progress`, 'PATCH', { progress, actualEnd: progress === 100 ? addDays(start, 6) : null });
      }
    });
  }
  await soft('Risk: tile lead time', () =>
    manager.call(`/projects/${projectId}/risks`, 'POST', {
      title: 'Imported tile lead time', description: 'Vendor quotes 5–6 weeks for the selected shade.', severity: 'HIGH', likelihood: 'MEDIUM',
      mitigation: 'Approve alternate shade from local stock by week 3.', ownerUserId: manager.id, status: 'OPEN',
    }),
  );
  await soft('Risk: night work permit', () =>
    manager.call(`/projects/${projectId}/risks`, 'POST', {
      title: 'Night-work permit from landlord', description: null, severity: 'MEDIUM', likelihood: 'LOW', mitigation: 'Apply two weeks ahead.', ownerUserId: admin.id, status: 'OPEN',
    }),
  );

  // ───────────────────────── BOQ & indents ─────────────────────────
  log('BOQ and indents');
  const boq = `/projects/${projectId}/boq`;
  const baseline = (
    await manager.call(`${boq}/versions`, 'POST', {
      lines: [
        { package: 'INTERIOR', materialId: gypsum, quantity: '1200', rate: '1450' },
        { package: 'INTERIOR', materialId: tiles, quantity: '900', rate: '1150' },
        { package: 'MEP', materialId: panels, quantity: '260', rate: '2400' },
        { package: 'MEP', materialId: cable, quantity: '4000', rate: '95' },
      ],
    })
  ).version as Json;
  await manager.call(`${boq}/versions/${baseline.id}/submit`, 'POST');
  await admin.call(`${boq}/versions/${baseline.id}/decision`, 'POST', { decision: 'APPROVE' });

  const options = await engineer.call(`/indents/options?projectId=${projectId}`);
  const item = (materialId: string) => (options.items as Json[]).find((row) => row.material.id === materialId)!.boqItemId as string;
  const indent = async (purpose: string, requiredIn: number, lines: [string, string][]) =>
    (
      await engineer.call('/indents', 'POST', {
        projectId, requiredBy: addDays(today, requiredIn), deliveryLocation: 'Site store, L4', purpose,
        lines: lines.map(([materialId, quantity]) => ({ boqItemId: item(materialId), quantity })),
      })
    ).indent as Json;
  const firstIndent = await indent('Ceiling and lighting – phase 1', 10, [[gypsum, '400'], [panels, '120']]);
  await engineer.call(`/indents/${firstIndent.id}/submit`, 'POST');
  await manager.call(`/indents/${firstIndent.id}/decision`, 'POST', { decision: 'APPROVE', remarks: 'Matches the work plan.' });
  await soft('Indent head approval', () => admin.call(`/indents/${firstIndent.id}/decision`, 'POST', { decision: 'APPROVE' }));
  await admin.call(`/procurement/review/${firstIndent.id}`, 'POST', { decision: 'ACCEPT' });

  const secondIndent = await indent('Flooring – first lot', 25, [[tiles, '300'], [cable, '1500']]);
  await engineer.call(`/indents/${secondIndent.id}/submit`, 'POST'); // left waiting for the PM, to show the approval queue
  firstIndentId = firstIndent.id as string;
  } else {
    log('Lead pipeline is already loaded. Filling vendors, procurement, stores, accounts and HR.');
    const categories = ((await admin.call('/materials/categories')).categories ?? []) as Json[];
    interiorCat = (categories.find((item) => String(item.name).toLowerCase() === 'interiors')?.id as string) ?? '';
    electricalCat = (categories.find((item) => String(item.name).toLowerCase() === 'electrical')?.id as string) ?? '';
    const projects = ((await admin.call('/projects?q=Apex&page=1&pageSize=20')).projects ?? []) as Json[];
    projectId = (projects.find((item) => String(item.name ?? '').includes('Apex'))?.id as string) ?? '';
    const indents = projectId ? (((await admin.call(`/indents?projectId=${projectId}&page=1&pageSize=50`)).indents ?? []) as Json[]) : [];
    firstIndentId = (indents.find((item) => item.purpose === 'Ceiling and lighting – phase 1')?.id as string) ?? '';
    if (!interiorCat || !electricalCat || !projectId || !firstIndentId) {
      throw new Error('Demo pipeline is incomplete. Missing a category, the Apex project, or the phase 1 indent.');
    }
  }

  const loaded = ((await admin.call(`/procurement/rfqs?projectId=${projectId}&page=1&pageSize=20`)).rfqs ?? []) as Json[];
  if (loaded.some((row) => row.title === 'Ceiling and LED panels – phase 1')) {
    log('Dummy data is already loaded for every module.');
    return { skipped: true, projectId };
  }

  // ───────────────────────── Vendors, RFQ, POs ─────────────────────────
  log('Vendors, RFQ, purchase orders');
  const vendor = async (legalName: string, gstin: string, pan: string, contactPerson: string, phone: string, categoryIds: string[]) => {
    const listed = ((await admin.call(`/vendors?q=${encodeURIComponent(legalName)}&page=1&pageSize=10`)).vendors ?? []) as Json[];
    const known = listed.find((row) => row.legalName === legalName);
    if (known && known.status === 'APPROVED') return known.id as string;
    const id =
      (known?.id as string | undefined) ??
      ((
        await admin.call('/vendors', 'POST', {
          legalName, gstin, pan, contactPerson, phone, city: 'Chennai', state: 'Tamil Nadu', postalCode: '600032', paymentTerms: '30 days', creditDays: 30, categoryIds,
          bankName: 'HDFC Bank', bankAccountName: legalName, bankAccountNumber: `50200${phone.slice(-7)}`, bankIfsc: 'HDFC0001234',
        })
      ).vendor.id as string);
    await soft(`Submit vendor ${legalName}`, () => admin.call(`/vendors/${id}/submit`, 'POST'));
    await decideBy(`/vendors/${id}/decision`, { decision: 'APPROVE', remarks: 'KYC verified.' }, [manager, admin]);
    return id;
  };
  const shree = await vendor('Shree Ceiling Systems', '33AADCS4821K1Z3', 'AADCS4821K', 'Murugan', '9840011122', [interiorCat]);
  const volt = await vendor('Voltline Electricals', '33AAGFV7733M1Z8', 'AAGFV7733M', 'Prakash', '9884033344', [electricalCat, interiorCat]);

  const open = (await admin.call(`/procurement/open-lines?projectId=${projectId}`)).lines as Json[];
    const firstLines = open.filter((row) => row.indent?.id === firstIndentId || row.indentId === firstIndentId);
  const rfq = await admin.call('/procurement/rfqs', 'POST', {
    projectId, title: 'Ceiling and LED panels – phase 1', dueDate: addDays(today, 3), notes: 'Delivery to site store within 7 days of PO.',
    indentLineIds: (firstLines.length ? firstLines : open).map((row) => row.indentLineId), vendorIds: [shree, volt],
  });
  const rfqLine = (description: string) => (rfq.lines as Json[]).find((row) => row.description === description)!.id as string;
  const rfqVendor = (vendorId: string) => (rfq.vendors as Json[]).find((row) => (row.vendor?.id ?? row.vendorId) === vendorId)!.id as string;
  const quoteFrom = (vendorId: string, ref: string, gypsumRate: string, panelRate: string, deliveryDays: number) =>
    admin.call(`/procurement/rfqs/${rfq.rfq.id}/vendors/${rfqVendor(vendorId)}/quote`, 'PUT', {
      quoteRef: ref, quoteDate: today, freight: '0', otherCharges: '0', deliveryDays, paymentTerms: '30 days', validityDays: 30,
      lines: [
        { rfqLineId: rfqLine('Gypsum false ceiling 12.5 mm'), rate: gypsumRate, taxPercent: '18' },
        { rfqLineId: rfqLine('LED panel light 600x600 36W'), rate: panelRate, taxPercent: '18' },
      ],
    });
  await quoteFrom(shree, 'SCS/Q/2611', '1380', '2250', 7);
  await quoteFrom(volt, 'VE/Q/0098', '1460', '2080', 5);
  const award = await admin.call(`/procurement/rfqs/${rfq.rfq.id}/award`, 'POST', {
    awards: [
      { rfqLineId: rfqLine('Gypsum false ceiling 12.5 mm'), rfqVendorId: rfqVendor(shree) },
      { rfqLineId: rfqLine('LED panel light 600x600 36W'), rfqVendorId: rfqVendor(volt) },
    ],
  });
  const poIds = (award.purchaseOrders as Json[]).map((po) => po.id as string);
  for (const poId of poIds) {
    await admin.call(`/procurement/purchase-orders/${poId}/submit`, 'POST');
    for (let level = 0; level < 4; level += 1) {
      const po = (await admin.call(`/procurement/purchase-orders/${poId}`)).po as Json;
      if (po.status === 'APPROVED') break;
      await decideBy(`/procurement/purchase-orders/${poId}/decision`, { decision: 'APPROVE', remarks: 'Rates are L1.' }, [manager, admin]);
    }
    await admin.call(`/procurement/purchase-orders/${poId}/release`, 'POST');
  }
  const poOf = async (description: string) => {
    for (const poId of poIds) {
      const receipts = await admin.call(`/stores/purchase-orders/${poId}`);
      const line = (receipts.lines as Json[]).find((row) => row.description === description);
      if (line) return { poId, indentLineId: line.indentLineId as string };
    }
    throw new Error(`No PO line for ${description}`);
  };
  const gypsumPo = await poOf('Gypsum false ceiling 12.5 mm');
  const panelPo = await poOf('LED panel light 600x600 36W');

  // ───────────────────────── Stores: GRNs ─────────────────────────
  log('Goods receipts');
  const grn = (poId: string, deliveryNote: string, vehicleNo: string, inspectionStatus: string, lines: Json[]) =>
    engineer.call('/stores/grns', 'POST', {
      poId, receiptDate: today, deliveryNote, deliveryNoteDate: today, vehicleNo, inspectionStatus, remarks: null, lines, submit: true,
    });
  const cleanGrn = await grn(gypsumPo.poId, 'SCS/DC/1187', 'TN 07 CK 4410', 'PASSED', [
    { indentLineId: gypsumPo.indentLineId, challanQty: '250', receivedQty: '250', acceptedQty: '250' },
  ]);
  const flaggedGrn = await grn(panelPo.poId, 'VE/DC/0331', 'TN 09 BX 2208', 'PARTIAL', [
    { indentLineId: panelPo.indentLineId, challanQty: '120', receivedQty: '118', acceptedQty: '114', rejectionReason: 'Cracked diffusers on 4 panels' },
  ]);
  await soft('Approve flagged GRN', () => decideBy(`/stores/grns/${flaggedGrn.grn.id}/decision`, { decision: 'APPROVE', remarks: 'Vendor to replace 4 units.' }, [manager, admin]));
  await soft('Mark rejected panels returned', () => engineer.call(`/stores/grns/${flaggedGrn.grn.id}/return`, 'POST', { returnStatus: 'RETURNED', remarks: 'Sent back with VE/DC/0331R' }));

  // ───────────────────────── Accounts: invoices & payments ─────────────────────────
  log('Invoices and payments');
  const grnLine = async (grnId: string) => (await admin.call(`/stores/grns/${grnId}`)).lines[0].id as string;
  const matched = await admin.call('/accounts/invoices', 'POST', {
    poId: gypsumPo.poId, invoiceNo: 'SCS/INV/26-27/0412', invoiceDate: today, freight: '0', otherCharges: '0', submit: true,
    lines: [{ grnLineId: await grnLine(cleanGrn.grn.id), quantity: '250', rate: '1380', taxPercent: '18' }],
  });
  const invoiceId = matched.invoice.id as string;
  await admin.call(`/accounts/invoices/${invoiceId}/verify`, 'POST', { accountCode: '5100-MAT' });
  const total = Number(matched.invoice.total);
  const advance = Math.round(total * 0.6);
  const firstPay = ((await admin.call('/accounts/payments', 'POST', { invoiceId, amount: String(advance), mode: 'NEFT', plannedDate: today, bankAccount: 'HDFC ****4321' })).payments as Json[]).find(
    (row) => row.status === 'REQUESTED',
  )!;
  await decideBy(`/accounts/payments/${firstPay.id}/decision`, { decision: 'APPROVE', remarks: 'Within credit terms.' }, [manager]);
  await admin.call(`/accounts/payments/${firstPay.id}/paid`, 'POST', { paidDate: today, mode: 'NEFT', reference: 'HDFCN26120512345' });
  await soft('Balance payment request', () => admin.call('/accounts/payments', 'POST', { invoiceId, amount: (total - advance).toFixed(2), mode: 'NEFT', plannedDate: addDays(today, 15), bankAccount: 'HDFC ****4321' }));

  const panelInvoice = await soft('Panel invoice with a rate difference', async () =>
    admin.call('/accounts/invoices', 'POST', {
      poId: panelPo.poId, invoiceNo: 'VE/2026/1189', invoiceDate: today, freight: '1500', otherCharges: '0', submit: true,
      lines: [{ grnLineId: await grnLine(flaggedGrn.grn.id), quantity: '114', rate: '2120', taxPercent: '18' }],
    }),
  ); // stays ON_HOLD with a rate exception for the finance approver

  // ───────────────────────── HR & attendance ─────────────────────────
  log('HR: attendance, regularisations, leave, site access');
  const me = (user: DemoUser) => user.call('/hr/me');
  const engineerMe = await me(engineer);
  const managerMe = await me(manager);
  const masters = await admin.call('/hr/masters');
  const sites = (masters.sites ?? []) as Json[];
  const leaveTypes = (masters.leaveTypes ?? []) as Json[];
  const site = (code: string) => sites.find((row) => row.code === code) as Json | undefined;
  const leaveType = (code: string) => leaveTypes.find((row) => row.code === code) as Json | undefined;
  let hr: Json = { skipped: 'No employee profile is linked to the demo logins — run the seed first.' };

  if (engineerMe.employee && managerMe.employee) {
    const workSite = (engineerMe.sites as Json[] | undefined)?.[0]?.site ?? (engineerMe.sites as Json[] | undefined)?.[0] ?? site('PRJ-0001');
    const at = (target: Json, metres: number) => ({ latitude: Number(target.latitude) + metres / 111_320, longitude: Number(target.longitude), accuracyM: 15 });

    // Past attendance: approved regularisations for the last working days, one still pending.
    const days: string[] = [];
    for (let back = 1; days.length < 6 && back < 20; back += 1) {
      const date = addDays(today, -back);
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      if (weekday !== 0) days.push(date);
    }
    const times: [string, string][] = [['09:02', '18:15'], ['09:20', '18:40'], ['08:55', '17:50'], ['09:05', '19:10'], ['09:40', '18:30'], ['09:00', '18:05']];
    for (const [index, date] of days.entries()) {
      const [inTime, outTime] = times[index]!;
      await soft(`Regularise ${date}`, async () => {
        const reg = await engineer.call('/hr/me/regularisations', 'POST', {
          workDate: date, inTime, outTime, reason: index === 0 ? 'Mobile data was off at the site basement.' : 'Punched on paper register at site gate.',
        });
        if (index > 0) await decideBy(`/hr/regularisations/${reg.id}/decision`, { decision: 'APPROVE', remarks: 'Confirmed with gate register.' }, [manager, admin]);
      });
    }

    // Today: the engineer punches in at the project site; the PM punches in far from HO (a geofence exception).
    if (workSite?.latitude != null) await soft('Engineer punch-in', () => engineer.call('/hr/me/punch', 'POST', { siteId: workSite.id, type: 'IN', ...at(workSite, 40) }));
    const ho = site('HO');
    if (ho) {
      await soft('PM punch-in away from HO', () => manager.call('/hr/me/punch', 'POST', { siteId: ho.id, type: 'IN', ...at(ho, 1800), note: 'At client office for design review.' }));
      await soft('Engineer asks for HO access', () =>
        engineer.call('/hr/me/site-requests', 'POST', { siteId: ho.id, validFrom: addDays(today, 1), validTo: addDays(today, 7), reason: 'Weekly progress review and material reconciliation at HO.' }),
      );
    }

    // Leave: one approved, one pending, one recorded by HR on behalf of a contract worker.
    const nextWeekday = (from: number) => {
      for (let offset = from; ; offset += 1) {
        const date = addDays(today, offset);
        if (new Date(`${date}T00:00:00Z`).getUTCDay() !== 0) return date;
      }
    };
    const cl = leaveType('CL');
    const sl = leaveType('SL');
    if (cl) {
      const from = nextWeekday(9);
      await soft('Engineer casual leave', async () => {
        const leave = await engineer.call('/hr/me/leave-requests', 'POST', { leaveTypeId: cl.id, fromDate: from, toDate: addDays(from, 1), reason: 'Sister’s wedding in Madurai.' });
        await manager.call(`/hr/leave-requests/${leave.id}/decision`, 'POST', { decision: 'APPROVE', remarks: 'Enjoy — hand over the site to Ravi.' });
      });
      await soft('PM casual leave (pending)', () => manager.call('/hr/me/leave-requests', 'POST', { leaveTypeId: cl.id, fromDate: nextWeekday(20), toDate: nextWeekday(20), reason: 'Personal work at the bank.' }));
    }
    if (sl) {
      const employees = ((await admin.call('/hr/employees?status=ACTIVE&page=1&pageSize=100')).employees ?? []) as Json[];
      const ravi = employees.find((row) => row.name?.startsWith('Ravi'));
      if (ravi) {
        await soft('Sick leave for Ravi (on behalf)', async () => {
          const leave = await admin.call('/hr/leave-requests', 'POST', { employeeId: ravi.id, leaveTypeId: sl.id, fromDate: days[2]!, toDate: days[2]!, halfDay: false, reason: 'Fever — informed the PM by phone.' });
          await decideBy(`/hr/leave-requests/${leave.id}/decision`, { decision: 'APPROVE' }, [manager, admin]);
        });
      }
    }
    hr = { regularisedDays: days.length, site: workSite?.code ?? null };
  } else {
    log(`  ! ${hr.skipped}`);
  }

  const summary = {
    leads: 6,
    projectId,
    projectCode: projectCode || null,
    purchaseOrders: poIds.length,
    grns: [cleanGrn.grn.code, flaggedGrn.grn.code],
    invoices: [matched.invoice.code, panelInvoice?.invoice?.code ?? null],
    hr,
    warnings,
  };
  log(`Done — ${warnings.length} optional step(s) skipped.`);
  return summary;
}

/** Log in a demo user and open the given company, or their first one if they do not belong to it. */
export async function loginDemoUser(base: string, email: string, password: string, companyCode = 'SIPL-DEMO'): Promise<DemoUser> {
  const post = async (path: string, body: Json, token?: string) => {
    const response = await fetch(`${base}/api/v1${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    const parsed = (await response.json()) as Json;
    if (!response.ok) throw new DemoApiError(response.status, parsed.error?.code ?? 'HTTP_ERROR', `${path} for ${email}: ${parsed.error?.message ?? response.status}`);
    return parsed.data as Json;
  };
  let session = await post('/auth/login', { email, password });
  const active = (session.companies as Json[]).filter((row) => row.membershipStatus === 'ACTIVE');
  const wanted = active.find((row) => row.code === companyCode);
  if (!session.activeTenant || (wanted && session.activeTenant.id !== wanted.tenantId)) {
    const company = wanted ?? active[0];
    if (!company) throw new Error(`${email} is not an active member of any company.`);
    session = await post('/tenants/switch', { tenantId: company.tenantId }, session.accessToken);
  }
  return { id: session.user.id as string, call: demoCaller(base, session.accessToken as string) };
}

async function main() {
  const base = process.env.DEMO_API ?? 'http://localhost:5000';
  console.log(`Creating demo data through ${base}`);
  const users: DemoUsers = {
    admin: await loginDemoUser(base, process.env.DEMO_ADMIN ?? 'admin@sipl.test', process.env.DEMO_ADMIN_PASSWORD ?? 'Admin1234'),
    manager: await loginDemoUser(base, process.env.DEMO_MANAGER ?? 'member@sipl.test', process.env.DEMO_MANAGER_PASSWORD ?? 'Member1234'),
    engineer: await loginDemoUser(base, process.env.DEMO_ENGINEER ?? 'engineer@sipl.test', process.env.DEMO_ENGINEER_PASSWORD ?? 'Engineer1234'),
  };
  const summary = await populateDemo(users);
  const { populateDemoProjects, SIPL_STAFF_LOGINS } = await import('./demo-projects.js');
  const { populateDemoPayroll } = await import('./demo-payroll.js');
  const staffPassword = process.env.DEMO_STAFF_PASSWORD ?? 'Engineer1234';
  const { people, ...more } = await populateDemoProjects(users, { base, staffPassword });
  const staff: DemoUser[] = [users.engineer, ...(people as DemoUser[])];
  if (staff.length === 1) for (const email of SIPL_STAFF_LOGINS) staff.push(await loginDemoUser(base, email, staffPassword));
  const payroll = await populateDemoPayroll({ admin: users.admin, manager: users.manager, staff });
  console.log(JSON.stringify({ ...summary, more, payroll }, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
