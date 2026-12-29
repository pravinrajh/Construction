import type { Request } from 'express';
import { PERMISSIONS } from '../constants/security.js';

export type Held = (...codes: string[]) => boolean;

/** Whether the signed-in person holds any of the permissions in the active company. */
export function heldBy(request: Request): Held {
  const superAdmin = request.auth?.user.platformRole === 'SUPER_ADMIN';
  const permissions = request.tenant?.permissions ?? [];
  return (...codes) => superAdmin || codes.some((code) => permissions.includes(code));
}

/** Access to deliveries, invoices and payments, as the Stores and Accounts pages use it. */
export function receiptsActorOf(request: Request) {
  const held = heldBy(request);
  return {
    userId: request.auth!.user.id,
    grnManage: held(PERMISSIONS.grnManage),
    grnApprove: held(PERMISSIONS.grnApprove),
    invoicesManage: held(PERMISSIONS.invoicesManage),
    invoicesVerify: held(PERMISSIONS.invoicesVerify),
    invoicesException: held(PERMISSIONS.invoicesApproveException),
    paymentsManage: held(PERMISSIONS.paymentsManage),
    paymentsApprove: held(PERMISSIONS.paymentsApprove),
    procurement: held(PERMISSIONS.procurementManage),
    readAll: held(PERMISSIONS.indentsReadAll, PERMISSIONS.projectsReadAll),
  };
}

/** Purchase team, PO approvers and readers. */
export function procurementActorOf(request: Request) {
  const held = heldBy(request);
  return {
    userId: request.auth!.user.id,
    manage: held(PERMISSIONS.procurementManage),
    approver: held(PERMISSIONS.poApprove),
    director: held(PERMISSIONS.poApproveDirector),
    md: held(PERMISSIONS.poApproveMd),
    readAll: held(PERMISSIONS.indentsReadAll) || held(PERMISSIONS.projectsReadAll),
  };
}

/** HR staff, leave approvers and the employee themself. */
export function hrActorOf(request: Request) {
  const held = heldBy(request);
  return {
    userId: request.auth!.user.id,
    hrRead: held(PERMISSIONS.hrRead),
    hrManage: held(PERMISSIONS.hrManage),
    hrAttendance: held(PERMISSIONS.hrAttendance),
    leaveApprove: held(PERMISSIONS.leaveApprove),
  };
}

/** The same rules as the module pages: a report never shows more than the person can already open. */
export function reportActorOf(request: Request) {
  const held = heldBy(request);
  const readAll = held(PERMISSIONS.indentsReadAll, PERMISSIONS.projectsReadAll);
  const procurement = held(PERMISSIONS.procurementManage);
  const accounts = held(PERMISSIONS.invoicesManage, PERMISSIONS.invoicesVerify, PERMISSIONS.invoicesApproveException, PERMISSIONS.paymentsManage, PERMISSIONS.paymentsApprove);
  const storesAll = readAll || procurement || accounts || held(PERMISSIONS.grnApprove);
  return {
    userId: request.auth!.user.id,
    leads: held(PERMISSIONS.leadsRead),
    tenders: held(PERMISSIONS.tendersRead),
    readAll,
    procurement: procurement || held(PERMISSIONS.poApprove, PERMISSIONS.poApproveDirector, PERMISSIONS.poApproveMd),
    stores: storesAll || held(PERMISSIONS.grnManage),
    storesAll,
    accounts,
    hr: held(PERMISSIONS.hrRead, PERMISSIONS.hrManage, PERMISSIONS.hrAttendance),
  };
}

export const tenantOf = (request: Request): string => request.tenant!.tenantId;
