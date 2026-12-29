import { percentOf, subtractMoney } from '../../shared/utils/decimal.js';
import type { AccountingAdapter, AccountingBatch, AccountingVendor, PaymentVoucher, PostResult, PurchaseVoucher } from './types.js';

export type TallyLedgers = {
  company: string;
  purchase: string;
  /** Use the account code entered at invoice verification as the purchase ledger. */
  purchaseByCode: boolean;
  freight: string;
  otherCharges: string;
  gst: string;
  igst: string;
  cgst: string;
  sgst: string;
  /** Two-digit GST state code of the company. Empty: all tax goes to one ledger. */
  stateCode: string;
  bank: string;
  cash: string;
  creditorGroup: string;
};

const xml = (value: string) =>
  value
    // Characters XML 1.0 does not allow.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const day = (iso: string) => iso.replaceAll('-', '');
const isZero = (amount: string) => Number(amount) === 0;

/** Tally signs: a debit is "deemed positive" with a negative amount, a credit the reverse. */
const entry = (ledger: string, side: 'DEBIT' | 'CREDIT', amount: string, inner = '') =>
  `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xml(ledger)}</LEDGERNAME><ISDEEMEDPOSITIVE>${side === 'DEBIT' ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE><AMOUNT>${side === 'DEBIT' ? '-' : ''}${amount}</AMOUNT>${inner}</ALLLEDGERENTRIES.LIST>`;

const bill = (reference: string, type: 'New Ref' | 'Agst Ref', side: 'DEBIT' | 'CREDIT', amount: string) =>
  `<BILLALLOCATIONS.LIST><NAME>${xml(reference)}</NAME><BILLTYPE>${type}</BILLTYPE><AMOUNT>${side === 'DEBIT' ? '-' : ''}${amount}</AMOUNT></BILLALLOCATIONS.LIST>`;

function taxEntries(voucher: PurchaseVoucher, ledgers: TallyLedgers): string {
  if (isZero(voucher.tax)) {
    return '';
  }
  const vendorState = /^\d{2}/.exec(voucher.vendor.gstin ?? '')?.[0];
  if (!ledgers.stateCode || !vendorState) {
    return entry(ledgers.gst, 'DEBIT', voucher.tax);
  }
  if (vendorState !== ledgers.stateCode) {
    return entry(ledgers.igst, 'DEBIT', voucher.tax);
  }
  const half = percentOf(voucher.tax, '50');
  return entry(ledgers.cgst, 'DEBIT', half) + entry(ledgers.sgst, 'DEBIT', subtractMoney(voucher.tax, half));
}

const vendorMaster = (vendor: AccountingVendor, ledgers: TallyLedgers) =>
  `<TALLYMESSAGE xmlns:UDF="TallyUDF"><LEDGER NAME="${xml(vendor.name)}" ACTION="Create"><NAME.LIST><NAME>${xml(vendor.name)}</NAME></NAME.LIST><PARENT>${xml(ledgers.creditorGroup)}</PARENT><ISBILLWISEON>Yes</ISBILLWISEON>${vendor.gstin ? `<PARTYGSTIN>${xml(vendor.gstin)}</PARTYGSTIN>` : ''}${vendor.state ? `<LEDSTATENAME>${xml(vendor.state)}</LEDSTATENAME>` : ''}</LEDGER></TALLYMESSAGE>`;

const voucher = (id: string, type: 'Purchase' | 'Payment', date: string, number: string, reference: string, narration: string, party: string, entries: string) =>
  `<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER REMOTEID="${xml(id)}" VCHTYPE="${type}" ACTION="Create"><DATE>${day(date)}</DATE><EFFECTIVEDATE>${day(date)}</EFFECTIVEDATE><GUID>${xml(id)}</GUID><VOUCHERTYPENAME>${type}</VOUCHERTYPENAME><VOUCHERNUMBER>${xml(number)}</VOUCHERNUMBER><REFERENCE>${xml(reference)}</REFERENCE><PARTYLEDGERNAME>${xml(party)}</PARTYLEDGERNAME><NARRATION>${xml(narration)}</NARRATION>${entries}</VOUCHER></TALLYMESSAGE>`;

