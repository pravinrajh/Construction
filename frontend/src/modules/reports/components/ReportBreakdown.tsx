import type { ReportColumn, ReportColumnType, ReportResult, ReportRow } from '@sipl/shared';
import { Select } from 'antd';
import { useState, type ReactNode } from 'react';
import { formatCell } from '@/modules/reports/report-format';

/** Rows narrowed to one value of one column. An empty value means "not set". */
export type Pick = { key: string; value: string };
export const cellText = (row: ReportRow, key: string) => String(row[key] ?? '');
const nameOf = (value: string) => value || 'Not set';
const MOST = 8;

type Bar = { label: string; value: number; pick: string | null };

function BarList({ bars, type, share, picked, onPick }: { bars: Bar[]; type: ReportColumnType; share: boolean; picked: string | null; onPick: (value: string) => void }) {
  const max = Math.max(...bars.map((bar) => bar.value), 0);
  const total = bars.reduce((sum, bar) => sum + bar.value, 0);
  if (max === 0) return <p className="lead-empty">Nothing to compare for these filters.</p>;
  return (
    <ul className="rv-bars">
      {bars.map((bar) => {
        const percent = Math.round((bar.value / total) * 100);
        const inside = (
          <>
            <span className="rv-bar-label">{bar.label}</span>
            <span className="rv-bar-value">
              {formatCell(bar.value, type).replace(/\.00$/, '')}
              {share ? <small>{percent}%</small> : null}
            </span>
            <span className="rv-bar-track">
              <span style={{ width: `${(Math.max(bar.value, 0) / max) * 100}%` }} />
            </span>
          </>
        );
        const title = `${bar.label}: ${formatCell(bar.value, type)}${share ? ` (${percent}%)` : ''}`;
        const dim = picked !== null && picked !== bar.pick;
        return (
          <li key={bar.label}>
            {bar.pick === null || bar.value === 0 ? (
              <span className={`rv-bar${dim ? ' is-dim' : ''}`} title={title}>
                {inside}
              </span>
            ) : (
              <button type="button" className={`rv-bar${dim ? ' is-dim' : ''}`} aria-pressed={picked === bar.pick} title={`${title}. Click to filter the table.`} onClick={() => onPick(bar.pick!)}>
                {inside}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Panel({ title, controls, children }: { title: ReactNode; controls?: ReactNode; children: ReactNode }) {
  return (
    <section className="rv-panel">
      <header>
        <h2>{title}</h2>
        {controls}
      </header>
      {children}
    </section>
  );
}

/** Columns that split the rows into a few groups, such as source or owner. */
function groupColumns(report: ReportResult): ReportColumn[] {
  return report.columns.filter((column) => {
    if (column.type !== 'text' && column.type !== 'status') return false;
    const values = new Set(report.rows.map((row) => cellText(row, column.key)));
    return values.size > 1 && values.size <= 20 && values.size < report.rows.length;
  });
}

/** The report's own chart, and a second one the reader can group by any suitable column. */
export function ReportBreakdown({ report, pick, onPick }: { report: ReportResult; pick: Pick | null; onPick: (next: Pick | null) => void }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [known, setKnown] = useState<string[]>([]);
  const [measureKey, setMeasureKey] = useState('rows');
  const toggle = (key: string) => (value: string) => onPick(pick?.key === key && pick.value === value ? null : { key, value });
  const pickedIn = (key: string | undefined) => (key && pick?.key === key ? pick.value : null);

  const chart = report.chart && report.chart.items.some((item) => item.value > 0) ? report.chart : null;
  // The chart's bars can filter the table when its labels are the values of one column.
  const labels = chart?.items.filter((item) => item.value > 0).map((item) => item.label) ?? [];
  const chartColumn = chart
    ? report.columns.find((column) => {
        const values = new Set(report.rows.map((row) => cellText(row, column.key)));
        return labels.every((label) => values.has(label));
      })
    : undefined;

  // A column stays on offer once it has been useful, so narrowing the dates does not take the comparison away.
  const fresh = groupColumns(report).map((column) => column.key);
  if (fresh.some((key) => !known.includes(key))) setKnown([...new Set([...known, ...fresh])]);
  const groups = report.columns.filter((column) => fresh.includes(column.key) || known.includes(column.key));
  const others = groups.filter((column) => column.key !== chartColumn?.key);
  const column = groups.find((item) => item.key === chosen) ?? others[0];
  const measures = report.columns.filter((item) => item.type === 'money' && item.total);
  const measure = measures.find((item) => item.key === measureKey);
  let bars: Bar[] = [];
  if (column) {
    const sums = new Map<string, number>();
    for (const row of report.rows) {
      const value = cellText(row, column.key);
      sums.set(value, (sums.get(value) ?? 0) + (measure ? Number(row[measure.key] ?? 0) : 1));
    }
    const sorted = [...sums].sort((a, b) => b[1] - a[1]);
    const rest = sorted.length > MOST ? sorted.slice(MOST - 1) : [];
    bars = sorted.slice(0, rest.length ? MOST - 1 : MOST).map(([value, sum]) => ({ label: nameOf(value), value: sum, pick: value }));
    if (rest.length) bars.push({ label: `${rest.length} others`, value: rest.reduce((sum, item) => sum + item[1], 0), pick: null });
  }
  if (report.rows.length === 0 || (!chart && !column)) return null;

  return (
    <div className={`rv-panels${chart && column ? '' : ' is-single'}`}>
      {chart ? (
        <Panel title={chart.title}>
          <BarList
            type={chart.type}
            share={chart.type === 'number'}
            bars={chart.items.map((item) => ({ label: item.label, value: item.value, pick: chartColumn ? item.label : null }))}
            picked={pickedIn(chartColumn?.key)}
            onPick={toggle(chartColumn?.key ?? '')}
          />
        </Panel>
      ) : null}
      {column ? (
        <Panel
          title="Compare by"
          controls={
            <span className="rv-panel-controls">
              <Select aria-label="Group by" size="small" value={column.key} popupMatchSelectWidth={false} onChange={setChosen} options={groups.map((item) => ({ value: item.key, label: item.label }))} />
              {measures.length > 0 ? (
                <Select
                  aria-label="Measure"
                  size="small"
                  value={measure?.key ?? 'rows'}
                  popupMatchSelectWidth={false}
                  onChange={setMeasureKey}
                  options={[{ value: 'rows', label: 'Count' }, ...measures.map((item) => ({ value: item.key, label: item.label }))]}
                />
              ) : null}
            </span>
          }
        >
          <BarList bars={bars} type={measure ? 'money' : 'number'} share picked={pickedIn(column.key)} onPick={toggle(column.key)} />
        </Panel>
      ) : null}
    </div>
  );
}
