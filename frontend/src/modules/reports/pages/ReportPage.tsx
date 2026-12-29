import { ArrowLeftOutlined, BarChartOutlined, CloseOutlined, DownloadOutlined, PercentageOutlined, SearchOutlined, WalletOutlined } from '@ant-design/icons';
import type { ReportCatalog, ReportResult, ReportRow } from '@sipl/shared';
import { Alert, Button, Grid, Input, Select, Skeleton, Table } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { StatusText, isNumeric } from '@/components/common/ReportParts';
import { readApiError } from '@/modules/auth/services/auth-api';
import { addDaysIso, formatDateTime, todayIso } from '@/modules/leads/format';
import { cellText, ReportBreakdown, type Pick } from '@/modules/reports/components/ReportBreakdown';
import { downloadCsv, formatCell, linkOf } from '@/modules/reports/report-format';
import { fetchReport, fetchReportCatalog } from '@/modules/reports/services/reports-api';

const TONES = ['navy', 'blue', 'gold', 'green'] as const;
const KPI_ICONS = { money: <WalletOutlined />, number: <BarChartOutlined />, percent: <PercentageOutlined /> };

/** Money on screen drops ".00" to save width; the CSV keeps every digit. */
const short = (text: string) => text.replace(/\.00$/, '');

/** Date ranges people ask for most. The financial year runs April to March. */
function quickRanges(): { label: string; from: string; to: string }[] {
  const today = todayIso();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const start = month >= 4 ? year : year - 1;
  return [
    { label: 'All dates', from: '', to: '' },
    { label: 'This month', from: `${today.slice(0, 8)}01`, to: `${today.slice(0, 8)}${new Date(year, month, 0).getDate()}` },
    { label: 'Last 90 days', from: addDaysIso(today, -89), to: today },
    { label: 'This financial year', from: `${start}-04-01`, to: `${start + 1}-03-31` },
  ];
}

export function ReportPage() {
  const { reportKey = '' } = useParams();
  // A new report starts without the last one's search and picks.
  return <ReportView key={reportKey} reportKey={reportKey} />;
}

