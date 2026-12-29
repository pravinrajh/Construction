import { prisma } from '../src/config/database/index.js';
import { BASE_PERMISSIONS, COMPANY_ADMIN_ROLE, MEMBER_ROLE, PERMISSIONS } from '../src/shared/constants/security.js';
import { hashPassword } from '../src/shared/utils/password.js';
import { textKey } from '../src/modules/materials/services/material.service.js';

const DEMO_COMPANY = {
  code: 'SIPL-DEMO',
  slug: 'sipl-demo',
  name: 'SIPL Demo Company',
  email: 'hello@sipl.test',
  phone: '+91-80-4000-1000',
  city: 'Bengaluru',
  state: 'Karnataka',
  country: 'India',
} as const;

const DEMO_USERS = [
  {
    email: 'admin@sipl.test',
    password: 'Admin1234',
    firstName: 'SIPL',
    lastName: 'Admin',
    role: COMPANY_ADMIN_ROLE,
  },
  {
    email: 'member@sipl.test',
    password: 'Member1234',
    firstName: 'SIPL',
    lastName: 'Member',
    role: MEMBER_ROLE,
  },
  {
    // Third person so a demo project can have a distinct Project Head, Project Manager and Site Engineer.
    email: 'engineer@sipl.test',
    password: 'Engineer1234',
    firstName: 'Senthil',
    lastName: 'Engineer',
    role: MEMBER_ROLE,
  },
] as const;

type LeadSeed = {
  code: string;
  title: string;
  source: 'WEBSITE' | 'REFERRAL' | 'EXHIBITION' | 'TENDER';
  status: 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'LOST';
  companyName: string;
  contactPerson: string;
  designation: string;
  email: string;
  mobile: string;
  projectName: string;
  projectLocation: string;
  city: string;
  state: string;
  projectType: 'COMMERCIAL' | 'HEALTHCARE' | 'HOSPITALITY' | 'INSTITUTIONAL';
  interiorScope: string;
  mepScope: string;
  hvacScope: string;
  expectedValue: string;
  nextFollowUpDate: string | null;
  remarks: string;
};

const DEMO_LEADS: LeadSeed[] = [
  {
    code: 'SIPL-LEAD-2026-0001',
    title: 'Whitefield office fit-out',
    source: 'WEBSITE',
    status: 'NEW',
    companyName: 'Prestige Interiors',
    contactPerson: 'Asha Rao',
    designation: 'Project Director',
    email: 'asha.rao@prestige.test',
    mobile: '9845011101',
    projectName: 'Whitefield Tech Park',
    projectLocation: 'Whitefield',
    city: 'Bengaluru',
    state: 'Karnataka',
    projectType: 'COMMERCIAL',
    interiorScope: 'Workstations and meeting rooms',
    mepScope: 'Electrical and plumbing',
    hvacScope: 'VRF for two floors',
    expectedValue: '18500000.00',
    nextFollowUpDate: '2026-12-05',
    remarks: 'Enquiry received from the website.',
  },
  {
    code: 'SIPL-LEAD-2026-0002',
    title: 'Hospital waiting-area renovation',
    source: 'REFERRAL',
    status: 'CONTACTED',
    companyName: 'Apollo Care',
    contactPerson: 'Dr Meera Iyer',
    designation: 'Facilities Head',
    email: 'meera.iyer@apollocare.test',
    mobile: '9845011102',
    projectName: 'City Hospital Block B',
    projectLocation: 'Nungambakkam',
    city: 'Chennai',
    state: 'Tamil Nadu',
    projectType: 'HEALTHCARE',
    interiorScope: 'Reception and waiting lounge',
    mepScope: 'Medical gas coordination',
    hvacScope: 'Isolation-room ventilation',
    expectedValue: '9200000.00',
    nextFollowUpDate: '2026-12-08',
    remarks: 'First call completed. Drawings requested.',
  },
  {
    code: 'SIPL-LEAD-2026-0003',
    title: 'Hotel banquet MEP upgrade',
    source: 'EXHIBITION',
    status: 'QUALIFIED',
    companyName: 'Harbour Hotels',
    contactPerson: 'Rahul Menon',
    designation: 'Chief Engineer',
    email: 'rahul.menon@harbourhotels.test',
    mobile: '9845011103',
    projectName: 'Harbour Grand Banquet',
    projectLocation: 'Bandra',
    city: 'Mumbai',
    state: 'Maharashtra',
    projectType: 'HOSPITALITY',
    interiorScope: 'Banquet ceiling and lighting',
    mepScope: 'Kitchen power and drainage',
    hvacScope: 'Banquet hall air conditioning',
    expectedValue: '24600000.00',
    nextFollowUpDate: '2026-12-12',
    remarks: 'Budget confirmed. Proposal to follow.',
  },
  {
    code: 'SIPL-LEAD-2026-0004',
    title: 'Campus classroom interiors',
    source: 'TENDER',
    status: 'LOST',
    companyName: 'Metro Education Trust',
    contactPerson: 'Kiran Das',
    designation: 'Procurement Manager',
    email: 'kiran.das@metroedu.test',
    mobile: '9845011104',
    projectName: 'North Campus Classrooms',
    projectLocation: 'Gachibowli',
    city: 'Hyderabad',
    state: 'Telangana',
    projectType: 'INSTITUTIONAL',
    interiorScope: 'Classroom furniture and partitions',
    mepScope: 'Lighting circuits',
    hvacScope: 'Not in scope',
    expectedValue: '5400000.00',
    nextFollowUpDate: null,
    remarks: 'Awarded to another contractor.',
  },
];

