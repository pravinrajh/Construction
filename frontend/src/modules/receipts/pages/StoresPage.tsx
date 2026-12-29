import { AuditOutlined, ClockCircleOutlined, InboxOutlined, WarningOutlined } from '@ant-design/icons';
import {
  GRN_STATUS_LABELS,
  GRN_STATUSES,
  type ExpectedDelivery,
  type GrnListItem,
  type GrnStatus,
  type MaterialStatus,
  type ProjectListItem,
  type StoresSummary,
} from '@sipl/shared';
import { Alert, Button, Empty, Select, Table, Tabs } from 'antd';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { GrnBillingPill, GrnStatusPill, InspectionPill, ReturnPill } from '@/components/common/ReceiptPills';
import { useStoresAccess } from '@/modules/leads/access';
import { formatDisplayDate, formatInrWhole } from '@/modules/leads/format';
import { fetchProjects } from '@/modules/projects/services/project-api';
import { usePaged } from '@/modules/receipts/hooks/usePaged';
import { fetchExpectedDeliveries, fetchGrns, fetchMaterialStatus, fetchStoresSummary } from '@/modules/receipts/services/receipts-api';

export const qty = (value: string) => Number(value).toLocaleString('en-IN', { maximumFractionDigits: 3 });
type TabKey = 'expected' | 'grns' | 'material';

