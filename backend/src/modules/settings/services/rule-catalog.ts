import { INDENT_SETTINGS } from '../../../shared/types/indents.js';
import { VENDOR_SEPARATION_SETTING } from '../../../shared/types/masters.js';
import { PO_SETTINGS } from '../../../shared/types/procurement.js';
import { SETUP_APPROVAL_SETTING } from '../../../shared/types/projects.js';
import { RECEIPT_SETTINGS } from '../../../shared/types/receipts.js';
import { DEFAULT_NUMBERING, DEFAULT_SLA, NUMBERING_SETTINGS, parseDays, PREFIX_PATTERN, SLA_SETTINGS, TIME_PATTERN } from '../../../shared/utils/company-settings.js';
import { ACCOUNTING_DEFAULTS, ACCOUNTING_SETTINGS } from '../../../services/accounting-adapter/index.js';
import { DEFAULT_PAYROLL_RULES, PAYROLL_SETTINGS } from '../../payroll/services/payroll-calc.js';
import { DEFAULT_RULES } from '../../indents/services/indent-rules.js';
import { DEFAULT_PO_RULES } from '../../procurement/services/procurement-shared.js';
import { DEFAULT_RECEIPT_RULES } from '../../receipts/services/receipts-shared.js';

/** Every company rule an administrator can change. Defaults come from the modules that use them. */
export type RuleField = {
  key: string;
  label: string;
  help: string;
  default: string;
} & (
  | { type: 'number'; min: number; max: number; integer: boolean; unit: '%' | '₹' | 'days' | 'hours' | 'digits' }
  | { type: 'select'; options: { value: string; label: string }[] }
  | { type: 'time' }
  | { type: 'days' }
  | { type: 'prefix' }
  | { type: 'text'; max: number; pattern?: RegExp; required: boolean }
);
export type RuleGroup = { key: 'approvals' | 'accounts' | 'payroll' | 'sla' | 'numbering' | 'accounting'; title: string; description: string; fields: RuleField[] };

const yesNo = (yes: string, no: string) => [
  { value: 'true', label: yes },
  { value: 'false', label: no },
];

const ledger = (key: keyof typeof ACCOUNTING_SETTINGS, label: string, help: string, required = true): RuleField => ({
  key: ACCOUNTING_SETTINGS[key], label, help, default: ACCOUNTING_DEFAULTS[key], type: 'text', max: 100, required,
});

