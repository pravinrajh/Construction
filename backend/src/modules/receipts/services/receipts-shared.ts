import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { isActiveAssignment } from '../../../shared/types/projects.js';
import type { PoLineRecord, PurchaseOrderRecord } from '../../../shared/types/procurement.js';
import { RECEIPT_SETTINGS, type ReceivedLine } from '../../../shared/types/receipts.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { sumQuantity } from '../../../shared/utils/decimal.js';
import { localToday } from '../../../shared/utils/people.js';
import { displayCode } from '../../procurement/services/po.service.js';

export type ReceiptsActor = {
  userId: string;
  /** grn.manage: record deliveries. */
  grnManage: boolean;
  /** grn.approve: approve GRNs with discrepancies. */
  grnApprove: boolean;
  /** invoices.manage: register supplier invoices. */
  invoicesManage: boolean;
  /** invoices.verify: verify, hold and reject invoices. */
  invoicesVerify: boolean;
  /** invoices.approve_exception: clear a PO-GRN-invoice mismatch. */
  invoicesException: boolean;
  /** payments.manage: request payments and record them as paid. */
  paymentsManage: boolean;
  /** payments.approve */
  paymentsApprove: boolean;
  /** procurement.manage */
  procurement: boolean;
  /** indents.read_all or projects.read_all */
  readAll: boolean;
};

export function ensure(allowed: boolean, message: string): void {
  if (!allowed) {
    throw new AppError(403, 'PERMISSION_DENIED', message);
  }
}

export function isAccounts(actor: ReceiptsActor): boolean {
  return actor.invoicesManage || actor.invoicesVerify || actor.invoicesException || actor.paymentsManage || actor.paymentsApprove;
}

export function canReadStores(actor: ReceiptsActor): boolean {
  return actor.grnManage || actor.grnApprove || actor.procurement || actor.readAll || isAccounts(actor);
}

export function ensureStoresReader(actor: ReceiptsActor): void {
  ensure(canReadStores(actor), 'You do not have access to deliveries.');
}

export function ensureAccountsReader(actor: ReceiptsActor): void {
  ensure(isAccounts(actor) || actor.readAll, 'You do not have access to invoices and payments.');
}

/** Site users who only record deliveries see their assigned projects; everyone else sees all. */
export async function visibleProjectIds(store: DataStore, tenantId: string, actor: ReceiptsActor): Promise<string[] | null> {
  if (actor.readAll || actor.procurement || actor.grnApprove || isAccounts(actor)) {
    return null;
  }
  const today = localToday();
  const open = await store.projectTeam.listOpenForUser(tenantId, actor.userId);
  return [...new Set(open.filter((member) => isActiveAssignment(member, today)).map((member) => member.projectId))];
}

export async function ensureProjectVisible(store: DataStore, tenantId: string, actor: ReceiptsActor, projectId: string): Promise<void> {
  const visible = await visibleProjectIds(store, tenantId, actor);
  if (visible && !visible.includes(projectId)) {
    throw new AppError(404, 'NOT_FOUND', 'That record was not found.');
  }
}

// ---------- settings ----------

export type ReceiptRules = {
  overReceiptTolerance: number;
  rateTolerance: number;
  invoiceMultipleGrns: boolean;
  grnMultipleInvoices: boolean;
  creditDays: number;
};

export const DEFAULT_RECEIPT_RULES: ReceiptRules = {
  overReceiptTolerance: 0,
  rateTolerance: 0,
  invoiceMultipleGrns: true,
  grnMultipleInvoices: true,
  creditDays: 30,
};

function numberSetting(value: string | undefined, fallback: number, max: number): number {
  const parsed = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(parsed) && parsed >= 0 && parsed <= max ? parsed : fallback;
}

function flagSetting(value: string | undefined, fallback: boolean): boolean {
  return value === 'true' ? true : value === 'false' ? false : fallback;
}

