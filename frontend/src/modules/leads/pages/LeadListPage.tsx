import {
  AimOutlined,
  AppstoreOutlined,
  CalendarOutlined,
  CloseCircleFilled,
  DatabaseOutlined,
  DownloadOutlined,
  EditOutlined,
  EnvironmentOutlined,
  EyeOutlined,
  HourglassOutlined,
  InboxOutlined,
  MoreOutlined,
  PlusOutlined,
  TrophyFilled,
  UnorderedListOutlined,
} from '@ant-design/icons';
import {
  LEAD_SOURCE_LABELS,
  LEAD_SOURCES,
  LEAD_STATUS_LABELS,
  LEAD_STATUSES,
  type LeadListItem,
  type LeadOwnerOption,
  type LeadSortField,
  type LeadSource,
  type LeadStatus,
  type LeadSummary,
} from '@sipl/shared';
import { Button, Dropdown, Input, Modal, Pagination, Select, Table, message } from 'antd';
import { useEffect, useMemo, useState, type Key, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAppSelector } from '@/app/store/hooks';
import { readApiError } from '@/modules/auth/services/auth-api';
import { useLeadAccess } from '@/modules/leads/access';
import { BuildingArt } from '@/modules/leads/components/BuildingArt';
import { LeadInsights } from '@/modules/leads/components/LeadInsights';
import { initialsOf, LeadStatusPill, toneOf } from '@/modules/leads/components/LeadPills';
import { formatDisplayDate, formatInrWhole, isFollowUpDue, todayIso } from '@/modules/leads/format';
import { archiveLead, fetchLeadOwners, fetchLeadSummary, fetchLeads } from '@/modules/leads/services/lead-api';

type Period = 'all' | 'today' | 'week' | 'month' | 'lastMonth' | 'quarter' | 'year' | 'custom';

const PERIOD_OPTIONS: { value: Period; label: string }[] = [
  { value: 'all', label: 'All dates' },
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'quarter', label: 'This quarter' },
  { value: 'year', label: 'This year' },
  { value: 'custom', label: 'Custom range' },
];

function iso(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function periodRange(period: Period): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (period) {
    case 'today':
      return { from: iso(now), to: iso(now) };
    case 'week': {
      const start = new Date(now);
      start.setDate(now.getDate() - ((now.getDay() + 6) % 7));
      return { from: iso(start), to: iso(now) };
    }
    case 'month':
      return { from: iso(new Date(y, m, 1)), to: iso(now) };
    case 'lastMonth':
      return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
    case 'quarter':
      return { from: iso(new Date(y, m - (m % 3), 1)), to: iso(now) };
    case 'year':
      return { from: iso(new Date(y, 0, 1)), to: iso(now) };
    default:
      return { from: '', to: '' };
  }
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) {
    return 'Good morning';
  }
  if (hour < 17) {
    return 'Good afternoon';
  }
  return 'Good evening';
}

function ClientCell({ row }: { row: LeadListItem }) {
  const tone = toneOf(row.companyName);
  return (
    <span className="client-cell">
      <span className="client-avatar" style={{ color: tone.color, background: tone.bg }}>
        {initialsOf(row.companyName)}
      </span>
      <span className="client-text">
        <strong>{row.companyName}</strong>
        <span>{row.contactPerson}</span>
      </span>
    </span>
  );
}

