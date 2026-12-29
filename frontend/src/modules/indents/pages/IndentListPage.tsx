import { AuditOutlined, CheckCircleFilled, EditOutlined, HourglassOutlined, PlusOutlined } from '@ant-design/icons';
import { INDENT_STATUS_LABELS, INDENT_STATUSES, type IndentApprovalItem, type IndentListItem, type IndentStatus, type IndentSummary } from '@sipl/shared';
import { Button, Input, Select, Table } from 'antd';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { IndentStatusPill, VarianceFlagPill } from '@/components/common/IndentPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDateTime, formatDisplayDate, formatInrWhole } from '@/modules/leads/format';
import { fetchIndentQueue, fetchIndentSummary, fetchIndents } from '@/modules/indents/services/indent-api';

export function IndentListPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const projectId = params.get('projectId') ?? undefined;
  const [summary, setSummary] = useState<IndentSummary | null>(null);
  const [queue, setQueue] = useState<IndentApprovalItem[]>([]);
  const [rows, setRows] = useState<IndentListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<IndentStatus | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchIndentSummary()
      .then(setSummary)
      .catch(() => undefined);
    void fetchIndentQueue()
      .then(setQueue)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const filters: Record<string, string | number> = { page, pageSize: 20 };
    if (query) filters.q = query;
    if (status) filters.status = status;
    if (projectId) filters.projectId = projectId;
    void fetchIndents(filters)
      .then((result) => {
        if (active) {
          setRows(result.indents);
          setTotal(result.total);
          setError(null);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(readApiError(reason, 'Unable to load indents.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, query, status, projectId]);

  const count = (key: IndentStatus) => summary?.byStatus[key] ?? 0;
  const cards: { key: string; label: string; value: number; caption: string; tone: string; icon: ReactNode; filter?: IndentStatus }[] = [
    { key: 'mine', label: 'Awaiting my approval', value: summary?.awaitingMyApproval ?? 0, caption: 'Decisions assigned to you', tone: 'navy', icon: <AuditOutlined /> },
    { key: 'pending', label: 'In approval', value: count('PENDING_APPROVAL'), caption: 'Moving through the route', tone: 'gold', icon: <HourglassOutlined />, filter: 'PENDING_APPROVAL' },
    { key: 'approved', label: 'Approved', value: count('APPROVED'), caption: 'Ready for procurement', tone: 'green', icon: <CheckCircleFilled />, filter: 'APPROVED' },
    { key: 'draft', label: 'Drafts', value: count('DRAFT'), caption: 'Not submitted yet', tone: 'blue', icon: <EditOutlined />, filter: 'DRAFT' },
  ];

  return (
    <div className="space-y-4">
      <PageTitle
        title="Indents"
        subtitle={
          summary
            ? `Material requests against the approved BOQ. Over ${summary.rules.threshold}% ${summary.rules.basis === 'LINE' ? 'on a BOQ line' : 'of project BOQ value'} or non-BOQ items need Director/MD approval.`
            : 'Material requests against the approved BOQ.'
        }
        actions={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate(`/indents/new${projectId ? `?projectId=${projectId}` : ''}`)}>
            New indent
          </Button>
        }
      />
      <div className="stat-grid stat-grid-4">
        {cards.map((card) => (
          <button
            key={card.key}
            type="button"
            className={`stat-card tone-${card.tone}${card.filter && status === card.filter ? ' is-selected' : ''}`}
            onClick={() => {
              if (!card.filter) return;
              setStatus(status === card.filter ? undefined : card.filter);
              setPage(1);
            }}
          >
            <span className="stat-icon">{card.icon}</span>
            <span className="stat-body">
              <span className="stat-label">{card.label}</span>
              <span className="stat-value">{summary ? card.value : '–'}</span>
              <span className="stat-meta">{card.caption}</span>
            </span>
          </button>
        ))}
      </div>

      {queue.length > 0 ? (
        <section className="panel approval-panel">
          <header className="panel-head">
            <AuditOutlined className="panel-head-icon" />
            <div>
              <h2>Awaiting your approval</h2>
              <small>Indents at a stage you can decide</small>
            </div>
          </header>
          <ul>
            {queue.map((item) => (
              <li key={item.id}>
                <span className="client-text">
                  <strong>
                    {item.code} · {item.project?.code} · {formatInrWhole(item.estimatedValue)}
                  </strong>
                  <span>
                    {item.reason} · since {formatDateTime(item.waitingSince)}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <VarianceFlagPill flag={item.varianceFlag} />
                  <span className="role-tag">{item.stageLabel}</span>
                  <Button size="small" type="primary" onClick={() => navigate(`/indents/${item.id}`)}>
                    Review
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="table-card">
        <div className="lead-filters lead-filters-2">
          <Input allowClear placeholder="Search indent code, purpose or project" value={search} onChange={(event) => setSearch(event.target.value)} />
          <Select
            allowClear
            placeholder="All statuses"
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            options={INDENT_STATUSES.map((value) => ({ value, label: INDENT_STATUS_LABELS[value] }))}
          />
        </div>
        {error ? <p className="px-4 pt-3 text-sm text-red-600">{error}</p> : null}
        <Table<IndentListItem>
          className="lead-table"
          rowKey="id"
          loading={loading}
          dataSource={rows}
          scroll={{ x: 1000 }}
          onRow={(row) => ({ onClick: () => navigate(`/indents/${row.id}`), style: { cursor: 'pointer' } })}
          pagination={{ current: page, pageSize: 20, total, showTotal: (value) => `${value} indents`, onChange: setPage }}
          locale={{ emptyText: 'No indents yet.' }}
          columns={[
            {
              title: 'Indent',
              key: 'code',
              width: 200,
              render: (_v, row) => (
                <span className="lead-code">
                  <button type="button">{row.code}</button>
                  <span className="lead-sub">{row.project?.code}</span>
                </span>
              ),
            },
            { title: 'Purpose', dataIndex: 'purpose', key: 'purpose', ellipsis: true },
            { title: 'Required by', key: 'by', width: 130, render: (_v, row) => formatDisplayDate(row.requiredBy) },
            { title: 'Value', key: 'value', width: 130, align: 'right', render: (_v, row) => <span className="money">{formatInrWhole(row.estimatedValue)}</span> },
            { title: 'Check', key: 'flag', width: 160, render: (_v, row) => <VarianceFlagPill flag={row.varianceFlag} /> },
            {
              title: 'Status',
              key: 'status',
              width: 200,
              render: (_v, row) => (
                <span className="flex flex-col gap-1">
                  <IndentStatusPill status={row.status} />
                  {row.waitingFor ? <span className="text-xs text-slate-500">Waiting for {row.waitingFor}</span> : null}
                </span>
              ),
            },
            { title: 'Raised by', key: 'raised', width: 150, render: (_v, row) => row.raisedBy.name },
          ]}
        />
      </section>
    </div>
  );
}
