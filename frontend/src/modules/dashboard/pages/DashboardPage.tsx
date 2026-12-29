import {
  AlertFilled,
  AppstoreOutlined,
  ArrowRightOutlined,
  CalendarOutlined,
  CheckCircleFilled,
  FileDoneOutlined,
  FileTextOutlined,
  FormOutlined,
  FundOutlined,
  IdcardOutlined,
  InboxOutlined,
  LineChartOutlined,
  NodeIndexOutlined,
  PlusOutlined,
  ScheduleOutlined,
  ShoppingCartOutlined,
  TeamOutlined,
  TrophyOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import type { DashboardChart, DashboardFlow, DashboardOverview, DashboardSection, DashboardTable, DashboardTile, ReportColumnType, ReportRow } from '@sipl/shared';
import { Alert, Button, Skeleton, Table } from 'antd';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAppSelector } from '@/app/store/hooks';
import { StatusText, isNumeric } from '@/components/common/ReportParts';
import { readApiError } from '@/modules/auth/services/auth-api';
import { fetchDashboard, fetchDashboardSection } from '@/modules/dashboard/services/dashboard-api';
import { useLeadAccess, useProcurementAccess, useStoresAccess } from '@/modules/leads/access';
import { formatDateTime, formatInrWhole } from '@/modules/leads/format';
import { formatCell, linkOf } from '@/modules/reports/report-format';

/** Paise only matter inside a record; the dashboard shows whole rupees. */
const show = (value: string | number | null | undefined, type: ReportColumnType) =>
  type === 'money' && value !== null && value !== undefined && value !== '' ? formatInrWhole(String(value)) : formatCell(value, type);

const TAB_ICONS: Record<string, ReactNode> = {
  management: <LineChartOutlined />,
  bd: <TrophyOutlined />,
  tenders: <FileTextOutlined />,
  projects: <AppstoreOutlined />,
  procurement: <ShoppingCartOutlined />,
  stores: <InboxOutlined />,
  accounts: <WalletOutlined />,
  hr: <IdcardOutlined />,
  me: <ScheduleOutlined />,
};

function tileIcon(tile: DashboardTile): ReactNode {
  const link = tile.link ?? '';
  if (/lead|opportunit/.test(link)) return <FundOutlined />;
  if (/project/.test(link)) return <AppstoreOutlined />;
  if (/tender/.test(link)) return <FileTextOutlined />;
  if (/deliver|grns|goods/.test(link)) return <InboxOutlined />;
  if (/invoice/.test(link)) return <FileDoneOutlined />;
  if (/^procurement|purchase/.test(link)) return <ShoppingCartOutlined />;
  if (/^hr|register|attendance|site-requests/.test(link)) return <TeamOutlined />;
  if (/leave|workspace/.test(link)) return <CalendarOutlined />;
  return tile.type === 'money' ? <WalletOutlined /> : <FileTextOutlined />;
}