function ReportView({ reportKey }: { reportKey: string }) {
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const [params, setParams] = useSearchParams();
  const [catalog, setCatalog] = useState<ReportCatalog | null>(null);
  const [report, setReport] = useState<ReportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [pick, setPick] = useState<Pick | null>(null);
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const projectId = params.get('projectId') ?? '';

  useEffect(() => {
    void fetchReportCatalog().then(setCatalog).catch(() => undefined);
  }, []);
  useEffect(() => {
    let live = true;
    setLoading(true);
    void fetchReport(reportKey, { ...(from ? { from } : {}), ...(to ? { to } : {}), ...(projectId ? { projectId } : {}) })
      .then((result) => {
        if (!live) return;
        setReport(result);
        setPick(null);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (!live) return;
        setReport((current) => (current ? { ...current, rows: [], kpis: [], chart: null, totals: {} } : null));
        setError(readApiError(reason, 'Unable to load this report.'));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [reportKey, from, to, projectId]);

  const setFilters = (changes: Record<string, string>) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    });

  const term = search.trim().toLowerCase();
  const narrowed = term !== '' || pick !== null;
  const shown = useMemo(() => {
    if (!report) return [];
    return report.rows.filter(
      (row) => (!pick || cellText(row, pick.key) === pick.value) && (!term || report.columns.some((column) => formatCell(row[column.key], column.type).toLowerCase().includes(term))),
    );
  }, [report, pick, term]);
  // The server's totals cover every row; a narrowed table adds up only what it shows.
  const totals = useMemo<ReportResult['totals']>(() => {
    if (!report || !narrowed) return report?.totals ?? {};
    return Object.fromEntries(Object.keys(report.totals).map((key) => [key, (shown.reduce((sum, row) => sum + Math.round(Number(row[key] ?? 0) * 100), 0) / 100).toFixed(2)]));
  }, [report, narrowed, shown]);

  const info = catalog?.reports.find((item) => item.key === reportKey) ?? report;
  const rowKeys = useMemo(() => new Map((report?.rows ?? []).map((row, index) => [row, String(index)])), [report]);
  const linkKey = report?.columns.some((column) => column.key === 'code') ? 'code' : report?.columns[0]?.key;
  const pickColumn = pick ? report?.columns.find((column) => column.key === pick.key) : undefined;
  const columns = (report?.columns ?? []).map((column, index) => ({
    title: column.label,
    key: column.key,
    align: isNumeric(column) ? ('right' as const) : ('left' as const),
    ...(index === 0 && screens.md ? { fixed: 'left' as const } : {}),
    sorter: (a: ReportRow, b: ReportRow) =>
      isNumeric(column) ? Number(a[column.key] ?? 0) - Number(b[column.key] ?? 0) : String(a[column.key] ?? '').localeCompare(String(b[column.key] ?? '')),
    render: (_value: unknown, row: ReportRow) => {
      const value = row[column.key];
      const text = formatCell(value, column.type);
      const link = column.key === linkKey ? linkOf(row._link) : null;
      if (link) {
        return (
          <Link className="rv-code" to={link}>
            {text}
          </Link>
        );
      }
      if (value === null || value === undefined || value === '') return <span className="text-slate-400">—</span>;
      if (column.type === 'status') return <StatusText value={text} />;
      if (column.type === 'percent') {
        return (
          <span className="rv-percent">
            {text}
            <span className="rv-meter">
              <span style={{ width: `${Math.min(Math.max(Number(value), 0), 100)}%` }} />
            </span>
          </span>
        );
      }
      if (column.type === 'money') return <span className="money">{short(text)}</span>;
      return isNumeric(column) || column.type === 'date' ? <span className="whitespace-nowrap tabular-nums">{text}</span> : <span className="rv-text">{text}</span>;
    },
  }));
  const hasTotals = shown.length > 0 && Object.keys(totals).length > 0;
  const ranges = quickRanges();

  return (
    <div className="space-y-4">
      <PageTitle
        title={info?.title ?? 'Report'}
        subtitle={info?.description}
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/reports')}>
              All reports
            </Button>
            <Button type="primary" icon={<DownloadOutlined />} disabled={shown.length === 0} onClick={() => report && downloadCsv({ ...report, rows: shown, totals })}>
              {narrowed ? `Download ${shown.length} row${shown.length === 1 ? '' : 's'}` : 'Download CSV'}
            </Button>
          </>
        }
      />

      <section className="rv-filters" aria-label="Report filters">
        <label className="rv-field">
          <span>Report</span>
          <Select
            showSearch
            optionFilterProp="label"
            value={info?.title ? reportKey : null}
            popupMatchSelectWidth={false}
            onChange={(key: string) => navigate(`/reports/${key}`)}
            options={[...new Set((catalog?.reports ?? []).map((item) => item.group))].map((group) => ({
              label: group,
              options: (catalog?.reports ?? []).filter((item) => item.group === group).map((item) => ({ value: item.key, label: item.title })),
            }))}
          />
        </label>
        {info?.byProject ? (
          <label className="rv-field">
            <span>Project</span>
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="All projects"
              {...(projectId ? { value: projectId } : {})}
              onChange={(value?: string) => setFilters({ projectId: value ?? '' })}
              options={(catalog?.projects ?? []).map((project) => ({ value: project.id, label: `${project.code} · ${project.name}` }))}
            />
          </label>
        ) : null}
        {info?.dateLabel ? (
          <fieldset className="rv-dates">
            <legend>{info.dateLabel}</legend>
            <div>
              <span className="rv-ranges">
                {ranges.map((range) => (
                  <button key={range.label} type="button" aria-pressed={range.from === from && range.to === to} onClick={() => setFilters({ from: range.from, to: range.to })}>
                    {range.label}
                  </button>
                ))}
              </span>
              <span className="rv-custom">
                <Input type="date" aria-label="From date" value={from} max={to || undefined} onChange={(event) => setFilters({ from: event.target.value })} />
                <span>to</span>
                <Input type="date" aria-label="To date" value={to} min={from || undefined} onChange={(event) => setFilters({ to: event.target.value })} />
              </span>
            </div>
          </fieldset>
        ) : null}
      </section>

      {error ? <Alert type="error" showIcon title={error} /> : null}
      {!report && loading ? (
        <section className="rv-panel">
          <Skeleton active paragraph={{ rows: 8 }} />
        </section>
      ) : null}

      {report && report.kpis.length > 0 ? (
        <div className="rv-kpis">
          {report.kpis.map((kpi, index) => (
            <div key={kpi.label} className={`stat-card rv-kpi tone-${TONES[index % TONES.length]}`}>
              <span className="stat-icon">{KPI_ICONS[kpi.type]}</span>
              <span className="stat-body">
                <span className="stat-label">{kpi.label}</span>
                <span className="stat-value stat-value-sm">{short(formatCell(kpi.value, kpi.type))}</span>
                {kpi.type === 'percent' && kpi.value !== '' ? (
                  <span className="rv-meter">
                    <span style={{ width: `${Math.min(Math.max(Number(kpi.value), 0), 100)}%` }} />
                  </span>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {report ? <ReportBreakdown report={report} pick={pick} onPick={setPick} /> : null}

      {report ? (
        <section className="table-card">
          <div className="rv-toolbar">
            <div>
              <h2>Details</h2>
              <span aria-live="polite">{narrowed ? `${shown.length} of ${report.rows.length} rows` : `${report.rows.length} row${report.rows.length === 1 ? '' : 's'}`}</span>
              {pick ? (
                <button type="button" className="rv-chip" aria-label={`Remove filter ${pickColumn?.label ?? ''} ${pick.value}`} onClick={() => setPick(null)}>
                  {pickColumn?.label}: <strong>{pick.value || 'Not set'}</strong> <CloseOutlined />
                </button>
              ) : null}
            </div>
            <Input allowClear prefix={<SearchOutlined />} placeholder="Search this report" aria-label="Search this report" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <Table<ReportRow>
            className="lead-table rv-table"
            size="middle"
            loading={loading}
            rowKey={(row) => rowKeys.get(row) ?? ''}
            dataSource={shown}
            columns={columns}
            scroll={{ x: 'max-content' }}
            onRow={(row) => {
              const link = linkOf(row._link);
              if (!link) return {};
              return {
                className: 'rv-row-link',
                onClick: (event) => {
                  // The code is a real link, and selecting text to copy must not leave the page.
                  if ((event.target as HTMLElement).closest('a') || window.getSelection()?.toString()) return;
                  navigate(link);
                },
              };
            }}
            pagination={{ defaultPageSize: 25, showSizeChanger: true, pageSizeOptions: [25, 50, 100], showTotal: (total, [first, last]) => `${first} to ${last} of ${total}`, hideOnSinglePage: shown.length <= 25 }}
            locale={{
              emptyText: narrowed ? (
                <span className="rv-empty">
                  No rows match.
                  <Button
                    size="small"
                    onClick={() => {
                      setSearch('');
                      setPick(null);
                    }}
                  >
                    Show all rows
                  </Button>
                </span>
              ) : (
                'Nothing to show for these filters.'
              ),
            }}
            {...(hasTotals
              ? {
                  summary: () => (
                    <Table.Summary.Row className="report-total">
                      {report.columns.map((column, index) => (
                        <Table.Summary.Cell key={column.key} index={index} align={isNumeric(column) ? 'right' : 'left'}>
                          {index === 0 ? (narrowed ? 'Total shown' : 'Total') : totals[column.key] !== undefined ? short(formatCell(totals[column.key], column.type)) : ''}
                        </Table.Summary.Cell>
                      ))}
                    </Table.Summary.Row>
                  ),
                }
              : {})}
          />
        </section>
      ) : null}
      {report ? (
        <p className="text-sm text-slate-500">
          {report.note ? `${report.note} ` : ''}Updated {formatDateTime(report.generatedAt)}.
        </p>
      ) : null}
    </div>
  );
}