function csvCell(value: string | null | undefined): string {
  const text = value ?? '';
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadCsv(rows: LeadListItem[]) {
  const header = ['Lead code', 'Lead date', 'Client', 'Contact', 'Project', 'Location', 'Source', 'Owner', 'Expected value', 'Status', 'Next follow-up'];
  const lines = rows.map((row) =>
    [
      row.code,
      row.leadDate,
      row.companyName,
      row.contactPerson,
      row.projectName,
      row.location,
      LEAD_SOURCE_LABELS[row.source],
      row.owner.name,
      row.expectedValue,
      LEAD_STATUS_LABELS[row.status],
      row.nextFollowUpDate,
    ]
      .map(csvCell)
      .join(','),
  );
  const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `leads-${todayIso()}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function LeadListPage() {
  const navigate = useNavigate();
  const access = useLeadAccess();
  const user = useAppSelector((state) => state.auth.user);
  const tenant = useAppSelector((state) => state.tenant.activeTenant);
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') ?? '';

  const [summary, setSummary] = useState<LeadSummary | null>(null);
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  const [leads, setLeads] = useState<LeadListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState(urlQuery);
  const [appliedSearch, setAppliedSearch] = useState(urlQuery.trim());
  const [status, setStatus] = useState<LeadStatus | undefined>(undefined);
  const [source, setSource] = useState<LeadSource | undefined>(undefined);
  const [ownerUserId, setOwnerUserId] = useState<string | undefined>(undefined);
  const [period, setPeriod] = useState<Period>('all');
  const [leadDateFrom, setLeadDateFrom] = useState('');
  const [leadDateTo, setLeadDateTo] = useState('');
  const [followUpToday, setFollowUpToday] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [sortBy, setSortBy] = useState<LeadSortField>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [view, setView] = useState<'list' | 'grid'>('list');
  const [selectedKeys, setSelectedKeys] = useState<Key[]>([]);
  const [selectedRows, setSelectedRows] = useState<Map<string, LeadListItem>>(new Map());
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const firstName = user?.firstName ?? user?.email?.split('@')[0] ?? 'there';

  // The global header search navigates here with ?q=.
  useEffect(() => {
    setSearch(urlQuery);
  }, [urlQuery]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppliedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => {
      window.clearTimeout(timer);
    };
  }, [search]);

  useEffect(() => {
    let active = true;
    void fetchLeadOwners()
      .then((rows) => {
        if (active) {
          setOwners(rows);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const params = useMemo(() => {
    const next: Record<string, string | number | boolean> = { sortBy, sortDir, includeArchived };
    if (appliedSearch) {
      next.q = appliedSearch;
    }
    if (status) {
      next.status = status;
    }
    if (source) {
      next.source = source;
    }
    if (ownerUserId) {
      next.ownerUserId = ownerUserId;
    }
    if (leadDateFrom) {
      next.leadDateFrom = leadDateFrom;
    }
    if (leadDateTo) {
      next.leadDateTo = leadDateTo;
    }
    if (followUpToday) {
      next.followUpDate = todayIso();
    }
    return next;
  }, [appliedSearch, followUpToday, includeArchived, leadDateFrom, leadDateTo, ownerUserId, sortBy, sortDir, source, status]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void Promise.all([fetchLeadSummary(), fetchLeads({ ...params, page, pageSize })])
      .then(([nextSummary, result]) => {
        if (!active) {
          return;
        }
        setSummary(nextSummary);
        setLeads(result.leads);
        setTotal(result.total);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(readApiError(reason, 'Unable to load leads.'));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [params, page, pageSize, reloadKey]);

  const resetPage = () => {
    setPage(1);
  };

  const applyPeriod = (value: Period) => {
    setPeriod(value);
    if (value !== 'custom') {
      const range = periodRange(value);
      setLeadDateFrom(range.from);
      setLeadDateTo(range.to);
    }
    resetPage();
  };

  const exportLeads = async () => {
    if (selectedRows.size > 0) {
      downloadCsv([...selectedRows.values()]);
      return;
    }
    setExporting(true);
    try {
      const rows: LeadListItem[] = [];
      for (let nextPage = 1; ; nextPage += 1) {
        const result = await fetchLeads({ ...params, page: nextPage, pageSize: 100 });
        rows.push(...result.leads);
        if (rows.length >= result.total || result.leads.length === 0) {
          break;
        }
      }
      downloadCsv(rows);
    } catch (reason) {
      void message.error(readApiError(reason, 'Export failed.'));
    } finally {
      setExporting(false);
    }
  };

  const confirmArchive = (row: LeadListItem) => {
    Modal.confirm({
      title: `Archive ${row.code}?`,
      content: 'The lead stays in the database and can still be opened. It leaves the active list.',
      okText: 'Archive',
      okButtonProps: { danger: true },
      onOk: async () => {
        await archiveLead(row.id);
        setReloadKey((key) => key + 1);
      },
    });
  };

  const rowActions = (row: LeadListItem) => {
    const canEdit = access.update && !row.archivedAt;
    const canArchive = access.archive && !row.archivedAt;
    return (
      <span className="row-actions">
        <button
          type="button"
          className="row-action is-primary"
          aria-label={`View ${row.code}`}
          onClick={() => {
            navigate(`/bd/leads/${row.id}`);
          }}
        >
          <EyeOutlined />
        </button>
        {canEdit ? (
          <button
            type="button"
            className="row-action"
            aria-label={`Edit ${row.code}`}
            onClick={() => {
              navigate(`/bd/leads/${row.id}/edit`);
            }}
          >
            <EditOutlined />
          </button>
        ) : null}
        {canArchive ? (
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                {
                  key: 'archive',
                  icon: <InboxOutlined />,
                  label: 'Archive',
                  danger: true,
                  onClick: () => {
                    confirmArchive(row);
                  },
                },
              ],
            }}
          >
            <button type="button" className="row-action" aria-label={`More actions for ${row.code}`}>
              <MoreOutlined />
            </button>
          </Dropdown>
        ) : null}
      </span>
    );
  };

  const followUpCell = (row: LeadListItem) =>
    row.nextFollowUpDate ? (
      <span className={`icon-text${isFollowUpDue(row.nextFollowUpDate, row.status, Boolean(row.archivedAt)) ? ' is-due' : ''}`}>
        <CalendarOutlined style={{ color: '#f6a623' }} />
        {formatDisplayDate(row.nextFollowUpDate)}
      </span>
    ) : (
      <span className="text-slate-400">—</span>
    );

  const total0 = summary?.total ?? 0;
  const share = (value: number) => (total0 === 0 ? 0 : Math.round((value / total0) * 100));
  const statCards: {
    key: string;
    label: string;
    value: number;
    tone: string;
    icon: ReactNode;
    caption: string;
    filter?: LeadStatus | null;
  }[] = [
    { key: 'total', label: 'Total Leads', value: total0, tone: 'navy', icon: <DatabaseOutlined />, caption: 'Open leads', filter: null },
    { key: 'new', label: 'New Leads', value: summary?.new ?? 0, tone: 'blue', icon: <AimOutlined />, caption: 'of total', filter: 'NEW' },
    { key: 'active', label: 'In Progress', value: summary?.active ?? 0, tone: 'gold', icon: <HourglassOutlined />, caption: 'of total' },
    { key: 'won', label: 'WIN', value: summary?.won ?? 0, tone: 'green', icon: <TrophyFilled />, caption: 'of total', filter: 'WON' },
    { key: 'lost', label: 'LOSS', value: summary?.lost ?? 0, tone: 'red', icon: <CloseCircleFilled />, caption: 'of total', filter: 'LOST' },
  ];

  const pageStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const pageEnd = Math.min(page * pageSize, total);

  return (
    <div className="space-y-4">
      <section className="bd-hero">
        <div className="bd-hero-text">
          <p className="bd-hero-greet">
            {greeting()}, <strong>{firstName}</strong> 👋
          </p>
          <h1>Business Development</h1>
          <p>Track leads, change status, record WIN/LOSS and manage follow-ups.</p>
        </div>
        <BuildingArt brand={tenant?.code ?? 'MIPL'} />
        <div className="bd-period">
          <CalendarOutlined className="bd-period-icon" />
          <div>
            <div className="bd-period-label">Period</div>
            <Select<Period>
              variant="borderless"
              value={period}
              options={PERIOD_OPTIONS}
              onChange={applyPeriod}
              aria-label="Lead date period"
            />
          </div>
        </div>
      </section>

      <div className="stat-grid">
        {statCards.map((card) => {
          const clickable = card.filter !== undefined;
          const selected = clickable && (card.filter === null ? false : status === card.filter);
          const content = (
            <>
              <span className="stat-icon">{card.icon}</span>
              <span className="stat-body">
                <span className="stat-label">{card.label}</span>
                <span className="stat-value">{summary ? card.value : '–'}</span>
                <span className="stat-meta">
                  {card.key === 'total' ? (
                    <span>{card.caption}</span>
                  ) : (
                    <>
                      <span className="stat-meter">
                        <span style={{ width: `${share(card.value)}%` }} />
                      </span>
                      <span>
                        {share(card.value)}% {card.caption}
                      </span>
                    </>
                  )}
                </span>
              </span>
            </>
          );
          return clickable ? (
            <button
              key={card.key}
              type="button"
              className={`stat-card tone-${card.tone}${selected ? ' is-selected' : ''}`}
              title={card.filter ? `Show ${card.label} only` : 'Show all statuses'}
              onClick={() => {
                setStatus(card.filter === null || selected ? undefined : (card.filter ?? undefined));
                resetPage();
              }}
            >
              {content}
            </button>
          ) : (
            <div key={card.key} className={`stat-card tone-${card.tone}`} style={{ cursor: 'default' }}>
              {content}
            </div>
          );
        })}
      </div>

      <div className="lead-toolbar">
        {access.create ? (
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              navigate('/bd/leads/new');
            }}
          >
            Add Lead
          </Button>
        ) : null}
        <Button
          className={`btn-soft${followUpToday ? ' is-on' : ''}`}
          icon={<CalendarOutlined />}
          aria-pressed={followUpToday}
          onClick={() => {
            setFollowUpToday((on) => !on);
            resetPage();
          }}
        >
          Today&apos;s Follow-ups <span className="count-pill">{summary?.followUpsToday ?? 0}</span>
        </Button>
        <span className="flex-1" />
        <Button
          className="btn-soft"
          icon={<DownloadOutlined />}
          loading={exporting}
          onClick={() => {
            void exportLeads();
          }}
        >
          {selectedRows.size > 0 ? `Export (${selectedRows.size})` : 'Export'}
        </Button>
        <div className="view-toggle" role="group" aria-label="View">
          <button
            type="button"
            className={view === 'list' ? 'is-on' : undefined}
            aria-label="List view"
            aria-pressed={view === 'list'}
            onClick={() => {
              setView('list');
            }}
          >
            <UnorderedListOutlined />
          </button>
          <button
            type="button"
            className={view === 'grid' ? 'is-on' : undefined}
            aria-label="Card view"
            aria-pressed={view === 'grid'}
            onClick={() => {
              setView('grid');
            }}
          >
            <AppstoreOutlined />
          </button>
        </div>
      </div>

      <section className="table-card">
        <div className="lead-filters">
          <Input
            allowClear
            placeholder="Search code, client, project, or contact"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              if (searchParams.has('q')) {
                setSearchParams({}, { replace: true });
              }
            }}
          />
          <Select
            allowClear
            placeholder="All statuses"
            value={status}
            onChange={(value) => {
              setStatus(value);
              resetPage();
            }}
            options={LEAD_STATUSES.map((item) => ({ value: item, label: LEAD_STATUS_LABELS[item] }))}
          />
          <Select
            allowClear
            placeholder="All sources"
            value={source}
            onChange={(value) => {
              setSource(value);
              resetPage();
            }}
            options={LEAD_SOURCES.map((item) => ({ value: item, label: LEAD_SOURCE_LABELS[item] }))}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="All owners"
            value={ownerUserId}
            onChange={(value) => {
              setOwnerUserId(value);
              resetPage();
            }}
            options={owners.map((owner) => ({ value: owner.id, label: owner.name }))}
          />
          <label className="filter-check">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(event) => {
                setIncludeArchived(event.target.checked);
                resetPage();
              }}
            />
            Include archived
          </label>
          {period === 'custom' ? (
            <div className="lead-filters-dates">
              <Input
                type="date"
                aria-label="Lead date from"
                value={leadDateFrom}
                onChange={(event) => {
                  setLeadDateFrom(event.target.value);
                  resetPage();
                }}
              />
              <Input
                type="date"
                aria-label="Lead date to"
                value={leadDateTo}
                onChange={(event) => {
                  setLeadDateTo(event.target.value);
                  resetPage();
                }}
              />
            </div>
          ) : null}
        </div>

        {error ? <p className="px-4 pt-3 text-sm text-red-600">{error}</p> : null}

        {view === 'list' ? (
          <Table<LeadListItem>
            className="lead-table"
            rowKey="id"
            loading={loading}
            dataSource={leads}
            scroll={{ x: 1260 }}
            rowSelection={{
              selectedRowKeys: selectedKeys,
              preserveSelectedRowKeys: true,
              onChange: (keys, rows) => {
                setSelectedKeys(keys);
                setSelectedRows((current) => {
                  const next = new Map<string, LeadListItem>();
                  for (const key of keys) {
                    const row = rows.find((item) => item?.id === key) ?? current.get(String(key));
                    if (row) {
                      next.set(row.id, row);
                    }
                  }
                  return next;
                });
              },
            }}
            pagination={false}
            onChange={(_pagination, _filters, sorter) => {
              const activeSorter = Array.isArray(sorter) ? sorter[0] : sorter;
              const field = typeof activeSorter?.columnKey === 'string' ? activeSorter.columnKey : '';
              const allowed: LeadSortField[] = ['code', 'companyName', 'projectName', 'expectedValue', 'status', 'nextFollowUpDate'];
              if (activeSorter?.order && allowed.includes(field as LeadSortField)) {
                setSortBy(field as LeadSortField);
                setSortDir(activeSorter.order === 'ascend' ? 'asc' : 'desc');
              } else {
                setSortBy('createdAt');
                setSortDir('desc');
              }
              resetPage();
            }}
            columns={[
              {
                title: 'Lead Code',
                dataIndex: 'code',
                key: 'code',
                sorter: true,
                width: 185,
                render: (_value, row) => (
                  <span className="lead-code">
                    <button
                      type="button"
                      onClick={() => {
                        navigate(`/bd/leads/${row.id}`);
                      }}
                    >
                      {row.code}
                    </button>
                    <span className="lead-sub">
                      <CalendarOutlined /> {formatDisplayDate(row.leadDate)}
                    </span>
                  </span>
                ),
              },
              {
                title: 'Client / Company',
                dataIndex: 'companyName',
                key: 'companyName',
                sorter: true,
                width: 210,
                render: (_value, row) => <ClientCell row={row} />,
              },
              { title: 'Project Name', dataIndex: 'projectName', key: 'projectName', sorter: true, ellipsis: true },
              {
                title: 'Location',
                dataIndex: 'location',
                key: 'location',
                width: 150,
                ellipsis: true,
                render: (value: string | null) =>
                  value ? (
                    <span className="icon-text">
                      <EnvironmentOutlined />
                      {value}
                    </span>
                  ) : (
                    <span className="text-slate-400">—</span>
                  ),
              },
              {
                title: 'Expected Value',
                dataIndex: 'expectedValue',
                key: 'expectedValue',
                sorter: true,
                align: 'right',
                width: 135,
                render: (value: string | null) => <span className="money">{formatInrWhole(value)}</span>,
              },
              {
                title: 'Status',
                dataIndex: 'status',
                key: 'status',
                sorter: true,
                width: 140,
                render: (value: LeadStatus, row) => <LeadStatusPill status={value} archived={Boolean(row.archivedAt)} />,
              },
              {
                title: 'Next Follow-up',
                width: 150,
                dataIndex: 'nextFollowUpDate',
                key: 'nextFollowUpDate',
                sorter: true,
                render: (_value, row) => followUpCell(row),
              },
              {
                title: 'Actions',
                key: 'actions',
                width: 130,
                align: 'center',
                render: (_value, row) => rowActions(row),
              },
            ]}
            locale={{ emptyText: 'No leads match these filters.' }}
          />
        ) : (
          <div className="lead-cards">
            {leads.length === 0 && !loading ? <p className="text-sm text-slate-500">No leads match these filters.</p> : null}
            {leads.map((row) => (
              <article key={row.id} className="lead-card">
                <div className="lead-card-row">
                  <span className="lead-code">
                    <button
                      type="button"
                      onClick={() => {
                        navigate(`/bd/leads/${row.id}`);
                      }}
                    >
                      {row.code}
                    </button>
                    <span className="lead-sub">
                      <CalendarOutlined /> {formatDisplayDate(row.leadDate)}
                    </span>
                  </span>
                  <LeadStatusPill status={row.status} archived={Boolean(row.archivedAt)} />
                </div>
                <ClientCell row={row} />
                <div className="text-sm font-semibold text-slate-700">{row.projectName}</div>
                <div className="lead-card-row text-sm">
                  {row.location ? (
                    <span className="icon-text">
                      <EnvironmentOutlined />
                      {row.location}
                    </span>
                  ) : (
                    <span />
                  )}
                  <span className="money">{formatInrWhole(row.expectedValue)}</span>
                </div>
                <div className="lead-card-row text-sm">
                  {followUpCell(row)}
                  {rowActions(row)}
                </div>
              </article>
            ))}
          </div>
        )}

        <div className="lead-card-foot">
          <span className="text-sm font-medium text-slate-600">
            Showing {pageStart} to {pageEnd} of {total} leads
          </span>
          <Pagination
            current={page}
            pageSize={pageSize}
            total={total}
            showSizeChanger
            pageSizeOptions={[5, 10, 20, 50, 100]}
            onChange={(nextPage, nextSize) => {
              setPage(nextSize !== pageSize ? 1 : nextPage);
              setPageSize(nextSize);
            }}
          />
        </div>
      </section>

      {summary ? <LeadInsights summary={summary} /> : null}
    </div>
  );
}
