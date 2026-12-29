import { env } from '../../config/env/index.js';
import { tallyPrimeAdapter } from './tally-prime.js';
import type { AccountingAdapter } from './types.js';

export const ACCOUNTING_SETTINGS = {
  adapter: 'accounting_adapter',
  company: 'tally_company',
  purchase: 'tally_purchase_ledger',
  purchaseByCode: 'tally_purchase_by_code',
  freight: 'tally_freight_ledger',
  otherCharges: 'tally_other_charges_ledger',
  gst: 'tally_gst_ledger',
  igst: 'tally_igst_ledger',
  cgst: 'tally_cgst_ledger',
  sgst: 'tally_sgst_ledger',
  stateCode: 'tally_state_code',
  bank: 'tally_bank_ledger',
  cash: 'tally_cash_ledger',
  creditorGroup: 'tally_creditor_group',
} as const;

export const ACCOUNTING_DEFAULTS: Record<keyof typeof ACCOUNTING_SETTINGS, string> = {
  adapter: 'TALLY_PRIME',
  company: '',
  purchase: 'Purchases',
  purchaseByCode: 'false',
  freight: 'Freight Inward',
  otherCharges: 'Other Purchase Charges',
  gst: 'Input GST',
  igst: 'Input IGST',
  cgst: 'Input CGST',
  sgst: 'Input SGST',
  stateCode: '',
  bank: 'Bank Account',
  cash: 'Cash',
  creditorGroup: 'Sundry Creditors',
};

let urlOverride: string | undefined;
/** Tests point this at a stand-in for Tally. */
export function useTallyUrl(url: string | undefined): void {
  urlOverride = url;
}

/** The adapter a company has chosen, or null when it has switched accounting export off. */
export function accountingAdapter(settings: Record<string, string>): AccountingAdapter | null {
  const value = (key: keyof typeof ACCOUNTING_SETTINGS) => settings[ACCOUNTING_SETTINGS[key]] ?? ACCOUNTING_DEFAULTS[key];
  if (value('adapter') !== 'TALLY_PRIME') {
    return null;
  }
  return tallyPrimeAdapter(
    {
      company: value('company'), purchase: value('purchase'), purchaseByCode: value('purchaseByCode') === 'true', freight: value('freight'), otherCharges: value('otherCharges'),
      gst: value('gst'), igst: value('igst'), cgst: value('cgst'), sgst: value('sgst'), stateCode: value('stateCode'), bank: value('bank'), cash: value('cash'), creditorGroup: value('creditorGroup'),
    },
    urlOverride ?? env.TALLY_URL,
  );
}
