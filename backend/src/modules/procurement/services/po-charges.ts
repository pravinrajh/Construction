import type { DataStore } from '../../../shared/types/data-store.js';
import type { PoChargeRecord, PoChargeType } from '../../../shared/types/office.js';
import { compareMoney, normalizeMoney, sumMoney } from '../../../shared/utils/decimal.js';

/**
 * Additional charges on a purchase order, one line per charge (BRD 7).
 * The PO keeps two totals from them: freight (transport) and other charges (everything else),
 * which invoice matching and reports use.
 */
export type ChargeDraft = { type: PoChargeType; description: string | null; amount: string };

export function chargeTotals(charges: readonly ChargeDraft[]) {
  const sum = (transport: boolean) => sumMoney(charges.filter((charge) => (charge.type === 'TRANSPORT') === transport).map((charge) => charge.amount));
  return { freight: sum(true), otherCharges: sum(false) };
}

/** Lines for a source that only knows the two totals, such as a vendor quotation. */
export function chargesFromTotals(freight: string, otherCharges: string): ChargeDraft[] {
  const lines: ChargeDraft[] = [
    { type: 'TRANSPORT', description: 'Freight', amount: normalizeMoney(freight) },
    { type: 'OTHER', description: 'Other charges', amount: normalizeMoney(otherCharges) },
  ];
  return lines.filter((line) => compareMoney(line.amount, '0') > 0);
}

export async function listCharges(store: DataStore, tenantId: string, poId: string): Promise<PoChargeRecord[]> {
  return (await store.office.poCharges.list(tenantId, { where: { poId } })).sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function replaceCharges(transaction: DataStore, tenantId: string, poId: string, charges: readonly ChargeDraft[]): Promise<void> {
  for (const existing of await transaction.office.poCharges.list(tenantId, { where: { poId } })) {
    await transaction.office.poCharges.remove(tenantId, existing.id);
  }
  for (const [index, charge] of charges.entries()) {
    await transaction.office.poCharges.insert({ tenantId, poId, sortOrder: index + 1, type: charge.type, description: charge.description, amount: normalizeMoney(charge.amount) });
  }
}