export function StoresPage() {
  const navigate = useNavigate();
  const access = useStoresAccess();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as TabKey | null) ?? 'expected';
  const [summary, setSummary] = useState<StoresSummary | null>(null);

  useEffect(() => {
    void fetchStoresSummary()
      .then(setSummary)
      .catch(() => undefined);
  }, []);

  const cards: { key: TabKey | 'review'; label: string; value: number; caption: string; tone: string; icon: ReactNode }[] = [
    { key: 'expected', label: 'Expected deliveries', value: summary?.expected ?? 0, caption: 'Released POs with balance', tone: 'blue', icon: <InboxOutlined /> },
    { key: 'expected', label: 'Overdue', value: summary?.overdue ?? 0, caption: 'Past the PO delivery date', tone: 'gold', icon: <ClockCircleOutlined /> },
    { key: 'grns', label: 'Discrepancy review', value: summary?.grns.PENDING_APPROVAL ?? 0, caption: 'Short, excess or rejected', tone: 'navy', icon: <WarningOutlined /> },
    { key: 'review', label: 'Awaiting my approval', value: summary?.awaitingMyApproval ?? 0, caption: 'GRNs you can decide', tone: 'green', icon: <AuditOutlined /> },
  ];

  return (
    <div className="space-y-4">
      <PageTitle
        title="GRN and stores"
        subtitle={`Receive material against released POs. Clean deliveries are accepted on submission; short, excess, rejected or failed-inspection deliveries go to an approver.${
          summary && summary.rules.overReceiptTolerance > 0 ? ` Over-receipt tolerance ${summary.rules.overReceiptTolerance}%.` : ' No over-receipt beyond the PO.'
        }`}
      />
      <div className="stat-grid stat-grid-4">
        {cards.map((card) => (
          <button
            key={card.label}
            type="button"
            className={`stat-card tone-${card.tone}${card.key === tab ? ' is-selected' : ''}`}
            onClick={() => setParams({ tab: card.key === 'review' ? 'grns' : card.key, ...(card.key === 'review' || card.key === 'grns' ? { status: 'PENDING_APPROVAL' } : {}) })}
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
        <Tabs
          className="px-4"
          activeKey={tab}
          onChange={(key) => setParams({ tab: key })}
          items={[
            { key: 'expected', label: 'Expected deliveries', children: <ExpectedTab canReceive={access.manage} onReceive={(poId) => navigate(`/stores/grns/new?poId=${poId}`)} /> },
            { key: 'grns', label: 'GRNs', children: <GrnsTab initialStatus={(params.get('status') as GrnStatus | null) ?? undefined} /> },
            { key: 'material', label: 'Material status', children: <MaterialTab /> },
          ]}
        />
      </section>
    </div>
  );
}

function ExpectedTab({ canReceive, onReceive }: { canReceive: boolean; onReceive: (poId: string) => void }) {
  const navigate = useNavigate();
  const [rows, setRows] = useState<ExpectedDelivery[] | null>(null);
  useEffect(() => {
    void fetchExpectedDeliveries()
      .then((result) => setRows(result.deliveries))
      .catch(() => setRows([]));
  }, []);
  return (
    <Table<ExpectedDelivery>
      rowKey={(row) => row.po.id}
      className="lead-table"
      loading={rows === null}
      dataSource={rows ?? []}
      pagination={false}
      scroll={{ x: 1000 }}
      locale={{ emptyText: 'Nothing to receive. Released purchase orders with open quantity appear here.' }}
      columns={[
        {
          title: 'PO',
          key: 'po',
          width: 200,
          render: (_v, row) => (
            <span className="lead-code">
              <button type="button" onClick={() => navigate(`/procurement/purchase-orders/${row.po.id}`)}>
                {row.po.displayCode}
              </button>
              <span className="lead-sub">{row.project?.code}</span>
            </span>
          ),
        },
        { title: 'Vendor', key: 'vendor', width: 200, ellipsis: true, render: (_v, row) => row.vendor?.name ?? '—' },
        {
          title: 'Due',
          key: 'due',
          width: 130,
          render: (_v, row) => <span className={row.overdue ? 'font-semibold text-red-600' : ''}>{formatDisplayDate(row.deliveryDate)}{row.overdue ? ' · overdue' : ''}</span>,
        },
        {
          title: 'Open quantity',
          key: 'lines',
          render: (_v, row) => (
            <ul className="text-sm">
              {row.lines.map((line) => (
                <li key={line.description}>
                  {line.description}: <strong>{qty(line.balanceQty)}</strong> of {qty(line.orderedQty)} {line.uom}
                </li>
              ))}
            </ul>
          ),
        },
        {
          title: '',
          key: 'action',
          width: 150,
          align: 'right',
          render: (_v, row) =>
            canReceive ? (
              <Button size="small" type="primary" onClick={() => onReceive(row.po.id)}>
                Record delivery
              </Button>
            ) : row.partlyReceived ? (
              <span className="text-xs text-slate-500">Part received</span>
            ) : null,
        },
      ]}
    />
  );
}

function GrnsTab({ initialStatus }: { initialStatus: GrnStatus | undefined }) {
  const navigate = useNavigate();
  const list = usePaged<GrnListItem>(
    (page, status) => fetchGrns({ page, pageSize: 20, ...(status ? { status } : {}) }).then((result) => ({ rows: result.grns, total: result.total })),
    0,
  );
  useEffect(() => {
    list.setStatus(initialStatus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialStatus]);
  const options = useMemo(() => GRN_STATUSES.map((value) => ({ value, label: GRN_STATUS_LABELS[value] })), []);
  return (
    <>
      <div className="lead-filters lead-filters-2 !px-0">
        <Select
          allowClear
          placeholder="All GRN statuses"
          value={list.status as GrnStatus | undefined}
          onChange={(value?: GrnStatus) => {
            list.setStatus(value);
            list.setPage(1);
          }}
          options={options}
        />
      </div>
      <Table<GrnListItem>
        rowKey="id"
        className="lead-table"
        loading={list.loading}
        dataSource={list.rows}
        scroll={{ x: 1000 }}
        onRow={(row) => ({ onClick: () => navigate(`/stores/grns/${row.id}`), style: { cursor: 'pointer' } })}
        pagination={{ current: list.page, pageSize: 20, total: list.total, onChange: list.setPage, showTotal: (value) => `${value} GRNs` }}
        locale={{ emptyText: 'No GRNs yet.' }}
        columns={[
          {
            title: 'GRN',
            key: 'code',
            width: 200,
            render: (_v, row) => (
              <span className="lead-code">
                <button type="button">{row.code}</button>
                <span className="lead-sub">
                  {formatDisplayDate(row.receiptDate)} · DC {row.deliveryNote}
                </span>
              </span>
            ),
          },
          {
            title: 'PO / vendor',
            key: 'po',
            ellipsis: true,
            render: (_v, row) => (
              <span className="client-text">
                <strong>{row.po?.displayCode}</strong>
                <span>
                  {row.vendor?.name} · {row.project?.code}
                </span>
              </span>
            ),
          },
          { title: 'Accepted value', key: 'value', width: 140, align: 'right', render: (_v, row) => <span className="money">{formatInrWhole(row.acceptedValue)}</span> },
          { title: 'Invoice', key: 'billing', width: 130, render: (_v, row) => <GrnBillingPill status={row.billing} /> },
          {
            title: 'Status',
            key: 'status',
            width: 230,
            render: (_v, row) => (
              <span className="flex flex-wrap gap-1">
                <GrnStatusPill status={row.status} />
                {Number(row.rejectedQty) > 0 ? <ReturnPill status={row.returnStatus} /> : null}
                {row.status === 'DRAFT' ? <InspectionPill status={row.inspectionStatus} /> : null}
              </span>
            ),
          },
        ]}
      />
    </>
  );
}

function MaterialTab() {
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [projectId, setProjectId] = useState<string | undefined>(undefined);
  const [status, setStatus] = useState<MaterialStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void fetchProjects({ page: 1, pageSize: 100 })
      .then((result) => {
        setProjects(result.projects);
        if (result.projects[0]) setProjectId(result.projects[0].id);
      })
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!projectId) return;
    setStatus(null);
    setError(null);
    void fetchMaterialStatus(projectId)
      .then(setStatus)
      .catch(() => setError('Unable to load material status for this project.'));
  }, [projectId]);
  return (
    <>
      <div className="lead-filters lead-filters-2 !px-0">
        <Select
          showSearch
          optionFilterProp="label"
          placeholder="Choose a project"
          value={projectId}
          onChange={setProjectId}
          options={projects.map((project) => ({ value: project.id, label: `${project.code} · ${project.name}` }))}
        />
      </div>
      {error ? <Alert type="error" showIcon title={error} /> : null}
      {!projectId ? <Empty description="No projects visible to you." /> : null}
      {status ? (
        <>
          <p className="mb-2 text-xs text-slate-500">
            {status.boqVersion ? `BOQ version ${status.boqVersion.versionNumber}` : 'No approved BOQ'} · accepted quantity counts approved GRNs only; quantity in discrepancy review is shown
            separately.
          </p>
          <Table
            rowKey="key"
            size="small"
            pagination={false}
            dataSource={status.rows}
            scroll={{ x: 900 }}
            columns={[
              {
                title: 'Item',
                key: 'item',
                render: (_v, row) => (
                  <span className="client-text">
                    <strong>
                      {row.itemNo ? `${row.itemNo}. ` : ''}
                      {row.description}
                    </strong>
                    <span>{row.nonBoq ? 'Non-BOQ' : row.uom}</span>
                  </span>
                ),
              },
              { title: 'BOQ', key: 'boq', width: 100, align: 'right', render: (_v, row) => (row.boqQty === null ? '—' : qty(row.boqQty)) },
              { title: 'Ordered', key: 'ordered', width: 100, align: 'right', render: (_v, row) => qty(row.orderedQty) },
              {
                title: 'Accepted',
                key: 'accepted',
                width: 120,
                align: 'right',
                render: (_v, row) => (
                  <span className="flex flex-col items-end">
                    <strong>{qty(row.acceptedQty)}</strong>
                    {Number(row.pendingQty) > 0 ? <span className="text-xs text-amber-700">+{qty(row.pendingQty)} in review</span> : null}
                  </span>
                ),
              },
              { title: 'Rejected', key: 'rejected', width: 100, align: 'right', render: (_v, row) => (Number(row.rejectedQty) > 0 ? <span className="text-red-600">{qty(row.rejectedQty)}</span> : '0') },
              { title: 'To receive', key: 'toReceive', width: 110, align: 'right', render: (_v, row) => qty(row.toReceiveQty) },
              { title: 'BOQ balance', key: 'boqBalance', width: 120, align: 'right', render: (_v, row) => (row.boqBalanceQty === null ? '—' : qty(row.boqBalanceQty)) },
            ]}
          />
        </>
      ) : null}
    </>
  );
}

