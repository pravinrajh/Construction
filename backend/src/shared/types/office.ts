import type { HrFilter, HrRecordStatus, HrTable } from './hr.js';

/**
 * Phase 9 tables: payroll, notifications, record documents, PO charge lines and accounting exports.
 * They share the generic table store used by HR.
 */

export const PO_CHARGE_TYPES = ['TRANSPORT', 'DELIVERY', 'INSTALLATION', 'LOADING_UNLOADING', 'OTHER'] as const;
export type PoChargeType = (typeof PO_CHARGE_TYPES)[number];

export const PAY_COMPONENT_KINDS = ['EARNING', 'DEDUCTION'] as const;
export type PayComponentKind = (typeof PAY_COMPONENT_KINDS)[number];

export const PAY_COMPONENT_METHODS = ['FIXED', 'PERCENT_OF_COMPONENT', 'PERCENT_OF_GROSS'] as const;
export type PayComponentMethod = (typeof PAY_COMPONENT_METHODS)[number];

export const PAYROLL_STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED'] as const;
export type PayrollStatus = (typeof PAYROLL_STATUSES)[number];

export const EMAIL_STATUSES = ['PENDING', 'SENT', 'FAILED', 'SKIPPED'] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];

export const DOCUMENT_ENTITIES = ['EMPLOYEE', 'GRN', 'INVOICE'] as const;
export type DocumentEntity = (typeof DOCUMENT_ENTITIES)[number];

export const ACCOUNTING_SOURCES = ['VENDOR', 'INVOICE', 'PAYMENT'] as const;
export type AccountingSource = (typeof ACCOUNTING_SOURCES)[number];
export type AccountingStatus = 'EXPORTED' | 'POSTED' | 'FAILED';

type Stamps = { id: string; tenantId: string; createdAt: Date; updatedAt: Date };

export type PoChargeRecord = Stamps & { poId: string; sortOrder: number; type: PoChargeType; description: string | null; amount: string };

export type PoTemplateRecord = Stamps & {
  name: string;
  description: string | null;
  vendorId: string | null;
  deliveryLocation: string | null;
  deliveryDays: number | null;
  paymentTerms: string | null;
  otherTerms: string | null;
  taxPercent: string;
  /** JSON: [{ type, description, amount }] */
  charges: string;
  active: boolean;
  createdById: string;
};

export type PayComponentRecord = Stamps & {
  code: string;
  name: string;
  kind: PayComponentKind;
  method: PayComponentMethod;
  baseComponentId: string | null;
  /** Amount for FIXED, percent otherwise. Used when an employee has no value of their own. */
  defaultValue: string;
  maxAmount: string | null;
  /** Reduced for unpaid days. */
  proRata: boolean;
  sortOrder: number;
  status: HrRecordStatus;
};

export type SalaryStructureRecord = Stamps & {
  employeeId: string;
  effectiveFrom: string;
  /** JSON: [{ componentId, value }] */
  lines: string;
  createdById: string;
};

export type PayrollRunRecord = Stamps & {
  month: string;
  status: PayrollStatus;
  basis: string;
  employeeCount: number;
  gross: string;
  deductions: string;
  net: string;
  calculatedAt: Date;
  submittedById: string | null;
  submittedAt: Date | null;
  decidedById: string | null;
  decidedAt: Date | null;
  remarks: string | null;
  createdById: string;
};

export type PayslipRecord = Stamps & {
  runId: string;
  employeeId: string;
  month: string;
  /** JSON snapshot: employee, attendance and pay lines. */
  details: string;
  /** JSON: one-off lines entered for this month. */
  adjustments: string;
  totalDays: string;
  paidDays: string;
  gross: string;
  deductions: string;
  net: string;
};

export type NotificationRecord = Stamps & {
  userId: string;
  event: string;
  title: string;
  body: string | null;
  link: string | null;
  dedupeKey: string | null;
  readAt: Date | null;
};

export type EmailRecord = Stamps & {
  userId: string;
  subject: string;
  body: string;
  status: EmailStatus;
  attempts: number;
  lastError: string | null;
  sentAt: Date | null;
};

export type RecordDocumentRecord = Stamps & {
  entityType: DocumentEntity;
  entityId: string;
  category: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  uploadedById: string;
};

export type AccountingEntryRecord = Stamps & {
  adapter: string;
  sourceType: AccountingSource;
  sourceId: string;
  batchId: string;
  code: string;
  status: AccountingStatus;
  message: string | null;
  exportedById: string;
  exportedAt: Date;
};

export type OfficeTables = {
  poCharges: PoChargeRecord;
  poTemplates: PoTemplateRecord;
  payComponents: PayComponentRecord;
  salaryStructures: SalaryStructureRecord;
  payrollRuns: PayrollRunRecord;
  payslips: PayslipRecord;
  notifications: NotificationRecord;
  emails: EmailRecord;
  documents: RecordDocumentRecord;
  accountingEntries: AccountingEntryRecord;
};
export type OfficeTableName = keyof OfficeTables;
export type OfficeStore = { [K in OfficeTableName]: HrTable<OfficeTables[K]> };
export type OfficeFilter<K extends OfficeTableName> = HrFilter<OfficeTables[K]>;

type TableInfo<R> = {
  /** Date-only columns, YYYY-MM-DD in records. */
  dates: readonly (keyof R & string)[];
  /** Decimal columns, "123.45" in records. */
  decimals: readonly (keyof R & string)[];
  unique: readonly (readonly (keyof R & string)[])[];
  label: string;
};

export const OFFICE_TABLES: { [K in OfficeTableName]: TableInfo<OfficeTables[K]> } = {
  poCharges: { dates: [], decimals: ['amount'], unique: [], label: 'This charge' },
  poTemplates: { dates: [], decimals: ['taxPercent'], unique: [['name']], label: 'A template with this name' },
  payComponents: { dates: [], decimals: ['defaultValue', 'maxAmount'], unique: [['code']], label: 'A pay component with this code' },
  salaryStructures: { dates: ['effectiveFrom'], decimals: [], unique: [['employeeId', 'effectiveFrom']], label: 'A salary from this date' },
  payrollRuns: { dates: [], decimals: ['gross', 'deductions', 'net'], unique: [['month']], label: 'Payroll for this month' },
  payslips: { dates: [], decimals: ['totalDays', 'paidDays', 'gross', 'deductions', 'net'], unique: [['runId', 'employeeId']], label: 'This payslip' },
  notifications: { dates: [], decimals: [], unique: [['userId', 'dedupeKey']], label: 'This notification' },
  emails: { dates: [], decimals: [], unique: [], label: 'This email' },
  documents: { dates: [], decimals: [], unique: [], label: 'This document' },
  accountingEntries: { dates: [], decimals: [], unique: [['adapter', 'sourceType', 'sourceId']], label: 'This accounting entry' },
};