export async function loadReceiptRules(store: DataStore, tenantId: string): Promise<ReceiptRules> {
  const settings = (await store.tenants.findById(tenantId))?.settings ?? {};
  return {
    overReceiptTolerance: numberSetting(settings[RECEIPT_SETTINGS.overReceiptTolerance], DEFAULT_RECEIPT_RULES.overReceiptTolerance, 100),
    rateTolerance: numberSetting(settings[RECEIPT_SETTINGS.invoiceRateTolerance], DEFAULT_RECEIPT_RULES.rateTolerance, 100),
    invoiceMultipleGrns: flagSetting(settings[RECEIPT_SETTINGS.invoiceMultipleGrns], DEFAULT_RECEIPT_RULES.invoiceMultipleGrns),
    grnMultipleInvoices: flagSetting(settings[RECEIPT_SETTINGS.grnMultipleInvoices], DEFAULT_RECEIPT_RULES.grnMultipleInvoices),
    creditDays: Math.round(numberSetting(settings[RECEIPT_SETTINGS.invoiceCreditDays], DEFAULT_RECEIPT_RULES.creditDays, 365)),
  };
}

// ---------- received quantities ----------

export type Received = { accepted: string; received: string; rejected: string; pendingAccepted: string };

/** Accepted / received / rejected per indent line of a PO from approved GRNs, and accepted on GRNs awaiting approval. */
export function receivedByLine(rows: readonly ReceivedLine[], excludeGrnId: string | null = null): Map<string, Received> {
  const totals = new Map<string, Received>();
  for (const row of rows) {
    if (row.grnId === excludeGrnId) {
      continue;
    }
    const key = `${row.poId}:${row.indentLineId}`;
    const current = totals.get(key) ?? { accepted: '0.000', received: '0.000', rejected: '0.000', pendingAccepted: '0.000' };
    if (row.grnStatus === 'APPROVED') {
      current.accepted = sumQuantity([current.accepted, row.acceptedQty]);
      current.received = sumQuantity([current.received, row.receivedQty]);
      current.rejected = sumQuantity([current.rejected, row.rejectedQty]);
    } else {
      current.pendingAccepted = sumQuantity([current.pendingAccepted, row.acceptedQty]);
    }
    totals.set(key, current);
  }
  return totals;
}

export const lineKey = (poId: string, indentLineId: string) => `${poId}:${indentLineId}`;

export function poBrief(po: PurchaseOrderRecord) {
  return { id: po.id, code: po.code, displayCode: displayCode(po), status: po.status };
}

export function poLineByIndentLine(lines: readonly PoLineRecord[]): Map<string, PoLineRecord> {
  return new Map(lines.map((line) => [line.indentLineId, line]));
}

export async function vendorBriefs(store: DataStore, tenantId: string, vendorIds: readonly string[]) {
  const vendors = await Promise.all([...new Set(vendorIds)].map((vendorId) => store.vendors.findById(tenantId, vendorId)));
  return new Map(
    vendors.flatMap((vendor) => (vendor ? [[vendor.id, { id: vendor.id, code: vendor.code, name: vendor.tradeName ?? vendor.legalName, gstin: vendor.gstin }] as const] : [])),
  );
}

export async function projectBriefs(store: DataStore, tenantId: string, projectIds: readonly string[]) {
  const projects = await store.projects.findManyByIds(tenantId, [...new Set(projectIds)]);
  return new Map(projects.map((project) => [project.id, { id: project.id, code: project.code, name: project.name }]));
}

export function auditWrite(
  transaction: DataStore,
  input: { tenantId: string; actorUserId: string; action: string; entityType: string; entityId: string; code: string; meta: RequestMeta; extra?: Record<string, string> },
) {
  return transaction.audit.write({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    metadata: { code: input.code, ...(input.extra ?? {}) },
    meta: input.meta,
  });
}

/** Loads every row of a paged store list. Used for summaries; volumes per company are modest. */
export async function loadAll<T>(fetch: (page: number, pageSize: number) => Promise<{ items: T[]; total: number }>): Promise<T[]> {
  const pageSize = 500;
  const rows: T[] = [];
  for (let page = 1; ; page += 1) {
    const result = await fetch(page, pageSize);
    rows.push(...result.items);
    if (rows.length >= result.total || result.items.length === 0) {
      return rows;
    }
  }
}
