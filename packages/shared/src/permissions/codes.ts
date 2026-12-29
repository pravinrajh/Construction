export const PLATFORM_ROLE_SUPER_ADMIN = 'SUPER_ADMIN';
export const COMPANY_ADMIN_ROLE = 'company_admin';
export const MEMBER_ROLE = 'member';

export const IMPLEMENTED_PERMISSIONS = {
  companyRead: 'company.read',
  companyUpdate: 'company.update',
  membersInvite: 'members.invite',
  membersRead: 'members.read',
  leadsRead: 'leads.read',
  leadsCreate: 'leads.create',
  leadsUpdate: 'leads.update',
  leadsStatus: 'leads.status',
  leadsArchive: 'leads.archive',
  opportunitiesRead: 'opportunities.read',
  opportunitiesManage: 'opportunities.manage',
  tendersRead: 'tenders.read',
  tendersManage: 'tenders.manage',
  tendersOutcome: 'tenders.outcome',
  projectsReadAll: 'projects.read_all',
  projectsManage: 'projects.manage',
  materialsManage: 'materials.manage',
  vendorsRead: 'vendors.read',
  vendorsManage: 'vendors.manage',
  vendorsApprove: 'vendors.approve',
  vendorsBank: 'vendors.bank',
  indentsReadAll: 'indents.read_all',
  indentsApproveDirector: 'indents.approve_director',
  indentsApproveMd: 'indents.approve_md',
  procurementManage: 'procurement.manage',
  poApprove: 'po.approve',
  poApproveDirector: 'po.approve_director',
  poApproveMd: 'po.approve_md',
  grnManage: 'grn.manage',
  grnApprove: 'grn.approve',
  invoicesManage: 'invoices.manage',
  invoicesVerify: 'invoices.verify',
  invoicesApproveException: 'invoices.approve_exception',
  paymentsManage: 'payments.manage',
  paymentsApprove: 'payments.approve',
  hrRead: 'hr.read',
  hrManage: 'hr.manage',
  hrAttendance: 'hr.attendance',
  leaveApprove: 'leave.approve',
  rolesManage: 'roles.manage',
  auditRead: 'audit.read',
  payrollManage: 'payroll.manage',
  payrollApprove: 'payroll.approve',
  accountingExport: 'accounting.export',
} as const;

const reservedActions = ['read', 'create', 'update', 'delete', 'approve', 'export'] as const;

export function reservedPermissions(moduleId: string): string[] {
  return reservedActions.map((action) => `${moduleId}.${action}`);
}