export const RULE_GROUPS: RuleGroup[] = [
  {
    key: 'approvals',
    title: 'Approvals (DOA)',
    description: 'Who approves projects, indents, vendors and purchase orders. A change applies to documents submitted after it; documents already in approval keep their route.',
    fields: [
      {
        key: SETUP_APPROVAL_SETTING,
        label: 'Project setup approval',
        help: 'Approval needed before a new project becomes active.',
        default: 'PM_THEN_PH',
        type: 'select',
        options: [
          { value: 'PM_THEN_PH', label: 'Project Manager, then Project Head' },
          { value: 'PM_ONLY', label: 'Project Manager only' },
          { value: 'NONE', label: 'No approval' },
        ],
      },
      {
        key: INDENT_SETTINGS.threshold,
        label: 'BOQ variance needing Director / MD',
        help: 'Indents above the BOQ by more than this also need Director and MD. PO rates above the BOQ rate by more than this need the Director. The BRD leaves 3% or 5% open.',
        default: String(DEFAULT_RULES.threshold),
        type: 'number', min: 0, max: 100, integer: false, unit: '%',
      },
      {
        key: INDENT_SETTINGS.basis,
        label: 'Variance is measured on',
        help: 'The BRD leaves the calculation basis open.',
        default: DEFAULT_RULES.basis,
        type: 'select',
        options: [
          { value: 'LINE', label: 'Each BOQ line quantity' },
          { value: 'PROJECT', label: 'Total project BOQ value' },
        ],
      },
      {
        key: INDENT_SETTINGS.major,
        label: 'Major exception',
        help: 'Overall material increase that is flagged as a major exception and always needs the Project Head.',
        default: String(DEFAULT_RULES.major),
        type: 'number', min: 0, max: 1000, integer: false, unit: '%',
      },
      {
        key: INDENT_SETTINGS.headApproval,
        label: 'Project Head approves indents',
        help: 'Whether indents within the BOQ also go to the Project Head.',
        default: DEFAULT_RULES.headApproval,
        type: 'select',
        options: [
          { value: 'ALWAYS', label: 'Always' },
          { value: 'EXCEPTION_ONLY', label: 'Only when an indent is flagged' },
        ],
      },
      {
        key: INDENT_SETTINGS.managementOrder,
        label: 'Director and MD',
        help: 'How management approves an indent over the variance limit.',
        default: DEFAULT_RULES.managementOrder,
        type: 'select',
        options: [
          { value: 'SEQUENTIAL', label: 'Both: Director, then MD' },
          { value: 'EITHER', label: 'Either one is enough' },
        ],
      },
      {
        key: PO_SETTINGS.approverLimit,
        label: 'Purchase approver limit',
        help: 'Purchase orders above this value also need the Director.',
        default: String(DEFAULT_PO_RULES.approverLimit),
        type: 'number', min: 0, max: 1_000_000_000, integer: false, unit: '₹',
      },
      {
        key: PO_SETTINGS.mdLimit,
        label: 'Director limit',
        help: 'Purchase orders above this value also need the MD. Must not be below the purchase approver limit.',
        default: String(DEFAULT_PO_RULES.mdLimit),
        type: 'number', min: 0, max: 1_000_000_000, integer: false, unit: '₹',
      },
      {
        key: PO_SETTINGS.direct,
        label: 'Purchase orders without an RFQ',
        help: 'For repeat orders, rate contracts or a single source. A reason is required and the usual approvals apply.',
        default: 'true',
        type: 'select',
        options: yesNo('Allowed, with a reason', 'Not allowed'),
      },
      {
        key: VENDOR_SEPARATION_SETTING,
        label: 'Vendor approval',
        help: 'Whether the person who submits a vendor may also approve it.',
        default: 'ON',
        type: 'select',
        options: [
          { value: 'ON', label: 'A different person must approve' },
          { value: 'OFF', label: 'The same person may approve' },
        ],
      },
    ],
  },
  {
    key: 'accounts',
    title: 'Stores and accounts',
    description: 'Tolerances for deliveries and the PO, GRN and invoice match. An invoice outside these limits goes on hold.',
    fields: [
      {
        key: RECEIPT_SETTINGS.overReceiptTolerance,
        label: 'Over-receipt tolerance',
        help: 'How far the accepted quantity may exceed the PO quantity.',
        default: String(DEFAULT_RECEIPT_RULES.overReceiptTolerance),
        type: 'number', min: 0, max: 100, integer: false, unit: '%',
      },
      {
        key: RECEIPT_SETTINGS.invoiceRateTolerance,
        label: 'Invoice rate tolerance',
        help: 'How far an invoice rate may exceed the PO rate before it is a mismatch.',
        default: String(DEFAULT_RECEIPT_RULES.rateTolerance),
        type: 'number', min: 0, max: 100, integer: false, unit: '%',
      },
      {
        key: RECEIPT_SETTINGS.invoiceMultipleGrns,
        label: 'One invoice for several GRNs',
        help: 'The BRD leaves the allocation rule open.',
        default: String(DEFAULT_RECEIPT_RULES.invoiceMultipleGrns),
        type: 'select',
        options: yesNo('Allowed', 'One GRN per invoice'),
      },
      {
        key: RECEIPT_SETTINGS.grnMultipleInvoices,
        label: 'One GRN across several invoices',
        help: 'Whether a delivery can be billed in parts.',
        default: String(DEFAULT_RECEIPT_RULES.grnMultipleInvoices),
        type: 'select',
        options: yesNo('Allowed', 'One invoice per GRN'),
      },
      {
        key: RECEIPT_SETTINGS.invoiceCreditDays,
        label: 'Default credit period',
        help: 'Days from invoice date to due date when no due date is entered.',
        default: String(DEFAULT_RECEIPT_RULES.creditDays),
        type: 'number', min: 0, max: 365, integer: true, unit: 'days',
      },
    ],
  },
  {
    key: 'payroll',
    title: 'Payroll',
    description: 'How attendance becomes paid days. Earnings and deductions are set up in Payroll. Changes apply to payroll that is still a draft.',
    fields: [
      {
        key: PAYROLL_SETTINGS.basis,
        label: 'Value of one day',
        help: 'Monthly pay is divided by this many days.',
        default: DEFAULT_PAYROLL_RULES.basis,
        type: 'select',
        options: [
          { value: 'CALENDAR_DAYS', label: 'Days in the month' },
          { value: 'WORKING_DAYS', label: 'Working days in the month' },
          { value: 'FIXED_30', label: 'Always 30 days' },
        ],
      },
      { key: PAYROLL_SETTINGS.absent, label: 'Absent days', help: 'Days with no attendance and no approved leave.', default: String(DEFAULT_PAYROLL_RULES.absentUnpaid), type: 'select', options: yesNo('Not paid', 'Paid') },
      {
        key: PAYROLL_SETTINGS.missedOut,
        label: 'Days without a punch-out',
        help: 'When the correction was not requested or not approved.',
        default: DEFAULT_PAYROLL_RULES.missedOut,
        type: 'select',
        options: [
          { value: 'PAID', label: 'Paid' },
          { value: 'HALF', label: 'Half day paid' },
          { value: 'UNPAID', label: 'Not paid' },
        ],
      },
      { key: PAYROLL_SETTINGS.early, label: 'Submit before the month ends', help: 'Days still to come count as paid.', default: String(DEFAULT_PAYROLL_RULES.beforeMonthEnd), type: 'select', options: yesNo('Allowed', 'Not allowed') },
    ],
  },
  {
    key: 'sla',
    title: 'Approval SLA',
    description: 'Used by the Pending approvals report. The clock stops outside working hours and on the holidays kept in HR setup.',
    fields: [
      {
        key: SLA_SETTINGS.hours,
        label: 'Time allowed per approval step',
        help: 'Working hours. The BRD does not fix a duration; 18 hours is two working days.',
        default: String(DEFAULT_SLA.hours),
        type: 'number', min: 1, max: 500, integer: false, unit: 'hours',
      },
      { key: SLA_SETTINGS.days, label: 'Working days', help: 'Days on which the clock runs.', default: DEFAULT_SLA.days.join(','), type: 'days' },
      { key: SLA_SETTINGS.start, label: 'Working day starts', help: '', default: DEFAULT_SLA.start, type: 'time' },
      { key: SLA_SETTINGS.end, label: 'Working day ends', help: '', default: DEFAULT_SLA.end, type: 'time' },
    ],
  },
  {
    key: 'numbering',
    title: 'Numbering',
    description: 'Format of codes for leads, tenders, projects, indents, RFQs, POs, GRNs, invoices, payments and leave. Only new documents use a change.',
    fields: [
      { key: NUMBERING_SETTINGS.prefix, label: 'Prefix', help: '2 to 8 capital letters or digits.', default: DEFAULT_NUMBERING.prefix, type: 'prefix' },
      { key: NUMBERING_SETTINGS.digits, label: 'Digits in the running number', help: '', default: String(DEFAULT_NUMBERING.digits), type: 'number', min: 3, max: 6, integer: true, unit: 'digits' },
    ],
  },
  {
    key: 'accounting',
    title: 'TallyPrime',
    description: 'Used when vouchers are exported from Accounts. Ledger names must be spelled exactly as in TallyPrime.',
    fields: [
      {
        key: ACCOUNTING_SETTINGS.adapter, label: 'Accounting system', help: 'Where verified invoices and payments are sent.', default: ACCOUNTING_DEFAULTS.adapter, type: 'select',
        options: [
          { value: 'TALLY_PRIME', label: 'TallyPrime' },
          { value: 'NONE', label: 'None' },
        ],
      },
      ledger('company', 'Company name in TallyPrime', 'Leave empty to use the company that is open.', false),
      ledger('purchase', 'Purchase ledger', ''),
      {
        key: ACCOUNTING_SETTINGS.purchaseByCode, label: 'Ledger for each invoice', help: 'The account code is entered when an invoice is verified.', default: ACCOUNTING_DEFAULTS.purchaseByCode, type: 'select',
        options: yesNo('Use the account code as the ledger', 'Use the purchase ledger'),
      },
      ledger('freight', 'Freight ledger', ''),
      ledger('otherCharges', 'Other charges ledger', ''),
      { key: ACCOUNTING_SETTINGS.stateCode, label: 'GST state code of the company', help: 'First two digits of the GSTIN, for example 33. With it, tax is split into CGST and SGST, or IGST.', default: '', type: 'text', max: 2, pattern: /^\d{2}$/, required: false },
      ledger('cgst', 'CGST ledger', ''),
      ledger('sgst', 'SGST ledger', ''),
      ledger('igst', 'IGST ledger', ''),
      ledger('gst', 'GST ledger when the state is not known', ''),
      ledger('bank', 'Bank ledger', 'Used when a payment has no bank account of its own.'),
      ledger('cash', 'Cash ledger', ''),
      ledger('creditorGroup', 'Group for vendors', ''),
    ],
  },
];