function Hero({ approvals }: { approvals: DashboardOverview['approvals'] | null }) {
  const user = useAppSelector((state) => state.auth.user);
  const tenant = useAppSelector((state) => state.tenant.activeTenant);
  const leads = useLeadAccess();
  const procurement = useProcurementAccess();
  const stores = useStoresAccess();
  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const actions = [
    { to: '/bd/leads/new', label: 'New lead', icon: <PlusOutlined />, on: leads.create },
    { to: '/indents/new', label: 'New indent', icon: <FormOutlined />, on: true },
    { to: '/procurement/purchase-orders/new', label: 'New PO', icon: <ShoppingCartOutlined />, on: procurement.manage },
    { to: '/procurement/tracker', label: 'PO tracker', icon: <NodeIndexOutlined />, on: stores.read },
  ].filter((action) => action.on);
  return (
    <section className="db-hero">
      <div>
        <p>
          {now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          {tenant ? ` · ${tenant.name}` : ''}
        </p>
        <h1>
          {greeting}
          {user?.firstName ? `, ${user.firstName}` : ''}
        </h1>
        {approvals ? (
          <p>
            {approvals.total === 0 ? (
              'Nothing is waiting for your decision.'
            ) : (
              <>
                <strong>
                  {approvals.total} {approvals.total === 1 ? 'item waits' : 'items wait'} for your decision
                </strong>
                {approvals.overdue > 0 ? `, ${approvals.overdue} overdue` : ''}
              </>
            )}
          </p>
        ) : null}
      </div>
      <nav className="db-quick" aria-label="Quick actions">
        {actions.map((action) => (
          <Link key={action.to} to={action.to}>
            {action.icon} {action.label}
          </Link>
        ))}
      </nav>
    </section>
  );
}

const DECISIONS_SHOWN = 3;

function Decisions({ approvals }: { approvals: DashboardOverview['approvals'] }) {
  const [all, setAll] = useState(false);
  if (approvals.total === 0) return null;
  const items = all ? approvals.items : approvals.items.slice(0, DECISIONS_SHOWN);
  return (
    <section className="rv-panel">
      <header>
        <h2>Waiting for your decision</h2>
        {approvals.items.length > DECISIONS_SHOWN ? (
          <Button type="link" size="small" onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : `Show ${approvals.items.length === approvals.total ? 'all' : 'the oldest'} ${approvals.items.length}`}
          </Button>
        ) : null}
      </header>
      <ul className="db-decisions">
        {items.map((item) => (
          <li key={`${item.link}-${item.type}-${item.code}`}>
            <Link to={linkOf(item.link) ?? '/'}>
              <span>
                <strong>
                  {item.type} {item.code}
                </strong>
                {item.overdue ? <StatusText value="Overdue" /> : null}
              </span>
              <span>
                {item.about}
                {item.value ? <strong className="money">{formatInrWhole(item.value)}</strong> : null}
              </span>
              <small>Since {formatDateTime(item.since)}</small>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Figures that should be zero: the ones that are not get a card, the rest share one line. */
function Attention({ tiles }: { tiles: DashboardTile[] }) {
  const raised = tiles.filter((tile) => Number(tile.value) > 0);
  const clear = tiles.filter((tile) => Number(tile.value) === 0);
  if (tiles.length === 0) return null;
  return (
    <>
      {raised.length > 0 ? (
        <section className="db-attention" aria-label="Needs attention">
          {raised.map((tile) => {
            const to = linkOf(tile.link);
            const body = (
              <>
                <AlertFilled />
                <span>
                  <strong>{show(tile.value, tile.type)}</strong>
                  <span>{tile.label}</span>
                  {tile.note ? <small>{tile.note}</small> : null}
                </span>
                {to ? <ArrowRightOutlined /> : null}
              </>
            );
            return to ? (
              <Link key={tile.label} to={to} className="db-alert">
                {body}
              </Link>
            ) : (
              <div key={tile.label} className="db-alert">
                {body}
              </div>
            );
          })}
        </section>
      ) : null}
      {clear.length > 0 ? (
        <p className="db-clear">
          <CheckCircleFilled />
          {clear.map((tile) => `${tile.label}: ${show(tile.value, tile.type)}${tile.note ? ` (${tile.note})` : ''}`).join(' · ')}
        </p>
      ) : null}
    </>
  );
}

function Kpi({ tile }: { tile: DashboardTile }) {
  const to = linkOf(tile.link);
  const className = `stat-card db-kpi tone-${tile.tone}`;
  const body = (
    <>
      <span className="stat-icon">{tileIcon(tile)}</span>
      <span className="stat-body">
        <span className="stat-label">{tile.label}</span>
        <span className="stat-value">{show(tile.value, tile.type)}</span>
        {tile.note ? <span className="stat-meta">{tile.note}</span> : null}
      </span>
    </>
  );
  return to ? (
    <Link to={to} className={className}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

function More({ link, label }: { link: string | null; label: string }) {
  const to = linkOf(link);
  return to ? (
    <Link to={to} className="db-more" aria-label={`View all: ${label}`}>
      View all <ArrowRightOutlined />
    </Link>
  ) : null;
}

function Flow({ flow }: { flow: DashboardFlow }) {
  const ordered = Number(flow[0]?.value ?? 0);
  return (
    <section className="rv-panel">
      <header>
        <h2>Purchase money, order to payment</h2>
        <Link to="/procurement/tracker" className="db-more">
          PO tracker <ArrowRightOutlined />
        </Link>
      </header>
      <ol className="db-flow">
        {flow.map((step, index) => {
          const percent = ordered > 0 ? Math.round((Number(step.value) / ordered) * 100) : 0;
          return (
            <li key={step.label}>
              <Link to={linkOf(step.link) ?? '/'}>
                <span>{step.label}</span>
                <strong>{formatInrWhole(step.value)}</strong>
                <span className="rv-meter">
                  <span style={{ width: `${Math.min(100, percent)}%` }} />
                </span>
                <span>{index === 0 ? 'All approved POs' : `${percent}% of ordered`}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Chart({ chart }: { chart: DashboardChart }) {
  const percent = chart.title.endsWith('(%)');
  const max = percent ? 100 : Math.max(...chart.items.map((item) => item.value), 0);
  const total = chart.items.reduce((sum, item) => sum + item.value, 0);
  if (total === 0) return null;
  return (
    <section className="rv-panel db-bars">
      <header>
        <h2>{percent ? chart.title.replace(/ \(%\)$/, '') : chart.title}</h2>
        <More link={chart.link} label={chart.title} />
      </header>
      <ul className="rv-bars">
        {chart.items.map((item) => (
          <li key={item.label} className={`rv-bar${item.value === 0 ? ' is-zero' : ''}`}>
            <span className="rv-bar-label" title={item.label}>
              {item.label}
            </span>
            <span className="rv-bar-value">
              {percent ? `${item.value}%` : show(item.value, chart.type)}
              {percent ? null : <small>{Math.round((item.value / total) * 100)}%</small>}
            </span>
            <span className="rv-bar-track">
              <span style={{ width: `${(Math.max(item.value, 0) / max) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DataTable({ table }: { table: DashboardTable }) {
  const navigate = useNavigate();
  return (
    <section className="db-table">
      <header>
        <h2>{table.title}</h2>
        <More link={table.link} label={table.title} />
      </header>
      <Table<ReportRow>
        size="middle"
        pagination={false}
        rowKey={(row) => String(table.rows.indexOf(row))}
        dataSource={table.rows}
        scroll={{ x: table.columns.length * 105 }}
        onRow={(row) => {
          const to = linkOf(row._link);
          return to ? { className: 'rv-row-link', onClick: () => navigate(to) } : {};
        }}
        columns={table.columns.map((column, index) => ({
          title: column.label,
          key: column.key,
          align: isNumeric(column) ? ('right' as const) : ('left' as const),
          render: (_value: unknown, row: ReportRow) => {
            const value = row[column.key];
            const text = show(value, column.type);
            const link = index === 0 ? linkOf(row._link) : null;
            if (link) {
              return (
                <Link to={link} className="db-code" onClick={(event) => event.stopPropagation()}>
                  {text}
                </Link>
              );
            }
            if (column.type === 'status' && value) return <StatusText value={text} />;
            if (column.type === 'percent' && value !== null && value !== undefined && value !== '') {
              return (
                <>
                  {text}
                  <span className="rv-meter">
                    <span style={{ width: `${Math.min(100, Math.max(0, Number(value)))}%` }} />
                  </span>
                </>
              );
            }
            return isNumeric(column) || column.type === 'date' ? <span className="whitespace-nowrap tabular-nums">{text}</span> : text;
          },
        }))}
      />
    </section>
  );
}

function SectionView({ section }: { section: DashboardSection }) {
  const kpis = section.tiles.filter((tile) => !tile.alert);
  const charts = section.charts.filter((chart) => chart.items.some((item) => item.value > 0));
  const filled = section.tables.filter((table) => table.rows.length > 0);
  // An empty list whose figure is already in the green line is not repeated.
  const cleared = new Set(section.tiles.filter((tile) => tile.alert && Number(tile.value) === 0).map((tile) => tile.link));
  const empty = section.tables.filter((table) => table.rows.length === 0 && !cleared.has(table.link));
  return (
    <>
      <Attention tiles={section.tiles.filter((tile) => tile.alert)} />
      {kpis.length > 0 ? (
        <div className="db-kpis">
          {kpis.map((tile) => (
            <Kpi key={tile.label} tile={tile} />
          ))}
        </div>
      ) : null}
      {section.flow ? <Flow flow={section.flow} /> : null}
      {charts.length > 0 ? (
        <div className={`rv-panels${charts.length === 1 ? ' is-single' : ''}`}>
          {charts.map((chart) => (
            <Chart key={chart.title} chart={chart} />
          ))}
        </div>
      ) : null}
      {filled.map((table) => (
        <DataTable key={table.title} table={table} />
      ))}
      {empty.map((table) => (
        <p key={table.title} className="db-clear">
          <CheckCircleFilled />
          {table.title}: {table.empty}
        </p>
      ))}
    </>
  );
}

/** Home: one dashboard per department the person works with (BRD section 11). */
export function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [section, setSection] = useState<DashboardSection | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void fetchDashboard()
      .then(setOverview)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load the dashboard.')));
  }, []);
  const wanted = params.get('view');
  const active = overview?.sections.some((item) => item.key === wanted) ? wanted! : (overview?.sections[0]?.key ?? null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    setSection(null);
    setError(null);
    void fetchDashboardSection(active)
      .then((next) => live && setSection(next))
      .catch((reason: unknown) => live && setError(readApiError(reason, 'Unable to load this dashboard.')));
    return () => {
      live = false;
    };
  }, [active]);

  return (
    <div className="db-page">
      <Hero approvals={overview?.approvals ?? null} />
      {overview ? <Decisions approvals={overview.approvals} /> : null}
      {overview && overview.sections.length > 1 ? (
        <nav className="db-tabs" aria-label="Dashboards">
          {overview.sections.map((item) => (
            <button key={item.key} type="button" aria-pressed={item.key === active} onClick={() => setParams({ view: item.key }, { replace: true })}>
              {TAB_ICONS[item.key]} {item.title}
            </button>
          ))}
        </nav>
      ) : null}
      {error ? <Alert type="error" showIcon title={error} /> : null}
      {!section && !error ? <Skeleton active paragraph={{ rows: 8 }} /> : null}
      {section ? <SectionView section={section} /> : null}
    </div>
  );
}
