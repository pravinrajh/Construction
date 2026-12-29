import { AimOutlined, FundOutlined, PercentageOutlined, TrophyFilled } from '@ant-design/icons';
import {
  OPPORTUNITY_STAGE_LABELS,
  OPPORTUNITY_STAGES,
  type LeadOwnerOption,
  type OpportunityStage,
  type OpportunitySummary,
  type OpportunityView,
} from '@sipl/shared';
import { Input, Select, Table } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageTitle, StagePill } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDisplayDate, formatInrWhole } from '@/modules/leads/format';
import { fetchLeadOwners } from '@/modules/leads/services/lead-api';
import { fetchOpportunities, fetchOpportunitySummary } from '@/modules/opportunities/services/opportunity-api';

export function OpportunityListPage() {
  const navigate = useNavigate();
  const [summary, setSummary] = useState<OpportunitySummary | null>(null);
  const [rows, setRows] = useState<OpportunityView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [stage, setStage] = useState<OpportunityStage | undefined>(undefined);
  const [ownerUserId, setOwnerUserId] = useState<string | undefined>(undefined);
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchLeadOwners()
      .then(setOwners)
      .catch(() => undefined);
    void fetchOpportunitySummary()
      .then(setSummary)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => {
      window.clearTimeout(timer);
    };
  }, [search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params: Record<string, string | number> = { page, pageSize };
    if (query) params.q = query;
    if (stage) params.stage = stage;
    if (ownerUserId) params.ownerUserId = ownerUserId;
    void fetchOpportunities(params)
      .then((result) => {
        if (active) {
          setRows(result.opportunities);
          setTotal(result.total);
          setError(null);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(readApiError(reason, 'Unable to load opportunities.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, pageSize, query, stage, ownerUserId]);

  const cards = [
    { key: 'pipeline', label: 'Open pipeline', value: formatInrWhole(summary?.pipelineValue ?? null), caption: `${summary?.open ?? 0} open opportunities`, tone: 'navy', icon: <FundOutlined /> },
    { key: 'weighted', label: 'Weighted value', value: formatInrWhole(summary?.weightedValue ?? null), caption: 'Value × probability', tone: 'blue', icon: <PercentageOutlined /> },
    { key: 'won', label: 'WIN value', value: formatInrWhole(summary?.wonValue ?? null), caption: `${summary?.won ?? 0} won`, tone: 'green', icon: <TrophyFilled /> },
    { key: 'rate', label: 'Win rate', value: summary?.winRate === null || summary === null ? '—' : `${summary.winRate}%`, caption: `${summary?.won ?? 0} WIN · ${summary?.lost ?? 0} LOSS`, tone: 'gold', icon: <AimOutlined /> },
  ];

  return (
    <div className="space-y-4">
      <PageTitle title="Opportunities" subtitle="Qualified leads in pursuit. Each keeps its original Lead Code." />

      <div className="stat-grid stat-grid-4">
        {cards.map((card) => (
          <div key={card.key} className={`stat-card tone-${card.tone}`} style={{ cursor: 'default' }}>
            <span className="stat-icon">{card.icon}</span>
            <span className="stat-body">
              <span className="stat-label">{card.label}</span>
              <span className="stat-value stat-value-sm">{card.value}</span>
              <span className="stat-meta">{card.caption}</span>
            </span>
          </div>
        ))}
      </div>

      <div className="stage-chips" role="group" aria-label="Filter by stage">
        <button type="button" className={stage ? undefined : 'is-on'} onClick={() => { setStage(undefined); setPage(1); }}>
          All <span>{summary?.total ?? 0}</span>
        </button>
        {OPPORTUNITY_STAGES.map((item) => (
          <button
            key={item}
            type="button"
            className={stage === item ? 'is-on' : undefined}
            onClick={() => {
              setStage(stage === item ? undefined : item);
              setPage(1);
            }}
          >
            {OPPORTUNITY_STAGE_LABELS[item]} <span>{summary?.byStage[item]?.count ?? 0}</span>
          </button>
        ))}
      </div>

      <section className="table-card">
        <div className="lead-filters lead-filters-2">
          <Input allowClear placeholder="Search opportunity, lead code, client or project" value={search} onChange={(event) => setSearch(event.target.value)} />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="All owners"
            value={ownerUserId}
            onChange={(value) => {
              setOwnerUserId(value);
              setPage(1);
            }}
            options={owners.map((owner) => ({ value: owner.id, label: owner.name }))}
          />
        </div>
        {error ? <p className="px-4 pt-3 text-sm text-red-600">{error}</p> : null}
        <Table<OpportunityView>
          className="lead-table"
          rowKey="id"
          loading={loading}
          dataSource={rows}
          scroll={{ x: 1100 }}
          onRow={(row) => ({ onClick: () => navigate(`/bd/opportunities/${row.id}`), style: { cursor: 'pointer' } })}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (count) => `${count} opportunities`,
            onChange: (nextPage, nextSize) => {
              setPage(nextSize !== pageSize ? 1 : nextPage);
              setPageSize(nextSize);
            },
          }}
          locale={{ emptyText: 'No opportunities yet. Convert a qualified lead from its detail page.' }}
          columns={[
            {
              title: 'Opportunity',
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
            { title: 'Stage', key: 'stage', width: 150, render: (_value, row) => <StagePill stage={row.stage} /> },
            { title: 'Estimated value', key: 'value', align: 'right', width: 150, render: (_value, row) => <span className="money">{formatInrWhole(row.estimatedValue)}</span> },
            { title: 'Probability', key: 'probability', align: 'right', width: 110, render: (_value, row) => `${row.probability}%` },
            { title: 'Weighted', key: 'weighted', align: 'right', width: 140, render: (_value, row) => formatInrWhole(row.weightedValue) },
            { title: 'Expected closure', key: 'closure', width: 150, render: (_value, row) => formatDisplayDate(row.expectedClosureDate) },
            { title: 'Owner', key: 'owner', width: 150, render: (_value, row) => row.owner.name },
          ]}
        />
      </section>
    </div>
  );
}
