import { reservedPermissions } from '../permissions/codes.js';

export type ModuleStatus = 'complete' | 'web-only' | 'api-only' | 'not-started';

export type ModuleContract = {
  id: string;
  name: string;
  status: ModuleStatus;
  webScreen: string;
  mobileScreen: string;
  api: string;
  actions: readonly string[];
  permissions: readonly string[];
  testingStatus: string;
};

const standardActions = [
  'Create',
  'View',
  'Edit',
  'Delete where permitted',
  'Search',
  'Filter',
  'Sort',
  'Pagination',
  'Form validation',
  'File upload',
  'Document viewing',
  'Approval actions',
  'Status history',
  'Reports',
  'Export and download',
] as const;

const notStarted = 'Not started. No API and no screen on either client.';

function planned(id: string, name: string, webScreen: string, mobileScreen: string): ModuleContract {
  return {
    id,
    name,
    status: 'not-started',
    webScreen,
    mobileScreen,
    api: 'No endpoint. The module will use the existing /api/v1 router.',
    actions: standardActions,
    permissions: reservedPermissions(id),
    testingStatus: notStarted,
  };
}

export const moduleCatalog = [
  {
    id: 'auth',
    name: 'Authentication',
    status: 'complete',
    webScreen: 'frontend/src/modules/auth/pages',
    mobileScreen: 'mobile-app/src/modules/auth/screens',
    api: '/api/v1/auth',
    actions: ['Register', 'Login', 'Refresh', 'Logout', 'Current session', 'Forgot password', 'Reset password'],
    permissions: ['Signed-in user. No company permission.'],
    testingStatus: 'Web API suite passed. Mobile client typechecked against the same endpoints.',
  },
  {
    id: 'saas-admin',
    name: 'SaaS Super Admin',
    status: 'api-only',
    webScreen: 'frontend/src/modules/saas-admin (folder only)',
    mobileScreen: 'mobile-app/src/modules/saas-admin (folder only)',
    api: '/api/v1/saas-admin',
    actions: ['List tenants', 'Change tenant status', 'List users', 'List, create, and update subscription plans'],
    permissions: ['users.platform_role = SUPER_ADMIN'],
    testingStatus: 'API suite checks that a company admin receives 403. No client screen yet.',
  },
  {
    id: 'tenants',
    name: 'Tenant Management',
    status: 'complete',
    webScreen: 'frontend/src/modules/tenants/pages',
    mobileScreen: 'mobile-app/src/modules/tenants/screens',
    api: '/api/v1/tenants and /api/v1/invitations',
    actions: ['Create company', 'List my companies', 'Open one company', 'Update company', 'Switch company', 'Invite', 'Accept invitation', 'Reject invitation'],
    permissions: ['company.read', 'company.update', 'members.invite', 'members.read', 'Active membership required to switch'],
    testingStatus: 'Web API suite passed for registration, multi-company membership, refused switch, and cross-company reads. Mobile uses those endpoints.',
  },
  planned('subscriptions', 'Subscription Management', 'frontend/src/modules/subscriptions', 'mobile-app/src/modules/subscriptions'),
  planned('billing', 'Billing', 'frontend/src/modules/billing', 'mobile-app/src/modules/billing'),
  planned('users', 'User Management', 'frontend/src/modules/users', 'mobile-app/src/modules/users'),
  planned('roles', 'Role Management', 'frontend/src/modules/roles', 'mobile-app/src/modules/roles'),
  planned('permissions', 'Permission Management', 'frontend/src/modules/permissions', 'mobile-app/src/modules/permissions'),
  planned('companies', 'Company Management', 'frontend/src/modules/companies', 'mobile-app/src/modules/companies'),
  planned('employees', 'Employee Management', 'frontend/src/modules/employees', 'mobile-app/src/modules/employees'),
  planned('departments', 'Department Management', 'frontend/src/modules/departments', 'mobile-app/src/modules/departments'),
  planned('sites', 'Site Management', 'frontend/src/modules/sites', 'mobile-app/src/modules/sites'),
  {
    id: 'leads',
    name: 'Lead Management',
    status: 'web-only',
    webScreen: 'frontend/src/modules/leads/pages',
    mobileScreen: 'mobile-app/src/modules/leads (folder only)',
    api: '/api/v1/leads',
    actions: [
      'Create',
      'View',
      'Edit',
      'Archive where permitted',
      'Search',
      'Filter',
      'Sort',
      'Pagination',
      'Duplicate warning',
      'Status history',
      'Document upload',
    ],
    permissions: ['leads.read', 'leads.create', 'leads.update', 'leads.status', 'leads.archive'],
    testingStatus: 'Web API suite covers create, unique codes, duplicates, search, filter, pagination, status, archive, documents, and denied access. The mobile screen is not built.',
  },
  planned('opportunities', 'Opportunity Management', 'frontend/src/modules/opportunities', 'mobile-app/src/modules/opportunities'),
  planned('tenders', 'Tender Management', 'frontend/src/modules/tenders', 'mobile-app/src/modules/tenders'),
  planned('quotations', 'Quotation Management', 'frontend/src/modules/quotations', 'mobile-app/src/modules/quotations'),
  planned('projects', 'Project Management', 'frontend/src/modules/projects', 'mobile-app/src/modules/projects'),
  planned('boq', 'BOQ Management', 'frontend/src/modules/boq', 'mobile-app/src/modules/boq'),
  planned('materials', 'Material Management', 'frontend/src/modules/materials', 'mobile-app/src/modules/materials'),
  planned('vendors', 'Vendor Management', 'frontend/src/modules/vendors', 'mobile-app/src/modules/vendors'),
  planned('indents', 'Indent Management', 'frontend/src/modules/indents', 'mobile-app/src/modules/indents'),
  planned('approvals', 'Approval Management', 'frontend/src/modules/approvals', 'mobile-app/src/modules/approvals'),
  planned('procurement', 'Procurement Management', 'frontend/src/modules/procurement', 'mobile-app/src/modules/procurement'),
  planned('rfq', 'RFQ Management', 'frontend/src/modules/rfq', 'mobile-app/src/modules/rfq'),
  planned('purchase-orders', 'Purchase Order Management', 'frontend/src/modules/purchase-orders', 'mobile-app/src/modules/purchase-orders'),
  planned('grn', 'GRN Management', 'frontend/src/modules/grn', 'mobile-app/src/modules/grn'),
  planned('invoices', 'Invoice Management', 'frontend/src/modules/invoices', 'mobile-app/src/modules/invoices'),
  planned('payments', 'Payment Management', 'frontend/src/modules/payments', 'mobile-app/src/modules/payments'),
  planned('attendance', 'Attendance Management', 'frontend/src/modules/attendance', 'mobile-app/src/modules/attendance'),
  planned('leaves', 'Leave Management', 'frontend/src/modules/leaves', 'mobile-app/src/modules/leaves'),
  planned('payroll', 'Payroll Management', 'frontend/src/modules/payroll', 'mobile-app/src/modules/payroll'),
  planned('notifications', 'Notifications', 'frontend/src/modules/notifications', 'mobile-app/src/modules/notifications'),
  planned('reports', 'Reports and Analytics', 'frontend/src/modules/reports', 'mobile-app/src/modules/reports'),
] as const satisfies readonly ModuleContract[];

export type ModuleId = (typeof moduleCatalog)[number]['id'];

export function moduleById(id: ModuleId): ModuleContract {
  const found = moduleCatalog.find((module) => module.id === id);
  if (!found) {
    throw new Error(`Unknown module ${id}`);
  }
  return found;
}
