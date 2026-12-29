import { IMPLEMENTED_PERMISSIONS, PLATFORM_ROLE_SUPER_ADMIN } from '@sipl/shared';
import { useAppSelector } from '@/app/store/hooks';

export function usePermission(permission: string): boolean {
  const permissions = useAppSelector((state) => state.user.permissions);
  const platformRole = useAppSelector((state) => state.auth.user?.platformRole);
  return platformRole === PLATFORM_ROLE_SUPER_ADMIN || permissions.includes(permission);
}

export function useCanReadLeads(): boolean {
  return usePermission(IMPLEMENTED_PERMISSIONS.leadsRead);
}

export function useLeadAccess() {
  const permissions = useAppSelector((state) => state.user.permissions);
  const platformRole = useAppSelector((state) => state.auth.user?.platformRole);
  const allowed = (permission: string) => platformRole === PLATFORM_ROLE_SUPER_ADMIN || permissions.includes(permission);
  return {
    read: allowed(IMPLEMENTED_PERMISSIONS.leadsRead),
    create: allowed(IMPLEMENTED_PERMISSIONS.leadsCreate),
    update: allowed(IMPLEMENTED_PERMISSIONS.leadsUpdate),
    status: allowed(IMPLEMENTED_PERMISSIONS.leadsStatus),
    archive: allowed(IMPLEMENTED_PERMISSIONS.leadsArchive),
    any: permissions.some((permission) => permission.startsWith('leads.')) || platformRole === PLATFORM_ROLE_SUPER_ADMIN,
  };
}

/** Business Development phase 1 permissions: opportunities, tenders and quotations. */
export function useBdAccess() {
  const permissions = useAppSelector((state) => state.user.permissions);
  const platformRole = useAppSelector((state) => state.auth.user?.platformRole);
  const allowed = (permission: string) => platformRole === PLATFORM_ROLE_SUPER_ADMIN || permissions.includes(permission);
  return {
    opportunitiesRead: allowed(IMPLEMENTED_PERMISSIONS.opportunitiesRead),
    opportunitiesManage: allowed(IMPLEMENTED_PERMISSIONS.opportunitiesManage),
    tendersRead: allowed(IMPLEMENTED_PERMISSIONS.tendersRead),
    tendersManage: allowed(IMPLEMENTED_PERMISSIONS.tendersManage),
    tendersOutcome: allowed(IMPLEMENTED_PERMISSIONS.tendersOutcome),
  };
}

/** Project permissions held at company level. Team members also see projects they are assigned to. */
export function useProjectAccess() {
  const permissions = useAppSelector((state) => state.user.permissions);
  const platformRole = useAppSelector((state) => state.auth.user?.platformRole);
  const allowed = (permission: string) => platformRole === PLATFORM_ROLE_SUPER_ADMIN || permissions.includes(permission);
  return {
    readAll: allowed(IMPLEMENTED_PERMISSIONS.projectsReadAll),
    manage: allowed(IMPLEMENTED_PERMISSIONS.projectsManage),
  };
}

/** Material and vendor master permissions. The material catalogue itself is readable by everyone. */
export function useMasterAccess() {
  const permissions = useAppSelector((state) => state.user.permissions);
  const platformRole = useAppSelector((state) => state.auth.user?.platformRole);
  const allowed = (permission: string) => platformRole === PLATFORM_ROLE_SUPER_ADMIN || permissions.includes(permission);
  const vendorsManage = allowed(IMPLEMENTED_PERMISSIONS.vendorsManage);
  const vendorsApprove = allowed(IMPLEMENTED_PERMISSIONS.vendorsApprove);
  return {
    materialsManage: allowed(IMPLEMENTED_PERMISSIONS.materialsManage),
    vendorsRead: allowed(IMPLEMENTED_PERMISSIONS.vendorsRead) || vendorsManage || vendorsApprove,
    vendorsManage,
    vendorsApprove,
    vendorsBank: allowed(IMPLEMENTED_PERMISSIONS.vendorsBank),
  };
}

