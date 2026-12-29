import { CloseCircleFilled, FileTextOutlined, HourglassOutlined, TrophyFilled } from '@ant-design/icons';
import { TENDER_STATUS_LABELS, TENDER_STATUSES, type TenderStatus, type TenderSummary, type TenderView } from '@sipl/shared';
import { Input, Select, Table } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PackageTag, PageTitle, TenderStatusPill } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDisplayDate, formatInrWhole, todayIso } from '@/modules/leads/format';
import { fetchTenderSummary, fetchTenders } from '@/modules/tenders/services/tender-api';

export function TenderListPage() {
  const navigate = useNavigate();
  const [summary, setSummary] = useState<TenderSummary | null>(null);
  const [rows, setRows] = useState<TenderView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<TenderStatus | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchTenderSummary()
      .then(setSummary)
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
    void fetchTenders(params)
      .then((result) => {
        if (active) {
          setRows(result.tenders);
          setTotal(result.total);
          setError(null);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(readApiError(reason, 'Unable to load tenders.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, pageSize, query, status]);

  const cards: { key: string; label: string; value: number; tone: string; icon: React.ReactNode; filter: TenderStatus | undefined; caption: string }[] = [
    { key: 'open', label: 'Open tenders', value: summary?.open ?? 0, tone: 'navy', icon: <FileTextOutlined />, filter: undefined, caption: `${summary?.total ?? 0} in register` },
    { key: 'pending', label: 'Pending client decision', value: summary?.pendingDecision ?? 0, tone: 'gold', icon: <HourglassOutlined />, filter: 'SUBMITTED', caption: 'Submitted, clarification or negotiation' },
    { key: 'won', label: 'WIN', value: summary?.won ?? 0, tone: 'green', icon: <TrophyFilled />, filter: 'WON', caption: 'Ready for project setup' },
    { key: 'lost', label: 'LOSS', value: summary?.lost ?? 0, tone: 'red', icon: <CloseCircleFilled />, filter: 'LOST', caption: 'With recorded loss reason' },
  ];
  const today = todayIso();

  return (
    <div className="space-y-4">
      <PageTitle title="Tenders & Quotations" subtitle="Tender register with Interior, MEP and HVAC packages, quotation versions and client outcome." />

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

      <section className="table-card">
        <div className="lead-filters lead-filters-2">
          <Input allowClear placeholder="Search tender, lead code, client or reference" value={search} onChange={(event) => setSearch(event.target.value)} />
          <Select
            allowClear
            placeholder="All statuses"
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            options={TENDER_STATUSES.map((value) => ({ value, label: TENDER_STATUS_LABELS[value] }))}
          />
        </div>
        {error ? <p className="px-4 pt-3 text-sm text-red-600">{error}</p> : null}
        <Table<TenderView>
          className="lead-table"
          rowKey="id"
          loading={loading}
          dataSource={rows}
          scroll={{ x: 1150 }}
          onRow={(row) => ({ onClick: () => navigate(`/bd/tenders/${row.id}`), style: { cursor: 'pointer' } })}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (count) => `${count} tenders`,
            onChange: (nextPage, nextSize) => {
              setPage(nextSize !== pageSize ? 1 : nextPage);
              setPageSize(nextSize);
            },
          }}
          locale={{ emptyText: 'No tenders yet. Create one from an opportunity.' }}
          columns={[
            {
              title: 'Tender',
              key: 'code',
              width: 200,
              render: (_value, row) => (
                <span className="lead-code">
                  <button type="button">{row.code}</button>
                  <span className="lead-sub">{row.lead?.code}</span>
                </span>
              ),
            },
            {
              title: 'Title / Client',
              key: 'title',
              render: (_value, row) => (
                <span className="client-text">
                  <strong>{row.title}</strong>
                  <span>{row.lead?.companyName}</span>
                </span>
              ),
            },
            {
              title: 'Packages',
              key: 'packages',
              width: 190,
              render: (_value, row) => (
                <span className="flex flex-wrap gap-1">
                  {row.packages.map((item) => (
                    <PackageTag key={item} value={item} />
                  ))}
                </span>
              ),
            },
            {
              title: 'Latest quotation',
              key: 'quote',
              width: 180,
              align: 'right',
              render: (_value, row) =>
                row.latestQuotation ? (
                  <span className="client-text items-end">
                    <strong className="money">{formatInrWhole(row.latestQuotation.total)}</strong>
                    <span>
                      {row.latestQuotation.label} · {row.latestQuotation.status === 'DRAFT' ? 'Draft' : 'Submitted'}
                    </span>
                  </span>
                ) : (
                  <span className="text-slate-400">—</span>
                ),
            },
            {
              title: 'Submission due',
              key: 'due',
              width: 140,
              render: (_value, row) => {
                const overdue = row.submissionDueDate !== null && row.submissionDueDate < today && row.status === 'DRAFT';
                return <span className={overdue ? 'font-semibold text-red-600' : undefined}>{formatDisplayDate(row.submissionDueDate)}</span>;
              },
            },
            { title: 'Status', key: 'status', width: 150, render: (_value, row) => <TenderStatusPill status={row.status} /> },
            { title: 'Owner', key: 'owner', width: 150, render: (_value, row) => row.owner.name },
          ]}
        />
      </section>
    </div>
  );
}
