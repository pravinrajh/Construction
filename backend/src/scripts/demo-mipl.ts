/**
 * Adds MIPL as a second company, with its own users, roles, HR setup, vendors and projects. Nothing in other companies changes.
 *
 *   DEMO_API=http://localhost:5001 npm run demo:mipl
 *
 * The seeded admin login owns MIPL, so it can switch between both companies. All names and figures are made up.
 * Safe to re-run: the company, projects, leads and employees are skipped when they exist.
 */
import { pathToFileURL } from 'node:url';
import { addDays, localToday } from '../shared/utils/people.js';
import { demoCaller, DemoApiError, loginDemoUser, type DemoLog, type DemoUser } from './demo-data.js';
import { populateDemoPayroll } from './demo-payroll.js';
import { populateDemoProjects, type DemoSet } from './demo-projects.js';

type Json = Record<string, any>;
const COMPANY = process.env.DEMO_COMPANY ?? 'MIPL';
const DOMAIN = 'mipl.test';

const MIPL_SET: DemoSet = {
  emailDomain: DOMAIN,
  leaver: ['Naveen', 'Raj'],
  staff: [
    ['Revathi', 'Shankar', 'Accounts', 'Accounts Executive', '9840200301'],
    ['Ganesh', 'Moorthy', 'Stores', 'Store Keeper', '9840200302'],
    ['Shalini', 'Devi', 'Procurement', 'Purchase Executive', '9840200303'],
    ['Imran', 'Basha', 'Projects', 'Site Engineer', '9840200304'],
  ],
  leads: [
    ['Greenleaf Foods – packing hall HVAC', 'Greenleaf Foods', 'Yamuna Devi', 'Erode', 'REFERRAL', 'INDUSTRIAL', '7200000', 21, 'QUALIFIED', 1],
    ['Skyline Co-working – Tower B', 'Skyline Spaces', 'Nikhil Varma', 'Hyderabad', 'WEBSITE', 'COMMERCIAL', '15400000', 13, 'CONTACTED', -2],
    ['Harmony Dental – 3 clinics', 'Harmony Dental Care', 'Swathi Iyer', 'Chennai', 'COLD_CALL', 'HEALTHCARE', '2300000', 9, 'CONTACTED', 0],
    ['Riverside Villas – show flat', 'Riverside Homes', 'Ashok Pillai', 'Kochi', 'EXHIBITION', 'RESIDENTIAL', '1850000', 5, 'NEW', 6],
    ['Star Cinemas – 4 screens', 'Star Cinemas', 'Bala Murali', 'Trichy', 'TENDER', 'HOSPITALITY', '11200000', 48, 'LOST', null],
  ],
  plans: [
    {
      title: 'Vaigai Textiles – corporate office',
      client: ['Vaigai Textiles Ltd', 'Senthamarai Selvi', 'admin@vaigaitextiles.example.com', '9843055110', 'Madurai'],
      source: 'EXISTING_CLIENT', type: 'COMMERCIAL', value: '5600000', leadDaysAgo: 130, versions: [1.1, 1.04, 1],
      site: 'Vaigai Textiles, Bypass Road, Madurai 625016', start: -90, days: 85, approve: true, complete: true,
      milestones: [['Mobilisation', 0, 6, 10, 100], ['Partitions and ceiling', 6, 40, 40, 100], ['Electrical works', 15, 55, 30, 100], ['Painting and handover', 55, 85, 20, 100]],
      risks: [['Loom vibration near partition line', 'MEDIUM', 'MEDIUM', 'Isolated floor track used.', 'CLOSED']],
      boq: [['partition', '820', '1920'], ['ceiling', '1100', '1260'], ['paint', '1500', '305'], ['downlight', '310', '1370'], ['panel', '8', '39000']],
      indents: [
        {
          purpose: 'Partitions, ceiling and paint', stop: 'ORDERED', lines: [['partition', '820'], ['ceiling', '1100'], ['paint', '1500']],
          quotes: { partition: [['kaveri', '1850'], ['arctic', '1930']], ceiling: [['kaveri', '1190'], ['arctic', '1270']], paint: [['kaveri', '288'], ['arctic', '312']] },
          deliveries: [
            { vendor: 'kaveri', daysAgo: 70, share: 0.5, invoice: { creditDays: 30, paid: 1 } },
            { vendor: 'kaveri', daysAgo: 45, share: 0.5, invoice: { creditDays: 30, paid: 1 } },
          ],
        },
        {
          purpose: 'Office lighting and distribution boards', stop: 'ORDERED', lines: [['downlight', '310'], ['panel', '8']],
          quotes: { downlight: [['bright', '1295'], ['arctic', '1390']], panel: [['bright', '37500'], ['arctic', '39800']] },
          deliveries: [{ vendor: 'bright', daysAgo: 52, share: 1, invoice: { creditDays: 30, paid: 1 } }],
        },
      ],
    },
    {
      title: 'Emerald Speciality Hospital – OT block',
      client: ['Emerald Speciality Hospital', 'Dr. Kalpana Suresh', 'projects@emeraldhospital.example.com', '9894066120', 'Salem'],
      source: 'REFERRAL', type: 'HEALTHCARE', value: '11800000', leadDaysAgo: 110, versions: [1.08, 1],
      site: 'Emerald Hospital, Omalur Road, Salem 636009', start: -60, days: 170, approve: true,
      milestones: [['Survey and shop drawings', 0, 12, 10, 100], ['Ducting and AHU supports', 10, 50, 30, 70], ['Partitions and vinyl', 30, 85, 30, 40], ['Electrical and panels', 35, 100, 20, 20], ['Validation and handover', 150, 170, 10, 0]],
      risks: [['OT validation agency booking', 'HIGH', 'MEDIUM', 'Book the agency eight weeks ahead.', 'OPEN']],
      boq: [['duct', '1500', '1680'], ['fcu', '36', '45500'], ['partition', '1200', '1960'], ['vinyl', '1600', '1490'], ['panel', '18', '39800'], ['downlight', '420', '1390']],
      indents: [
        {
          purpose: 'OT ducting and fan coil units', stop: 'ORDERED', lines: [['duct', '1000'], ['fcu', '20']],
          quotes: { duct: [['arctic', '1600'], ['bright', '1710']], fcu: [['arctic', '44200'], ['bright', '46100']] },
          deliveries: [
            { vendor: 'arctic', daysAgo: 42, share: 0.5, invoice: { creditDays: 15, paid: 0.4 } },
            { vendor: 'arctic', daysAgo: 10, share: 0.25, invoice: { creditDays: 45, paid: 0 } },
          ],
        },
        {
          purpose: 'Vinyl flooring, OT 1 to 3', stop: 'ORDERED', lines: [['vinyl', '800']], quotes: { vinyl: [['kaveri', '1430'], ['arctic', '1510']] },
          deliveries: [
            { vendor: 'kaveri', daysAgo: 18, share: 0.5, reject: 10, invoice: { creditDays: 30, paid: 0, rateUp: 35 } },
            { vendor: 'kaveri', daysAgo: 1, share: 0.25, approve: false },
          ],
        },
        { purpose: 'OT lighting', stop: 'ORDERED', lines: [['downlight', '400']], quotes: { downlight: [['bright', '1330'], ['arctic', '1410']] }, poPending: 'bright' },
        // 1,350 against a BOQ of 1,200 sq m: 12.5% over, so it also needs the Director and MD.
        { purpose: 'Partitions after the layout change', stop: 'APPROVAL', lines: [['partition', '1350']] },
      ],
    },
    {
      title: 'Palmgrove Mall – food court',
      client: ['Palmgrove Retail Pvt Ltd', 'Vivek Anand', 'fitout@palmgrove.example.com', '9790077130', 'Chennai'],
      source: 'TENDER', type: 'COMMERCIAL', value: '8700000', leadDaysAgo: 70, versions: [1.05, 1],
      site: 'Palmgrove Mall, GST Road, Chennai 600045', start: -12, days: 120, approve: true,
      milestones: [['Mobilisation', 0, 10, 15, 80], ['Exhaust ducting', 8, 55, 35, 5], ['Ceiling and lighting', 40, 95, 35, 0], ['Handover', 105, 120, 15, 0]],
      risks: [['Work only after mall hours', 'MEDIUM', 'HIGH', 'Two night teams.', 'OPEN']],
      boq: [['duct', '1300', '1690'], ['ceiling', '1400', '1290'], ['cable', '3200', '790'], ['downlight', '480', '1380']],
      indents: [
        { purpose: 'Exhaust ducting, first lot', stop: 'RFQ', lines: [['duct', '700']], quotes: { duct: [['arctic', '1610']] } },
        { purpose: 'Main cable run', stop: 'REVIEW', lines: [['cable', '1600']] },
        { purpose: 'Ceiling for seating area', stop: 'APPROVAL', lines: [['ceiling', '600']] },
      ],
    },
    {
      title: 'Nilgiri Cold Storage – electrical works',
      client: ['Nilgiri Cold Storage LLP', 'Thomas Mathew', 'office@nilgiricold.example.com', '9944088140', 'Coonoor'],
      source: 'WEBSITE', type: 'INDUSTRIAL', value: '4100000', leadDaysAgo: 55, versions: [1.03, 1],
      site: 'Nilgiri Cold Storage, Coonoor 643101', start: 12, days: 75, approve: false,
      milestones: [], risks: [], boq: [['cable', '3600', '785'], ['panel', '16', '39500'], ['downlight', '240', '1360']], indents: [],
    },
  ],
};