/** Purchase team and PO approver permissions. Company-wide indent/project readers can view procurement too. */
export function useProcurementAccess() {
  const permissions = useAppSelector((state) => state.user.permissions);
  const platformRole = useAppSelector((state) => state.auth.user?.platformRole);
  const allowed = (permission: string) => platformRole === PLATFORM_ROLE_SUPER_ADMIN || permissions.includes(permission);
  const manage = allowed(IMPLEMENTED_PERMISSIONS.procurementManage);
  const approve = allowed(IMPLEMENTED_PERMISSIONS.poApprove) || allowed(IMPLEMENTED_PERMISSIONS.poApproveDirector) || allowed(IMPLEMENTED_PERMISSIONS.poApproveMd);
  return {
    manage,
    approve,
    read: manage || approve || allowed(IMPLEMENTED_PERMISSIONS.indentsReadAll) || allowed(IMPLEMENTED_PERMISSIONS.projectsReadAll),
  };
}

/** Stores / site users who record deliveries, GRN approvers, and anyone who reads procurement or accounts. */
export function useStoresAccess() {
  const permissions = useAppSelector((state) => state.user.permissions);
  const platformRole = useAppSelector((state) => state.auth.user?.platformRole);
  const allowed = (permission: string) => platformRole === PLATFORM_ROLE_SUPER_ADMIN || permissions.includes(permission);
  const manage = allowed(IMPLEMENTED_PERMISSIONS.grnManage);
  const approve = allowed(IMPLEMENTED_PERMISSIONS.grnApprove);
  const accounts = useAccountsAccess();
  return {
    manage,
    approve,
    read: manage || approve || accounts.read || allowed(IMPLEMENTED_PERMISSIONS.procurementManage),
  };
}

/** Accounts: invoices, matching and payments. */
export function useAccountsAccess() {
  const permissions = useAppSelector((state) => state.user.permissions);
  const platformRole = useAppSelector((state) => state.auth.user?.platformRole);
  const allowed = (permission: string) => platformRole === PLATFORM_ROLE_SUPER_ADMIN || permissions.includes(permission);
  const invoicesManage = allowed(IMPLEMENTED_PERMISSIONS.invoicesManage);
  const invoicesVerify = allowed(IMPLEMENTED_PERMISSIONS.invoicesVerify);
  const invoicesException = allowed(IMPLEMENTED_PERMISSIONS.invoicesApproveException);
  const paymentsManage = allowed(IMPLEMENTED_PERMISSIONS.paymentsManage);
  const paymentsApprove = allowed(IMPLEMENTED_PERMISSIONS.paymentsApprove);
  const readAll = allowed(IMPLEMENTED_PERMISSIONS.indentsReadAll) || allowed(IMPLEMENTED_PERMISSIONS.projectsReadAll);
  return {
    invoicesManage,
    invoicesVerify,
    invoicesException,
    paymentsManage,
    paymentsApprove,
    read: invoicesManage || invoicesVerify || invoicesException || paymentsManage || paymentsApprove || readAll,
  };
}

/** HR: directory and dashboard (hr.read), employees and masters (hr.manage), attendance review, leave approval. */
export function useHrAccess() {
  const permissions = useAppSelector((state) => state.user.permissions);
  const platformRole = useAppSelector((state) => state.auth.user?.platformRole);
  const allowed = (permission: string) => platformRole === PLATFORM_ROLE_SUPER_ADMIN || permissions.includes(permission);
  const manage = allowed(IMPLEMENTED_PERMISSIONS.hrManage);
  const attendance = allowed(IMPLEMENTED_PERMISSIONS.hrAttendance);
  const leave = allowed(IMPLEMENTED_PERMISSIONS.leaveApprove);
  return { manage, attendance, leave, read: manage || attendance || leave || allowed(IMPLEMENTED_PERMISSIONS.hrRead) };
}

/** Payroll: preparing it and approving it are separate rights. */
export function usePayrollAccess() {
  const manage = usePermission(IMPLEMENTED_PERMISSIONS.payrollManage);
  const approve = usePermission(IMPLEMENTED_PERMISSIONS.payrollApprove);
  return { manage, approve, read: manage || approve };
}

/** Vouchers for the accounting system. */
export function useAccountingAccess() {
  const send = usePermission(IMPLEMENTED_PERMISSIONS.accountingExport);
  const verify = usePermission(IMPLEMENTED_PERMISSIONS.invoicesVerify);
  const pay = usePermission(IMPLEMENTED_PERMISSIONS.paymentsManage);
  return { read: send || verify || pay };
}