const DEMO_VENDORS = [
  {
    legalName: 'Shree Interiors Supply Pvt Ltd',
    tradeName: 'Shree Interiors',
    gstin: '29AABCS1234F1Z5',
    pan: 'AABCS1234F',
    contactPerson: 'Kumar',
    email: 'sales@shree.test',
    phone: '9840012345',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560001',
    paymentTerms: '30 days from invoice',
    creditDays: 30,
  },
  {
    legalName: 'Coolair HVAC Systems LLP',
    tradeName: 'Coolair HVAC',
    gstin: '29AAKFC5678K1Z2',
    pan: 'AAKFC5678K',
    contactPerson: 'Anitha',
    email: 'quotes@coolair.test',
    phone: '9845098450',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560037',
    paymentTerms: '45 days from delivery',
    creditDays: 45,
  },
];

function keyOf(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function day(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

async function main(): Promise<void> {
  const passwords = await Promise.all(DEMO_USERS.map((demo) => hashPassword(demo.password)));

  const tenant = await prisma.tenant.upsert({
    where: { code: DEMO_COMPANY.code },
    update: {
      name: DEMO_COMPANY.name,
      email: DEMO_COMPANY.email,
      phone: DEMO_COMPANY.phone,
      city: DEMO_COMPANY.city,
      state: DEMO_COMPANY.state,
      country: DEMO_COMPANY.country,
      status: 'ACTIVE',
    },
    create: {
      ...DEMO_COMPANY,
      status: 'ACTIVE',
    },
  });

  for (const [key, value] of Object.entries({ timezone: 'Asia/Kolkata', locale: 'en-IN', currency: 'INR' })) {
    await prisma.tenantSetting.upsert({
      where: { tenantId_key: { tenantId: tenant.id, key } },
      update: { value },
      create: { tenantId: tenant.id, key, value },
    });
  }

  const permissionIds = new Map<string, string>();
  for (const permission of BASE_PERMISSIONS) {
    const saved = await prisma.permission.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: permission.code } },
      update: { name: permission.name, status: 'ACTIVE', isSystem: true },
      create: {
        tenantId: tenant.id,
        code: permission.code,
        name: permission.name,
        status: 'ACTIVE',
        isSystem: true,
      },
    });
    permissionIds.set(permission.code, saved.id);
  }

  const adminRole = await prisma.role.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: COMPANY_ADMIN_ROLE } },
    update: { name: 'Company Admin', status: 'ACTIVE', isSystem: true },
    create: {
      tenantId: tenant.id,
      code: COMPANY_ADMIN_ROLE,
      name: 'Company Admin',
      status: 'ACTIVE',
      isSystem: true,
    },
  });
  const memberRole = await prisma.role.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: MEMBER_ROLE } },
    update: { name: 'Member', status: 'ACTIVE', isSystem: true },
    create: {
      tenantId: tenant.id,
      code: MEMBER_ROLE,
      name: 'Member',
      status: 'ACTIVE',
      isSystem: true,
    },
  });

  for (const permissionId of permissionIds.values()) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: adminRole.id, permissionId } },
      update: {},
      create: { tenantId: tenant.id, roleId: adminRole.id, permissionId },
    });
  }
  for (const code of [PERMISSIONS.companyRead, PERMISSIONS.leadsRead, PERMISSIONS.opportunitiesRead, PERMISSIONS.tendersRead]) {
    const permissionId = permissionIds.get(code);
    if (permissionId) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: memberRole.id, permissionId } },
        update: {},
        create: { tenantId: tenant.id, roleId: memberRole.id, permissionId },
      });
    }
  }

  let adminUserId = '';
  for (const [index, demo] of DEMO_USERS.entries()) {
    const passwordHash = passwords[index];
    if (!passwordHash) {
      throw new Error('Missing demo password hash.');
    }
    const user = await prisma.user.upsert({
      where: { email: demo.email },
      update: {
        passwordHash,
        firstName: demo.firstName,
        lastName: demo.lastName,
        status: 'ACTIVE',
      },
      create: {
        email: demo.email,
        passwordHash,
        firstName: demo.firstName,
        lastName: demo.lastName,
        status: 'ACTIVE',
        platformRole: 'NONE',
      },
    });
    if (demo.role === COMPANY_ADMIN_ROLE) {
      adminUserId = user.id;
    }
    const membership = await prisma.tenantUser.upsert({
      where: { tenantId_userId: { tenantId: tenant.id, userId: user.id } },
      update: { status: 'ACTIVE', joinedAt: new Date() },
      create: {
        tenantId: tenant.id,
        userId: user.id,
        status: 'ACTIVE',
        joinedAt: new Date(),
      },
    });
    const roleId = demo.role === COMPANY_ADMIN_ROLE ? adminRole.id : memberRole.id;
    const existingRole = await prisma.userRole.findFirst({
      where: { tenantUserId: membership.id, roleId },
    });
    if (!existingRole) {
      await prisma.userRole.create({
        data: { tenantId: tenant.id, tenantUserId: membership.id, roleId },
      });
    }
  }

  if (!adminUserId) {
    throw new Error('Demo admin user was not created.');
  }

  // Demo roles for a second person, since whoever raises a PO, GRN, invoice or payment may not approve it.
  const demoRole = async (code: string, name: string, permissions: readonly string[], email: string) => {
    const role = await prisma.role.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code } },
      update: { name, status: 'ACTIVE' },
      create: { tenantId: tenant.id, code, name, status: 'ACTIVE', isSystem: false },
    });
    for (const permissionCode of permissions) {
      const permissionId = permissionIds.get(permissionCode);
      if (permissionId) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId } },
          update: {},
          create: { tenantId: tenant.id, roleId: role.id, permissionId },
        });
      }
    }
    const user = await prisma.user.findUnique({ where: { email } });
    const membership = user ? await prisma.tenantUser.findUnique({ where: { tenantId_userId: { tenantId: tenant.id, userId: user.id } } }) : null;
    if (membership) {
      await prisma.userRole.upsert({
        where: { tenantUserId_roleId: { tenantUserId: membership.id, roleId: role.id } },
        update: {},
        create: { tenantId: tenant.id, tenantUserId: membership.id, roleId: role.id },
      });
    }
  };
  await demoRole('purchase_approver', 'Purchase Approver', [PERMISSIONS.vendorsApprove, PERMISSIONS.poApprove, PERMISSIONS.poApproveDirector, PERMISSIONS.poApproveMd], 'member@sipl.test');
  await demoRole('finance_approver', 'Finance Approver', [PERMISSIONS.grnApprove, PERMISSIONS.invoicesApproveException, PERMISSIONS.paymentsApprove], 'member@sipl.test');
  await demoRole('stores_receiver', 'Stores / Receiver', [PERMISSIONS.grnManage], 'engineer@sipl.test');

  // Approved demo vendors so RFQs can be issued straight away.
  for (const vendor of DEMO_VENDORS) {
    const existing = await prisma.vendor.findFirst({ where: { tenantId: tenant.id, legalNameKey: textKey(vendor.legalName) } });
    if (existing) {
      continue;
    }
    const sequence = await prisma.documentSequence.upsert({
      where: { tenantId_kind_sequenceYear: { tenantId: tenant.id, kind: 'VENDOR', sequenceYear: 0 } },
      update: { lastNumber: { increment: 1 } },
      create: { tenantId: tenant.id, kind: 'VENDOR', sequenceYear: 0, lastNumber: 1 },
    });
    const created = await prisma.vendor.create({
      data: {
        ...vendor,
        tenantId: tenant.id,
        code: `VEN-${String(sequence.lastNumber).padStart(4, '0')}`,
        legalNameKey: textKey(vendor.legalName),
        status: 'APPROVED',
        approvalRound: 1,
        submittedById: adminUserId,
        approvedAt: new Date(),
        createdById: adminUserId,
        updatedById: adminUserId,
      },
    });
    await prisma.vendorApproval.createMany({
      data: (['SUBMITTED', 'APPROVED'] as const).map((action) => ({
        tenantId: tenant.id,
        vendorId: created.id,
        round: 1,
        action,
        remarks: 'Loaded from demo seed.',
        actorId: adminUserId,
      })),
    });
  }

  for (const lead of DEMO_LEADS) {
    const existing = await prisma.lead.findFirst({
      where: { tenantId: tenant.id, code: lead.code },
      select: { id: true },
    });
    if (existing) {
      continue;
    }
    await prisma.lead.create({
      data: {
        tenantId: tenant.id,
        code: lead.code,
        title: lead.title,
        source: lead.source,
        leadDate: day('2026-11-20'),
        ownerUserId: adminUserId,
        status: lead.status,
        companyName: lead.companyName,
        companyNameKey: keyOf(lead.companyName),
        contactPerson: lead.contactPerson,
        designation: lead.designation,
        email: lead.email,
        emailKey: lead.email,
        mobile: lead.mobile,
        mobileKey: lead.mobile,
        projectName: lead.projectName,
        projectNameKey: keyOf(lead.projectName),
        projectLocation: lead.projectLocation,
        city: lead.city,
        state: lead.state,
        projectType: lead.projectType,
        interiorScope: lead.interiorScope,
        mepScope: lead.mepScope,
        hvacScope: lead.hvacScope,
        expectedValue: lead.expectedValue,
        scopeDescription: `${lead.interiorScope}. ${lead.mepScope}. ${lead.hvacScope}.`,
        expectedClosureDate: day('2026-12-31'),
        nextFollowUpDate: lead.nextFollowUpDate ? day(lead.nextFollowUpDate) : null,
        remarks: lead.remarks,
        createdById: adminUserId,
        updatedById: adminUserId,
        statusEvents: {
          create: {
            fromStatus: null,
            toStatus: lead.status,
            remarks: 'Loaded from demo seed.',
            changedById: adminUserId,
          },
        },
      },
    });
  }

  // ---------- HR demo data (Phase 7): masters, sites, leave types, holidays and linked employees ----------
  const hrMaster = async (kind: 'DEPARTMENT' | 'DESIGNATION', name: string) =>
    prisma.hrMaster.upsert({
      where: { tenantId_kind_nameKey: { tenantId: tenant.id, kind, nameKey: name.toLowerCase() } },
      update: {},
      create: { tenantId: tenant.id, kind, name, nameKey: name.toLowerCase() },
    });
  const departments = {
    management: await hrMaster('DEPARTMENT', 'Management'),
    projects: await hrMaster('DEPARTMENT', 'Projects'),
    hr: await hrMaster('DEPARTMENT', 'Human Resources'),
  };
  const designations = {
    director: await hrMaster('DESIGNATION', 'Director'),
    manager: await hrMaster('DESIGNATION', 'Project Manager'),
    engineer: await hrMaster('DESIGNATION', 'Site Engineer'),
    hr: await hrMaster('DESIGNATION', 'HR Executive'),
  };
  const demoProject = await prisma.project.findFirst({ where: { tenantId: tenant.id, code: 'SIPL-PRJ-2026-0001' } });
  const site = async (code: string, data: { name: string; address: string; latitude: number; longitude: number; radiusM: number; projectId?: string | null }) =>
    prisma.workSite.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code } },
      update: {},
      create: { tenantId: tenant.id, code, ...data },
    });
  const headOffice = await site('HO', { name: 'Head office, Guindy', address: 'Guindy, Chennai', latitude: 13.0067, longitude: 80.2206, radiusM: 200 });
  const banquetSite = await site('PRJ-0001', {
    name: 'Harbour Grand Banquet site',
    address: 'Harbour Grand, Chennai',
    latitude: 13.0827,
    longitude: 80.2707,
    radiusM: 300,
    projectId: demoProject?.id ?? null,
  });
  for (const type of [
    { code: 'CL', name: 'Casual leave', annualDays: 12, paid: true, allowHalfDay: true },
    { code: 'SL', name: 'Sick leave', annualDays: 12, paid: true, allowHalfDay: true },
    { code: 'EL', name: 'Earned leave', annualDays: 15, paid: true, allowHalfDay: false },
    { code: 'LOP', name: 'Loss of pay', annualDays: 0, paid: false, allowHalfDay: true },
  ]) {
    await prisma.leaveType.upsert({ where: { tenantId_code: { tenantId: tenant.id, code: type.code } }, update: {}, create: { tenantId: tenant.id, ...type } });
  }
  for (const holiday of [
    { date: '2026-12-25', name: 'Christmas' },
    { date: '2027-01-01', name: 'New Year' },
    { date: '2027-01-15', name: 'Pongal' },
    { date: '2027-01-26', name: 'Republic Day' },
  ]) {
    await prisma.holiday.upsert({ where: { tenantId_date: { tenantId: tenant.id, date: day(holiday.date) } }, update: {}, create: { tenantId: tenant.id, date: day(holiday.date), name: holiday.name } });
  }
  const userIdOf = async (email: string) => (await prisma.user.findUnique({ where: { email } }))?.id ?? null;
  const employee = async (input: { email: string | null; firstName: string; lastName: string; departmentId: string; designationId: string; managerId: string | null; joiningDate: string; employmentType?: 'PERMANENT' | 'CONTRACT' }) => {
    const userId = input.email ? await userIdOf(input.email) : null;
    const existing = userId
      ? await prisma.employee.findFirst({ where: { tenantId: tenant.id, userId } })
      : await prisma.employee.findFirst({ where: { tenantId: tenant.id, firstName: input.firstName, lastName: input.lastName } });
    if (existing) {
      return existing;
    }
    const sequence = await prisma.documentSequence.upsert({
      where: { tenantId_kind_sequenceYear: { tenantId: tenant.id, kind: 'EMPLOYEE', sequenceYear: 0 } },
      update: { lastNumber: { increment: 1 } },
      create: { tenantId: tenant.id, kind: 'EMPLOYEE', sequenceYear: 0, lastNumber: 1 },
    });
    const created = await prisma.employee.create({
      data: {
        tenantId: tenant.id,
        code: `EMP-${String(sequence.lastNumber).padStart(4, '0')}`,
        userId,
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        joiningDate: day(input.joiningDate),
        employmentType: input.employmentType ?? 'PERMANENT',
        departmentId: input.departmentId,
        designationId: input.designationId,
        managerId: input.managerId,
        createdById: adminUserId,
      },
    });
    await prisma.employeeEvent.create({
      data: { tenantId: tenant.id, employeeId: created.id, type: 'ONBOARDED', effectiveDate: day(input.joiningDate), details: 'Loaded from demo seed.', actorUserId: adminUserId },
    });
    return created;
  };
  const adminEmployee = await employee({ email: 'admin@sipl.test', firstName: 'SIPL', lastName: 'Admin', departmentId: departments.management.id, designationId: designations.director.id, managerId: null, joiningDate: '2024-04-01' });
  const memberEmployee = await employee({ email: 'member@sipl.test', firstName: 'SIPL', lastName: 'Member', departmentId: departments.projects.id, designationId: designations.manager.id, managerId: adminEmployee.id, joiningDate: '2025-01-06' });
  const engineerEmployee = await employee({ email: 'engineer@sipl.test', firstName: 'Site', lastName: 'Engineer', departmentId: departments.projects.id, designationId: designations.engineer.id, managerId: memberEmployee.id, joiningDate: '2025-06-02' });
  const labourEmployee = await employee({ email: null, firstName: 'Ravi', lastName: 'Kumar', departmentId: departments.projects.id, designationId: designations.engineer.id, managerId: memberEmployee.id, joiningDate: '2026-11-03', employmentType: 'CONTRACT' });
  const assign = async (employeeId: string, siteId: string, validFrom: string) => {
    const existing = await prisma.siteAssignment.findFirst({ where: { tenantId: tenant.id, employeeId, siteId } });
    if (!existing) {
      await prisma.siteAssignment.create({
        data: { tenantId: tenant.id, employeeId, siteId, validFrom: day(validFrom), status: 'ACTIVE', requestedById: adminUserId, decidedById: adminUserId, decidedAt: new Date() },
      });
    }
  };
  await assign(adminEmployee.id, headOffice.id, '2024-04-01');
  await assign(memberEmployee.id, headOffice.id, '2025-01-06');
  await assign(memberEmployee.id, banquetSite.id, '2026-11-01');
  await assign(engineerEmployee.id, banquetSite.id, '2026-11-01');
  await assign(labourEmployee.id, banquetSite.id, '2026-11-03');
  await demoRole('hr_manager', 'HR Manager', [PERMISSIONS.hrRead, PERMISSIONS.hrManage, PERMISSIONS.hrAttendance, PERMISSIONS.leaveApprove], 'member@sipl.test');

  const sequence = await prisma.leadSequence.findUnique({
    where: { tenantId_sequenceYear: { tenantId: tenant.id, sequenceYear: 2026 } },
  });
  if (!sequence) {
    await prisma.leadSequence.create({
      data: { tenantId: tenant.id, sequenceYear: 2026, lastNumber: DEMO_LEADS.length },
    });
  } else if (sequence.lastNumber < DEMO_LEADS.length) {
    await prisma.leadSequence.update({
      where: { id: sequence.id },
      data: { lastNumber: DEMO_LEADS.length },
    });
  }

  console.log('Demo company:', DEMO_COMPANY.name, `(${DEMO_COMPANY.code})`);
  for (const demo of DEMO_USERS) {
    console.log(`Login: ${demo.email} / ${demo.password} (${demo.role})`);
  }
  console.log(`Leads ready: ${DEMO_LEADS.length}`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