const purchaseVoucher = (item: PurchaseVoucher, ledgers: TallyLedgers) =>
  voucher(
    item.id, 'Purchase', item.date, item.code, item.invoiceNo, item.narration, item.vendor.name,
    entry(item.vendor.name, 'CREDIT', item.total, bill(item.invoiceNo, 'New Ref', 'CREDIT', item.total)) +
      entry(ledgers.purchaseByCode && item.accountCode ? item.accountCode : ledgers.purchase, 'DEBIT', item.subtotal) +
      taxEntries(item, ledgers) +
      (isZero(item.freight) ? '' : entry(ledgers.freight, 'DEBIT', item.freight)) +
      (isZero(item.otherCharges) ? '' : entry(ledgers.otherCharges, 'DEBIT', item.otherCharges)),
  );

const paymentVoucher = (item: PaymentVoucher, ledgers: TallyLedgers) =>
  voucher(
    item.id, 'Payment', item.date, item.code, item.reference ?? '', item.narration, item.vendor.name,
    entry(item.vendor.name, 'DEBIT', item.amount, bill(item.invoiceNo, 'Agst Ref', 'DEBIT', item.amount)) + entry(item.cash ? ledgers.cash : item.bank || ledgers.bank, 'CREDIT', item.amount),
  );

const envelope = (report: 'All Masters' | 'Vouchers', company: string, messages: string) =>
  `<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>${report}</REPORTNAME>${company ? `<STATICVARIABLES><SVCURRENTCOMPANY>${xml(company)}</SVCURRENTCOMPANY></STATICVARIABLES>` : ''}</REQUESTDESC><REQUESTDATA>${messages}</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`;

const DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>\n';

/** Reads Tally's import reply: counts of what was created, altered or refused. */
export function readReply(text: string): { ok: boolean; message: string | null } {
  const count = (tag: string) => Number(new RegExp(`<${tag}>\\s*(\\d+)\\s*</${tag}>`, 'i').exec(text)?.[1] ?? 0);
  const error = /<LINEERROR>([\s\S]*?)<\/LINEERROR>/i.exec(text)?.[1]?.trim() ?? null;
  const done = count('CREATED') + count('ALTERED') + count('COMBINED') + count('IGNORED');
  const ok = error === null && count('ERRORS') === 0 && count('EXCEPTIONS') === 0 && done > 0;
  return { ok, message: ok ? null : (error ?? 'TallyPrime did not accept the entry. Check that the company is open and the ledgers exist.').slice(0, 1000) };
}

export function tallyPrimeAdapter(ledgers: TallyLedgers, url: string | undefined): AccountingAdapter {
  const send = async (id: string, body: string): Promise<PostResult> => {
    try {
      const response = await fetch(url!, { method: 'POST', headers: { 'content-type': 'text/xml; charset=utf-8' }, body: DECLARATION + body, signal: AbortSignal.timeout(20_000) });
      const text = await response.text();
      return response.ok ? { id, ...readReply(text) } : { id, ok: false, message: `TallyPrime answered with status ${response.status}.` };
    } catch {
      return { id, ok: false, message: 'TallyPrime could not be reached. Check that it is running and its gateway is on.' };
    }
  };
  return {
    key: 'TALLY_PRIME',
    label: 'TallyPrime',
    canPost: Boolean(url),
    toFile(batch: AccountingBatch) {
      const messages = [...batch.vendors.map((item) => vendorMaster(item, ledgers)), ...batch.purchases.map((item) => purchaseVoucher(item, ledgers)), ...batch.payments.map((item) => paymentVoucher(item, ledgers))].join('\n');
      return { fileName: `tally-${new Date().toISOString().slice(0, 10)}-${batch.id.slice(0, 8)}.xml`, mimeType: 'application/xml', content: DECLARATION + envelope('All Masters', ledgers.company, `\n${messages}\n`) };
    },
    async post(batch: AccountingBatch) {
      if (!url) {
        throw new Error('No TallyPrime connection is configured.');
      }
      const results: PostResult[] = [];
      // One at a time and masters first: a voucher needs its vendor's ledger.
      for (const vendor of batch.vendors) {
        results.push(await send(vendor.id, envelope('All Masters', ledgers.company, vendorMaster(vendor, ledgers))));
      }
      for (const item of batch.purchases) {
        results.push(await send(item.id, envelope('Vouchers', ledgers.company, purchaseVoucher(item, ledgers))));
      }
      for (const item of batch.payments) {
        results.push(await send(item.id, envelope('Vouchers', ledgers.company, paymentVoucher(item, ledgers))));
      }
      return results;
    },
  };
}
