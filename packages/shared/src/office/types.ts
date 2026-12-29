import type { EmployeeListItem } from '../hr/types.js';
import type { LeadPerson } from '../leads/types.js';
import type { ReportColumn, ReportColumnType, ReportRow } from '../reports/types.js';

// ---------- purchase order charges ----------

export const PO_CHARGE_LABELS = { TRANSPORT: 'Transport', DELIVERY: 'Delivery', INSTALLATION: 'Installation', LOADING_UNLOADING: 'Loading and unloading', OTHER: 'Other' } as const;
export type PoChargeType = keyof typeof PO_CHARGE_LABELS;
export const PO_CHARGE_TYPES = Object.keys(PO_CHARGE_LABELS) as PoChargeType[];
export type PoCharge = { type: PoChargeType; description: string | null; amount: string };

// ---------- documents on a record ----------

export type DocumentEntity = 'EMPLOYEE' | 'GRN' | 'INVOICE';
export const DOCUMENT_CATEGORY_LABELS: Record<string, string> = {
  OFFER_LETTER: 'Offer letter', ID_PROOF: 'ID proof', ADDRESS_PROOF: 'Address proof', EDUCATION: 'Education certificate', EXPERIENCE: 'Experience letter', BANK: 'Bank details', PHOTO: 'Photo',
  DELIVERY_CHALLAN: 'Delivery challan', LORRY_RECEIPT: 'Lorry receipt', TEST_CERTIFICATE: 'Test certificate', INVOICE: 'Invoice copy', EWAY_BILL: 'E-way bill', CREDIT_NOTE: 'Credit note', OTHER: 'Other',
};
export type RecordDocumentView = { id: string; category: string; fileName: string; mimeType: string; sizeBytes: number; uploadedBy: LeadPerson; createdAt: string };
export type RecordDocuments = { documents: RecordDocumentView[]; categories: string[]; can: { upload: boolean; remove: boolean } };

// ---------- payroll ----------

export const PAYROLL_STATUS_LABELS = { DRAFT: 'Draft', SUBMITTED: 'Waiting for approval', APPROVED: 'Approved' } as const;
export type PayrollStatus = keyof typeof PAYROLL_STATUS_LABELS;
export const PAY_METHOD_LABELS = { FIXED: 'Fixed amount per month', PERCENT_OF_COMPONENT: '% of another earning', PERCENT_OF_GROSS: '% of gross pay' } as const;
export type PayMethod = keyof typeof PAY_METHOD_LABELS;
export type PayKind = 'EARNING' | 'DEDUCTION';

export type PayComponentInput = {
  code: string; name: string; kind: PayKind; method: PayMethod; baseComponentId: string | null; defaultValue: string; maxAmount: string | null; proRata: boolean; sortOrder: number; status: 'ACTIVE' | 'INACTIVE';
};
export type PayComponentView = PayComponentInput & { id: string };
export type PayComponents = { components: PayComponentView[]; can: { manage: boolean } };

type EmployeeRef = Pick<EmployeeListItem, 'id' | 'code' | 'name'>;
export type SalaryLine = { componentId: string; value: string };
export type SalaryRow = {
  employee: EmployeeRef;
  designation: string | null;
  joiningDate: string;
  salary: { fromMonth: string; lines: SalaryLine[]; gross: string; deductions: string; net: string } | null;
  history: { fromMonth: string; gross: string }[];
};
export type Salaries = { employees: SalaryRow[]; can: { manage: boolean } };

export type PayrollRunBrief = { id: string; month: string; status: PayrollStatus; employeeCount: number; gross: string; deductions: string; net: string; remarks: string | null };
export type PayrollRuns = { runs: PayrollRunBrief[]; setup: { components: number; employees: number; withoutSalary: number }; can: { manage: boolean; approve: boolean } };
export type PayAdjustment = { kind: PayKind; label: string; amount: string };
export type PayslipView = {
  id: string;
  month: string;
  company: string;
  employee: EmployeeRef & { department: string | null; designation: string | null; joiningDate: string };
  days: { totalDays: number; paidDays: number; unpaidDays: number; present: number; paidLeave: number; unpaidLeave: number; absent: number; missedOut: number; notEmployed: number };
  lines: { code: string; name: string; kind: PayKind; amount: string }[];
  adjustments: PayAdjustment[];
  gross: string;
  deductions: string;
  net: string;
};
export type PayslipDetail = PayslipView & { status: PayrollStatus; approvedAt: string | null };
export type PayrollRunDetail = {
  run: PayrollRunBrief & {
    basis: string; calculatedAt: string; createdBy: LeadPerson; submittedBy: LeadPerson | null; submittedAt: string | null; decidedBy: LeadPerson | null; decidedAt: string | null;
  };
  payslips: PayslipView[];
  withoutSalary: EmployeeRef[];
  review: { punches: number; regularisations: number; leave: number };
  problems: string[];
  can: { edit: boolean; submit: boolean; decide: boolean };
  submittedByYou: boolean;
};
export type MyPayslips = { payslips: { id: string; month: string; gross: string; deductions: string; net: string; paidDays: string; totalDays: string }[] };

// ---------- notifications ----------

export type NotificationView = { id: string; event: string; title: string; body: string | null; link: string; read: boolean; createdAt: string };
export type NotificationInbox = { unread: number; notifications: NotificationView[] };
export type NotificationEventConfig = { key: string; enabled: boolean; email: boolean; roleIds: string[] };
export type NotificationSettings = {
  email: { enabled: boolean; configured: boolean };
  events: (NotificationEventConfig & { label: string; help: string; to: string; personal: boolean })[];
  roles: { id: string; name: string }[];
  can: { edit: boolean };
};

// ---------- dashboards ----------

export type DashboardTile = { label: string; value: string | number | null; type: ReportColumnType; tone: 'navy' | 'blue' | 'gold' | 'green' | 'red'; note: string | null; link: string | null; alert: boolean };
/** Purchase money from order to payment. */
export type DashboardFlow = { label: string; value: string; link: string }[];
export type DashboardChart = { title: string; type: 'money' | 'number'; items: { label: string; value: number }[]; link: string | null };
export type DashboardTable = { title: string; columns: ReportColumn[]; rows: ReportRow[]; empty: string; link: string | null };
export type DashboardSection = { key: string; title: string; flow: DashboardFlow | null; tiles: DashboardTile[]; charts: DashboardChart[]; tables: DashboardTable[] };
export type DashboardOverview = {
  sections: { key: string; title: string }[];
  approvals: { total: number; overdue: number; items: { type: string; code: string; about: string; value: string | null; since: string; overdue: boolean; link: string }[] };
};

// ---------- accounting export ----------

type WaitingVoucher = { id: string; code: string; reference: string; vendor: string; date: string; amount: string; error: string | null };
export type AccountingOverview = {
  adapter: { key: string; label: string; canPost: boolean } | null;
  waiting: { vendors: number; invoices: number; invoiceValue: string; payments: number; paymentValue: string } | null;
  invoices: WaitingVoucher[];
  payments: (WaitingVoucher & { invoiceId: string })[];
  batches: { id: string; exportedAt: string; exportedBy: LeadPerson; vendors: number; invoices: number; payments: number; posted: boolean; failed: number }[];
  can: { export: boolean };
};
export type AccountingExportResult = AccountingOverview & { batchId: string; failed: number };
