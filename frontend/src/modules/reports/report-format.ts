import type { ReportColumnType, ReportResult } from '@sipl/shared';
import { formatDisplayDate, formatInr, todayIso } from '@/modules/leads/format';

export function formatCell(value: string | number | null | undefined, type: ReportColumnType): string {
  if (value === null || value === undefined || value === '') return '—';
  if (type === 'money') return formatInr(String(value));
  if (type === 'percent') return `${value}%`;
  if (type === 'number') return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(Number(value));
  if (type === 'date') return formatDisplayDate(String(value));
  return String(value);
}

const ROUTES: Record<string, (id: string) => string> = {
  lead: (id) => `/bd/leads/${id}`,
  tender: (id) => `/bd/tenders/${id}`,
  project: (id) => `/projects/${id}`,
  boq: (id) => `/projects/${id}/boq`,
  indent: (id) => `/indents/${id}`,
  po: (id) => `/procurement/purchase-orders/${id}`,
  grn: (id) => `/stores/grns/${id}`,
  invoice: (id) => `/accounts/invoices/${id}`,
  vendor: (id) => `/masters/vendors/${id}`,
  employee: (id) => `/hr/employees/${id}`,
  rfq: (id) => `/procurement/rfqs/${id}`,
  payroll: (id) => `/payroll/runs/${id}`,
  payslip: (id) => `/payslips/${id}`,
  report: (key) => `/reports/${key}`,
};
/** "place:" links open a page rather than one record. */
const PLACES: Record<string, string> = {
  leave: '/hr?tab=leave',
  attendance: '/hr?tab=exceptions',
  register: '/hr?tab=attendance',
  'site-requests': '/hr?tab=sites',
  hr: '/hr',
  workspace: '/me',
  'follow-ups': '/bd/follow-ups',
  opportunities: '/bd/opportunities',
  tenders: '/bd/tenders',
  projects: '/projects',
  deliveries: '/stores',
  grns: '/stores?tab=grns',
  invoices: '/accounts',
  payments: '/accounts?tab=payments',
  procurement: '/procurement',
  'procurement-rfqs': '/procurement/rfqs',
  'procurement-orders': '/procurement/purchase-orders',
  'payroll-runs': '/payroll',
};

/** The page for a "kind:id" or "place:" link from the server. */
export function linkOf(value: string | number | null | undefined): string | null {
  const [kind = '', id = ''] = String(value ?? '').split(':');
  return id ? (ROUTES[kind]?.(encodeURIComponent(id)) ?? null) : (PLACES[kind] ?? null);
}

/** Excel runs cells that start with these characters as formulas, so typed text is made plain with a leading quote. */
function csvCell(value: string | number | null | undefined, type: ReportColumnType): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const text = (type === 'text' || type === 'status') && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function downloadCsv(report: ReportResult): void {
  const lines = [report.columns.map((column) => csvCell(column.label, 'text')), ...report.rows.map((row) => report.columns.map((column) => csvCell(row[column.key], column.type)))];
  if (Object.keys(report.totals).length > 0) {
    lines.push(report.columns.map((column, index) => (index === 0 ? 'Total' : csvCell(report.totals[column.key], column.type))));
  }
  // The byte order mark makes Excel read the file as UTF-8.
  const url = URL.createObjectURL(new Blob([`\uFEFF${lines.map((line) => line.join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${report.key}-${todayIso()}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
