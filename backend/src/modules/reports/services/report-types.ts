import type { DataStore } from '../../../shared/types/data-store.js';

export type ReportActor = {
  userId: string;
  leads: boolean;
  tenders: boolean;
  /** Company-wide read of projects and indents: management. */
  readAll: boolean;
  procurement: boolean;
  stores: boolean;
  /** Any GRN approver, buyer or accounts user sees deliveries of every project. */
  storesAll: boolean;
  accounts: boolean;
  hr: boolean;
};

export type ColumnType = 'text' | 'money' | 'number' | 'percent' | 'date' | 'status';
export type ReportColumn = { key: string; label: string; type: ColumnType; total?: boolean };
/** `_link` names the record a row opens; the app turns it into a page address. */
export type ReportRow = Record<string, string | number | null> & { _link?: string };
export type ReportOutput = {
  columns: ReportColumn[];
  rows: ReportRow[];
  kpis: { label: string; value: string | number; type: 'money' | 'number' | 'percent' }[];
  /** One small chart: value per group, in display order. */
  chart: { title: string; type: 'money' | 'number'; items: { label: string; value: number }[] } | null;
  note?: string;
};

export type ReportFilters = { from: string | null; to: string | null; projectId: string | null };
export type ReportContext = {
  store: DataStore;
  tenantId: string;
  actor: ReportActor;
  filters: ReportFilters;
  today: string;
  /** Projects the actor may see; null means all. */
  visibleProjects(): Promise<string[] | null>;
};

export type ReportDefinition = {
  key: string;
  group: 'Management' | 'Business Development' | 'Projects' | 'Procurement' | 'Stores' | 'Accounts' | 'HR';
  title: string;
  description: string;
  /** What the date filter applies to; null for "as of today" reports. */
  dateLabel: string | null;
  byProject: boolean;
  allowed(actor: ReportActor): boolean;
  run(context: ReportContext): Promise<ReportOutput>;
};

export const words = (value: string) => {
  const text = value.replaceAll('_', ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export const inRange = (date: string | null, filters: ReportFilters) =>
  (filters.from === null || (date !== null && date >= filters.from)) && (filters.to === null || (date !== null && date <= filters.to));

/** Counts or adds up rows per label, in the order given (unlisted labels last). */
export function groupBy<T>(rows: readonly T[], label: (row: T) => string, value: (row: T) => number, order: readonly string[] = []) {
  const totals = new Map<string, number>(order.map((name) => [name, 0]));
  for (const row of rows) {
    totals.set(label(row), (totals.get(label(row)) ?? 0) + value(row));
  }
  return [...totals.entries()].filter(([, total]) => total !== 0).map(([name, total]) => ({ label: name, value: Math.round(total * 100) / 100 }));
}

export const percent = (part: string | number, whole: string | number): number | null => (Number(whole) === 0 ? null : Math.round((Number(part) / Number(whole)) * 1000) / 10);
