import { AuditOutlined, CheckCircleFilled, PauseCircleOutlined, RocketOutlined, WarningOutlined } from '@ant-design/icons';
import {
  PROJECT_STATUS_LABELS,
  PROJECT_STATUSES,
  type ApprovalQueueItem,
  type ProjectListItem,
  type ProjectStatus,
  type ProjectSummary,
} from '@sipl/shared';
import { Button, Input, Select, Table } from 'antd';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { ProgressBar, ProjectStatusPill, RoleTag } from '@/components/common/ProjectPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDateTime, formatDisplayDate, formatInrWhole } from '@/modules/leads/format';
import { fetchApprovalQueue, fetchProjectSummary, fetchProjects } from '@/modules/projects/services/project-api';

export function ProjectListPage() {
  const navigate = useNavigate();
  const [summary, setSummary] = useState<ProjectSummary | null>(null);
  const [queue, setQueue] = useState<ApprovalQueueItem[]>([]);
  const [rows, setRows] = useState<ProjectListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<ProjectStatus | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchProjectSummary()
      .then(setSummary)
      .catch(() => undefined);
    void fetchApprovalQueue()
      .then((result) => setQueue(result.projects))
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
    const params: Record<string, string | number> = { page, pageSize };
    if (query) params.q = query;
    if (status) params.status = status;
    void fetchProjects(params)
      .then((result) => {
        if (active) {
          setRows(result.projects);
          setTotal(result.total);
          setError(null);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(readApiError(reason, 'Unable to load projects.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, pageSize, query, status]);

  const count = (key: ProjectStatus) => summary?.byStatus[key]?.count ?? 0;
  const cards: { key: string; label: string; value: number; caption: string; tone: string; icon: ReactNode; filter?: ProjectStatus }[] = [
    { key: 'active', label: 'Active projects', value: count('ACTIVE'), caption: `${formatInrWhole(summary?.byStatus.ACTIVE?.value ?? '0')} contract value`, tone: 'navy', icon: <RocketOutlined />, filter: 'ACTIVE' },
    { key: 'approval', label: 'In setup approval', value: count('PENDING_PM_APPROVAL') + count('PENDING_PH_APPROVAL'), caption: `${count('DRAFT')} draft`, tone: 'gold', icon: <AuditOutlined /> },
    { key: 'hold', label: 'On hold', value: count('ON_HOLD'), caption: 'Waiting to resume', tone: 'blue', icon: <PauseCircleOutlined />, filter: 'ON_HOLD' },
    { key: 'done', label: 'Completed', value: count('COMPLETED') + count('CLOSED'), caption: `${count('CLOSED')} closed`, tone: 'green', icon: <CheckCircleFilled />, filter: 'COMPLETED' },
  ];

  return (
    <div className="space-y-4">
      <PageTitle
        title="Projects"
        subtitle={
          summary?.scope === 'ASSIGNED'
            ? 'Projects you are assigned to. Ask a project administrator if one is missing.'
            : `All company projects · portfolio ${formatInrWhole(summary?.portfolioValue ?? '0')} before tax.`
        }
      />

      <div className="stat-grid stat-grid-4">
        {cards.map((card) => (
          <button
            key={card.key}
            type="button"
            className={`stat-card tone-${card.tone}${card.filter && status === card.filter ? ' is-selected' : ''}`}
            onClick={() => {
              setStatus(card.filter && status !== card.filter ? card.filter : undefined);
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
              <small>Project setup decisions assigned to you</small>
            </div>
          </header>
          <ul>
            {queue.map((item) => (
              <li key={item.id}>
                <span className="client-text">
                  <strong>
                    {item.code} · {item.name}
                  </strong>
                  <span>
                    {item.clientName} · {formatInrWhole(item.contractValue)} · waiting since {formatDateTime(item.waitingSince)}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <RoleTag role={item.stage} />
                  <Button type="primary" size="small" onClick={() => navigate(`/projects/${item.id}`)}>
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
          <Input allowClear placeholder="Search project, client, city or tender code" value={search} onChange={(event) => setSearch(event.target.value)} />
          <Select
            allowClear
            placeholder="All statuses"
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            options={PROJECT_STATUSES.map((value) => ({ value, label: PROJECT_STATUS_LABELS[value] }))}
          />
        </div>
        {error ? <p className="px-4 pt-3 text-sm text-red-600">{error}</p> : null}
        <Table<ProjectListItem>
          className="lead-table"
          rowKey="id"
          loading={loading}
          dataSource={rows}
          scroll={{ x: 1200 }}
          onRow={(row) => ({ onClick: () => navigate(`/projects/${row.id}`), style: { cursor: 'pointer' } })}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (value) => `${value} projects`,
            onChange: (nextPage, nextSize) => {
              setPage(nextSize !== pageSize ? 1 : nextPage);
              setPageSize(nextSize);
            },
          }}
          locale={{
            emptyText:
              summary?.scope === 'ASSIGNED' ? 'You are not assigned to any project yet.' : 'No projects yet. Create one from a tender recorded as WIN.',
          }}
          columns={[
            {
              title: 'Project',
              key: 'code',
              width: 230,
              render: (_value, row) => (
                <span className="lead-code">
                  <button type="button">{row.code}</button>
                  <span className="lead-sub">{row.name}</span>
                </span>
              ),
            },
            {
              title: 'Client / Site',
              key: 'client',
              render: (_value, row) => (
                <span className="client-text">
                  <strong>{row.clientName}</strong>
                  <span>{row.city ?? '—'}</span>
                </span>
              ),
            },
            { title: 'Status', key: 'status', width: 180, render: (_value, row) => <ProjectStatusPill status={row.status} /> },
            {
              title: 'Contract value',
              key: 'value',
              width: 150,
              align: 'right',
              render: (_value, row) => <span className="money">{formatInrWhole(row.contractValue)}</span>,
            },
            {
              title: 'Progress',
              key: 'progress',
              width: 170,
              render: (_value, row) => (
                <span className="flex flex-col gap-1">
                  <ProgressBar value={row.progress} delayed={row.delayedMilestones > 0} />
                  {row.delayedMilestones > 0 || row.openRisks > 0 ? (
                    <span className="text-xs text-red-600">
                      <WarningOutlined /> {row.delayedMilestones > 0 ? `${row.delayedMilestones} delayed` : ''}
                      {row.delayedMilestones > 0 && row.openRisks > 0 ? ' · ' : ''}
                      {row.openRisks > 0 ? `${row.openRisks} open risk${row.openRisks === 1 ? '' : 's'}` : ''}
                    </span>
                  ) : null}
                </span>
              ),
            },
            {
              title: 'Team',
              key: 'team',
              width: 220,
              render: (_value, row) => (
                <span className="client-text">
                  <strong>PM: {row.projectManager?.name ?? '—'}</strong>
                  <span>PH: {row.projectHead?.name ?? '—'}</span>
                </span>
              ),
            },
            {
              title: 'Schedule',
              key: 'dates',
              width: 200,
              render: (_value, row) => `${formatDisplayDate(row.startDate)} → ${formatDisplayDate(row.endDate)}`,
            },
            {
              title: 'My role',
              key: 'mine',
              width: 150,
              render: (_value, row) => (row.myRoles.length > 0 ? row.myRoles.map((role) => <RoleTag key={role} role={role} />) : '—'),
            },
          ]}
        />
      </section>
    </div>
  );
}