const ROLES: [name: string, permissions: string[]][] = [
  ['Purchase Approver', ['vendors.approve', 'po.approve', 'po.approve_director', 'po.approve_md']],
  ['Finance Approver', ['grn.approve', 'invoices.approve_exception', 'payments.approve']],
  ['HR Manager', ['hr.read', 'hr.manage', 'hr.attendance', 'leave.approve']],
  ['Stores / Receiver', ['grn.manage']],
];

export async function populateMipl(owner: DemoUser, options: { base: string; staffPassword: string }, log: DemoLog = console.log): Promise<Json> {
  const { base, staffPassword } = options;
  const today = localToday();
  const owned = ((await owner.call('/tenants/my-companies')).companies as Json[]).find((company) => company.name === COMPANY);
  const opened = owned ? await owner.call('/tenants/switch', 'POST', { tenantId: owned.tenantId }) : await owner.call('/tenants', 'POST', { name: COMPANY });
  log(owned ? `${COMPANY} already exists. Adding what is missing.` : `${COMPANY} created.`);
  const tenantId = opened.activeTenant.id as string;
  const admin: DemoUser = { id: owner.id, call: demoCaller(base, opened.accessToken as string) };

  await admin.call('/settings/rules', 'PUT', { values: { document_prefix: 'MIPL' } });
  let { roles } = await admin.call('/settings/roles');
  for (const [name, permissions] of ROLES) {
    if (!(roles as Json[]).some((role) => role.name === name)) ({ roles } = await admin.call('/settings/roles', 'POST', { name, permissions }));
  }
  const member = (roles as Json[]).find((role) => role.code === 'member')!;
  await admin.call(`/settings/roles/${member.id}`, 'PUT', { name: member.name, permissions: [...new Set([...member.permissions, 'company.read', 'leads.read', 'opportunities.read', 'tenders.read'])] });
  const roleIds = (names: string[]) => (roles as Json[]).filter((role) => names.includes(role.name)).map((role) => role.id as string);

  /** Log in, or create the login, then join MIPL with the given roles. */
  const join = async (firstName: string, lastName: string, extraRoles: string[]): Promise<DemoUser> => {
    const email = `${firstName.toLowerCase()}@${DOMAIN}`;
    const current = ((await admin.call('/settings/members')).members as Json[]).find((item) => item.user.email === email);
    const login = await fetch(`${base}/api/v1/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: staffPassword }),
    });
    let session = (await login.json()) as Json;
    if (!login.ok) {
      const registered = await fetch(`${base}/api/v1/auth/register`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: staffPassword, firstName, lastName }),
      });
      session = (await registered.json()) as Json;
      if (!registered.ok) throw new DemoApiError(registered.status, session.error?.code ?? 'HTTP_ERROR', `${email}: ${session.error?.message ?? registered.status}`);
    }
    const own = demoCaller(base, session.data.accessToken as string);
    if (!current) {
      const invite = await admin.call(`/tenants/${tenantId}/invitations`, 'POST', { email, roleCode: 'member' });
      await own('/invitations/accept', 'POST', { token: new URL(invite.invitePath, 'http://localhost').searchParams.get('token') });
    }
    const joined = ((await admin.call('/settings/members')).members as Json[]).find((item) => item.user.email === email)!;
    await admin.call(`/settings/members/${joined.membershipId}/roles`, 'PUT', { roleIds: roleIds(['Member', ...extraRoles]) });
    const switched = await own('/tenants/switch', 'POST', { tenantId });
    return { id: session.data.user.id as string, call: demoCaller(base, switched.accessToken as string) };
  };
  log('Users and roles');
  const manager = await join('Suresh', 'Babu', ['Purchase Approver', 'Finance Approver', 'HR Manager']);
  const engineer = await join('Deepak', 'Krishna', ['Stores / Receiver']);

  // HR setup: masters, sites, leave types, holidays and the three key people.
  if (((await admin.call('/hr/employees?page=1&pageSize=5')).employees as Json[]).length === 0) {
    log('HR setup');
    await admin.call('/hr/rules', 'PUT', { outOfRadius: 'EXCEPTION', shiftStart: '09:00', shiftEnd: '18:00', lateGraceMinutes: 10, weeklyOffs: [0], defaultRadiusM: 200 });
    const master = async (kind: 'DEPARTMENT' | 'DESIGNATION', name: string) => (await admin.call('/hr/masters', 'POST', { kind, name })).id as string;
    const management = await master('DEPARTMENT', 'Management');
    const projects = await master('DEPARTMENT', 'Projects');
    const director = await master('DESIGNATION', 'Director');
    const projectManager = await master('DESIGNATION', 'Project Manager');
    const siteEngineer = await master('DESIGNATION', 'Site Engineer');
    const site = await admin.call('/hr/sites', 'POST', { code: 'HO', name: 'MIPL head office', address: 'Chennai', latitude: 13.0067, longitude: 80.2206, radiusM: 200 });
    for (const [code, name, annualDays, paid] of [['CL', 'Casual leave', 12, true], ['SL', 'Sick leave', 12, true], ['EL', 'Earned leave', 15, true], ['LOP', 'Loss of pay', 0, false]] as const) {
      await admin.call('/hr/leave-types', 'POST', { code, name, annualDays, paid, allowHalfDay: code !== 'EL' });
    }
    const year = Number(today.slice(0, 4));
    for (const [date, name] of [[`${year}-12-25`, 'Christmas'], [`${year + 1}-01-01`, 'New Year'], [`${year + 1}-01-26`, 'Republic Day']] as const) await admin.call('/hr/holidays', 'POST', { date, name });
    const joiningDate = addDays(today, -300);
    const profile = (await admin.call('/auth/me')).user as Json;
    const employee = async (user: DemoUser, firstName: string, lastName: string | null, departmentId: string, designationId: string, managerId: string | null) => {
      const created = (await admin.call('/hr/employees', 'POST', { firstName, lastName, userId: user.id, employmentType: 'PERMANENT', joiningDate, departmentId, designationId, managerId })).employee as Json;
      await admin.call('/hr/assignments', 'POST', { employeeId: created.id, siteId: site.id, validFrom: joiningDate });
      return created.id as string;
    };
    const head = await employee(admin, profile.firstName as string, profile.lastName as string | null, management, director, null);
    const pm = await employee(manager, 'Suresh', 'Babu', projects, projectManager, head);
    await employee(engineer, 'Deepak', 'Krishna', projects, siteEngineer, pm);
  }
  const loaded = await populateDemoProjects({ admin, manager, engineer }, { base, staffPassword, set: MIPL_SET }, log);
  const { people, ...projects } = loaded;
  const staff: DemoUser[] = [engineer, ...(people as DemoUser[])];
  if (staff.length === 1) for (const [first] of MIPL_SET.staff) staff.push(await loginDemoUser(base, `${first.toLowerCase()}@${DOMAIN}`, staffPassword, opened.activeTenant.code as string));
  return { tenantId, ...projects, payroll: await populateDemoPayroll({ admin, manager, staff }, log) };
}

async function main() {
  const base = process.env.DEMO_API ?? 'http://localhost:5000';
  console.log(`Adding ${COMPANY} through ${base}`);
  const owner = await loginDemoUser(base, process.env.DEMO_ADMIN ?? 'admin@sipl.test', process.env.DEMO_ADMIN_PASSWORD ?? 'Admin1234');
  console.log(JSON.stringify(await populateMipl(owner, { base, staffPassword: process.env.DEMO_STAFF_PASSWORD ?? 'Engineer1234' }), null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
