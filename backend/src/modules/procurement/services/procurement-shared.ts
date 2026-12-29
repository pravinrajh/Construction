import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { INDENT_SETTINGS, type IndentLineRecord } from '../../../shared/types/indents.js';
import { PO_SETTINGS } from '../../../shared/types/procurement.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { compareQuantity, lineAmount, normalizeMoney, percentOf, subtractQuantity, sumMoney, sumQuantity } from '../../../shared/utils/decimal.js';
import { addDays, localToday } from '../../../shared/utils/people.js';

export type ProcurementActor = {
  userId: string;
  /** procurement.manage: review indents, run RFQs, raise and release POs. */
  manage: boolean;
  /** po.approve */
  approver: boolean;
  /** po.approve_director */
  director: boolean;
  /** po.approve_md */
  md: boolean;
  /** indents.read_all or projects.read_all */
  readAll: boolean;
};

export function ensure(allowed: boolean, message: string): void {
  if (!allowed) {
    throw new AppError(403, 'PERMISSION_DENIED', message);
  }
}

export function ensureReader(actor: ProcurementActor): void {
  ensure(actor.manage || actor.approver || actor.director || actor.md || actor.readAll, 'You do not have access to procurement.');
}

export function ensureManager(actor: ProcurementActor): void {
  ensure(actor.manage, 'Only the purchase team can do this.');
}

// ---------- delegation of authority ----------

export type PoRules = {
  /** POs up to this value need only the purchase approver. */
  approverLimit: number;
  /** POs above this value also need the MD. */
  mdLimit: number;
  /** A rate above the BOQ rate by more than this % adds the Director. */
  rateVariance: number;
};

export const DEFAULT_PO_RULES: PoRules = { approverLimit: 500000, mdLimit: 2500000, rateVariance: 5 };

function setting(value: string | undefined, fallback: number, max: number): number {
  const parsed = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(parsed) && parsed >= 0 && parsed <= max ? parsed : fallback;
}

export async function loadPoRules(store: DataStore, tenantId: string): Promise<PoRules> {
  const settings = (await store.tenants.findById(tenantId))?.settings ?? {};
  const approverLimit = setting(settings[PO_SETTINGS.approverLimit], DEFAULT_PO_RULES.approverLimit, 1e12);
  const mdLimit = setting(settings[PO_SETTINGS.mdLimit], DEFAULT_PO_RULES.mdLimit, 1e12);
  return {
    approverLimit,
    mdLimit: Math.max(mdLimit, approverLimit),
    rateVariance: setting(settings[INDENT_SETTINGS.threshold], DEFAULT_PO_RULES.rateVariance, 1000),
  };
}

export function describePoRules(rules: PoRules): string {
  return `approver=${rules.approverLimit};md=${rules.mdLimit};variance=${rules.rateVariance}`;
}

export function parsePoRules(snapshot: string | null): PoRules {
  if (!snapshot) {
    return DEFAULT_PO_RULES;
  }
  const values = Object.fromEntries(snapshot.split(';').map((pair) => pair.split('=') as [string, string]));
  return {
    approverLimit: Number(values.approver ?? DEFAULT_PO_RULES.approverLimit),
    mdLimit: Number(values.md ?? DEFAULT_PO_RULES.mdLimit),
    rateVariance: Number(values.variance ?? DEFAULT_PO_RULES.rateVariance),
  };
}

// ---------- money ----------

export function priceLine(quantity: string, rate: string, taxPercent: string) {
  const amount = lineAmount(quantity, rate);
  const taxAmount = percentOf(amount, taxPercent);
  return { rate: normalizeMoney(rate), taxPercent: normalizeMoney(taxPercent), amount, taxAmount, total: sumMoney([amount, taxAmount]) };
}

/** Rate over the BOQ rate in %, or null when there is no BOQ rate to compare. */
export function rateVariancePct(rate: string, boqRate: string): number | null {
  const base = Number(boqRate);
  if (!(base > 0)) {
    return null;
  }
  return Math.round(((Number(rate) - base) / base) * 10000) / 100;
}

export function quoteExpiry(quoteDate: string | null, validityDays: number | null): string | null {
  return quoteDate && validityDays !== null ? addDays(quoteDate, validityDays) : null;
}

export function isExpired(expiry: string | null): boolean {
  return expiry !== null && expiry < localToday();
}

// ---------- quantities ----------

/** Quantity already on purchase orders that are not cancelled, per indent line, optionally leaving one PO out. */
export async function orderedQuantities(store: DataStore, tenantId: string, indentLineIds: readonly string[], excludePoId: string | null) {
  const rows = await store.purchaseOrders.orderedLines(tenantId, indentLineIds);
  const totals = new Map<string, string>();
  for (const row of rows) {
    if (row.poId !== excludePoId) {
      totals.set(row.indentLineId, sumQuantity([totals.get(row.indentLineId) ?? '0', row.quantity]));
    }
  }
  return totals;
}

/** Ordered quantity on a PO may not exceed what the indent line approved, after other POs. */
export async function assertWithinIndent(
  store: DataStore,
  tenantId: string,
  lines: ReadonlyArray<{ indentLineId: string; indentId: string; quantity: string; description: string }>,
  excludePoId: string | null,
): Promise<void> {
  const indentLines = new Map<string, IndentLineRecord>(
    (await store.indents.listLines(tenantId, [...new Set(lines.map((line) => line.indentId))])).map((line) => [line.id, line]),
  );
  const ordered = await orderedQuantities(store, tenantId, lines.map((line) => line.indentLineId), excludePoId);
  const requested = new Map<string, string>();
  for (const line of lines) {
    const source = indentLines.get(line.indentLineId);
    if (!source) {
      throw new AppError(409, 'INDENT_LINE_MISSING', `${line.description}: the indent line no longer exists.`);
    }
    const onThis = sumQuantity([requested.get(line.indentLineId) ?? '0', line.quantity]);
    requested.set(line.indentLineId, onThis);
    const already = ordered.get(line.indentLineId) ?? '0.000';
    if (compareQuantity(sumQuantity([already, onThis]), source.quantity) > 0) {
      const left = subtractQuantity(source.quantity, already);
      throw new AppError(
        409,
        'QUANTITY_EXCEEDS_INDENT',
        `${line.description}: only ${Number(left)} ${source.uom} is left to order against the approved indent (${Number(source.quantity)} approved, ${Number(already)} already ordered).`,
      );
    }
  }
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