export const RULE_FIELDS = new Map(RULE_GROUPS.flatMap((group) => group.fields.map((field) => [field.key, field] as const)));

/** Null when valid, otherwise what is wrong. */
export function ruleProblem(field: RuleField, value: string): string | null {
  switch (field.type) {
    case 'number': {
      const parsed = Number(value);
      if (value.trim() === '' || !Number.isFinite(parsed) || parsed < field.min || parsed > field.max || (field.integer && !Number.isInteger(parsed))) {
        return `${field.label}: enter a ${field.integer ? 'whole ' : ''}number from ${field.min} to ${field.max}.`;
      }
      return null;
    }
    case 'select':
      return field.options.some((option) => option.value === value) ? null : `${field.label}: choose one of the options.`;
    case 'time':
      return TIME_PATTERN.test(value) ? null : `${field.label}: enter a time as HH:MM.`;
    case 'days':
      return parseDays(value).length > 0 ? null : `${field.label}: choose at least one day.`;
    case 'text':
      if (value.trim() === '') {
        return field.required ? `${field.label}: cannot be empty.` : null;
      }
      return value.length <= field.max && (!field.pattern || field.pattern.test(value)) ? null : `${field.label}: enter a valid value.`;
    case 'prefix':
      return PREFIX_PATTERN.test(value) ? null : `${field.label}: use 2 to 8 capital letters or digits.`;
  }
}

/** The value in force: what is stored if it is valid, otherwise the default the modules fall back to. */
export function ruleValue(field: RuleField, settings: Record<string, string>): string {
  const stored = settings[field.key];
  return stored !== undefined && ruleProblem(field, stored) === null ? stored : field.default;
}
