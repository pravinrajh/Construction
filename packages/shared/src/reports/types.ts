export type ReportColumnType = 'text' | 'money' | 'number' | 'percent' | 'date' | 'status';
export type ReportColumn = { key: string; label: string; type: ReportColumnType; total?: boolean };
/** `_link` is "kind:id" of the record a row opens. */
export type ReportRow = Record<string, string | number | null>;

export type ReportInfo = {
  key: string;
  group: string;
  title: string;
  description: string;
  /** What the date filter applies to; null when the report is always as of today. */
  dateLabel: string | null;
  byProject: boolean;
};

export type ReportCatalog = { reports: ReportInfo[]; projects: { id: string; code: string; name: string }[] };

export type ReportResult = ReportInfo & {
  columns: ReportColumn[];
  rows: ReportRow[];
  kpis: { label: string; value: string | number; type: 'money' | 'number' | 'percent' }[];
  chart: { title: string; type: 'money' | 'number'; items: { label: string; value: number }[] } | null;
  note: string | null;
  totals: Record<string, string | number>;
  generatedAt: string;
};
