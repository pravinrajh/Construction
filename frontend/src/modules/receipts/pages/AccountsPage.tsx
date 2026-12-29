import { TallyTab } from '@/modules/accounting/components/TallyTab';
import { useAccountingAccess } from '@/modules/leads/access';
import { AuditOutlined, FileDoneOutlined, PlusOutlined, WalletOutlined, WarningOutlined } from '@ant-design/icons';
import {
  INVOICE_STATUS_LABELS,
  INVOICE_STATUSES,
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUSES,
  type AccountsSummary,
  type InvoiceListItem,
  type InvoiceStatus,
  type PaymentListItem,
  type PaymentStatus,
  type PendingInvoices,
  type ProjectCosts,
} from '@sipl/shared';
import { Button, Select, Table, Tabs } from 'antd';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { InvoicePaymentPill, InvoiceStatusPill, MatchPill, PaymentStatusPill } from '@/components/common/ReceiptPills';
import { formatDisplayDate, formatInrWhole } from '@/modules/leads/format';
import { PendingInvoicesTab } from '@/modules/receipts/components/PendingInvoicesTab';
import { usePaged } from '@/modules/receipts/hooks/usePaged';
import { fetchAccountsSummary, fetchInvoices, fetchPayments, fetchPendingInvoices, fetchProjectCosts } from '@/modules/receipts/services/receipts-api';

type TabKey = 'pending' | 'invoices' | 'payments' | 'vendors' | 'costs';

export function AccountsPage() {
  const ledger = useAccountingAccess();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as TabKey | null) ?? 'invoices';
  const status = params.get('status') ?? undefined;
  const [summary, setSummary] = useState<AccountsSummary | null>(null);
  const [pending, setPending] = useState<PendingInvoices | null>(null);
  const [pendingFailed, setPendingFailed] = useState(false);

  useEffect(() => {
    void fetchAccountsSummary()
      .then(setSummary)
      .catch(() => undefined);
    void fetchPendingInvoices()
      .then(setPending)
      .catch(() => setPendingFailed(true));
  }, []);

  const cards: { key: string; tab: TabKey; status?: string; label: string; value: ReactNode; caption: string; tone: string; icon: ReactNode }[] = [
    { key: 'verify', tab: 'invoices', status: 'SUBMITTED', label: 'Invoices to verify', value: summary?.toVerify ?? 0, caption: 'Matched or exception cleared', tone: 'blue', icon: <FileDoneOutlined /> },
    { key: 'hold', tab: 'invoices', status: 'ON_HOLD', label: 'Match exceptions', value: summary?.matchExceptions ?? 0, caption: 'PO / GRN / invoice differences', tone: 'gold', icon: <WarningOutlined /> },
    {
      key: 'approve',
      tab: 'payments',
      status: summary && summary.paymentsAwaitingMyApproval === 0 && summary.paymentsToRelease > 0 ? 'APPROVED' : 'REQUESTED',
      label: 'Payments',
      value: summary ? `${summary.paymentsAwaitingMyApproval} / ${summary.paymentsToRelease}` : 0,
      caption: 'Awaiting my approval / to release',
      tone: 'navy',
      icon: <AuditOutlined />,
    },
    {
      key: 'outstanding',
      tab: 'vendors',
      label: 'Outstanding',
      value: summary ? formatInrWhole(summary.outstanding) : 0,
      caption: summary ? `${formatInrWhole(summary.overdue)} overdue · ${formatInrWhole(summary.dueThisWeek)} due in 7 days` : 'Verified, not yet paid',
      tone: 'green',
      icon: <WalletOutlined />,
    },
  ];

  return (
    <div className="space-y-4">
      <PageTitle
        title="Accounts"
        subtitle="Supplier invoices are matched against the PO and accepted GRN quantity. A mismatch goes on hold for an authorised reviewer; payments need an approver other than the requester."
        actions={
          summary?.can.registerInvoice ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setParams({ tab: 'pending' })}>
              Create invoice from GRN
            </Button>
          ) : null
        }
      />
      <div className="stat-grid stat-grid-4">
        {cards.map((card) => (
          <button
            key={card.key}
            type="button"
            className={`stat-card tone-${card.tone}${card.tab === tab && (card.status ?? undefined) === status ? ' is-selected' : ''}`}
            onClick={() => setParams({ tab: card.tab, ...(card.status ? { status: card.status } : {}) })}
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
            { key: 'pending', label: `GRNs to invoice${pending?.grnCount ? ` (${pending.grnCount})` : ''}`, children: <PendingInvoicesTab pending={pending} error={pendingFailed} /> },
            { key: 'invoices', label: 'Invoices', children: <InvoicesTab status={tab === 'invoices' ? (status as InvoiceStatus | undefined) : undefined} /> },
            { key: 'payments', label: 'Payments', children: <PaymentsTab status={tab === 'payments' ? (status as PaymentStatus | undefined) : undefined} /> },
            { key: 'vendors', label: 'Vendor balances', children: <VendorBalances summary={summary} /> },
            { key: 'costs', label: 'Project costs', children: <CostsTab /> },
            ...(ledger.read ? [{ key: 'tally', label: 'TallyPrime export', children: <TallyTab /> }] : []),
          ]}
        />
      </section>
    </div>
  );
}

function InvoicesTab({ status }: { status: InvoiceStatus | undefined }) {
  const navigate = useNavigate();
  const list = usePaged<InvoiceListItem>(
    (page, current) => fetchInvoices({ page, pageSize: 20, ...(current ? { status: current } : {}) }).then((result) => ({ rows: result.invoices, total: result.total })),
    0,
  );
  useEffect(() => {
    list.setStatus(status);
    list.setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);
  const options = useMemo(() => INVOICE_STATUSES.map((value) => ({ value, label: INVOICE_STATUS_LABELS[value] })), []);
  return (
    <>
      <div className="lead-filters lead-filters-2 !px-0">
        <Select
          allowClear
          placeholder="All invoice statuses"
          value={list.status as InvoiceStatus | undefined}
          onChange={(value?: InvoiceStatus) => {
            list.setStatus(value);
            list.setPage(1);
          }}
          options={options}
        />
      </div>
      <Table<InvoiceListItem>
        rowKey="id"
        className="lead-table"
        loading={list.loading}
        dataSource={list.rows}
        scroll={{ x: 1100 }}
        onRow={(row) => ({ onClick: () => navigate(`/accounts/invoices/${row.id}`), style: { cursor: 'pointer' } })}
        pagination={{ current: list.page, pageSize: 20, total: list.total, onChange: list.setPage, showTotal: (value) => `${value} invoices` }}
        locale={{ emptyText: 'No supplier invoices yet.' }}
        columns={[
          {
            title: 'Invoice',
            key: 'code',
            width: 210,
            render: (_v, row) => (
              <span className="lead-code">
                <button type="button">{row.invoiceNo}</button>
                <span className="lead-sub">
                  {row.code} · {formatDisplayDate(row.invoiceDate)}
                </span>
              </span>
            ),
          },
          {
            title: 'Vendor / PO',
            key: 'vendor',
            ellipsis: true,
            render: (_v, row) => (
              <span className="client-text">
                <strong>{row.vendor?.name}</strong>
                <span>
                  {row.po?.displayCode} · {row.project?.code}
                </span>
              </span>
            ),
          },
          { title: 'Due', key: 'due', width: 110, render: (_v, row) => <span className={row.overdue ? 'font-semibold text-red-600' : ''}>{formatDisplayDate(row.dueDate)}</span> },
          { title: 'Amount', key: 'total', width: 130, align: 'right', render: (_v, row) => <span className="money">{formatInrWhole(row.total)}</span> },
          { title: 'Outstanding', key: 'outstanding', width: 130, align: 'right', render: (_v, row) => <span className="money">{formatInrWhole(row.outstanding)}</span> },
          {
            title: 'Status',
            key: 'status',
            width: 240,
            render: (_v, row) => (
              <span className="flex flex-wrap gap-1">
                <InvoiceStatusPill status={row.status} />
                {row.status !== 'DRAFT' ? <MatchPill status={row.matchStatus} cleared={row.exceptionApproved} /> : null}
                {row.status === 'VERIFIED' ? <InvoicePaymentPill status={row.paymentStatus} overdue={row.overdue} /> : null}
              </span>
            ),
          },
        ]}
      />
    </>
  );
}

function PaymentsTab({ status }: { status: PaymentStatus | undefined }) {
  const navigate = useNavigate();
  const list = usePaged<PaymentListItem>(
    (page, current) => fetchPayments({ page, pageSize: 20, ...(current ? { status: current } : {}) }).then((result) => ({ rows: result.payments, total: result.total })),
    0,
  );
  useEffect(() => {
    list.setStatus(status);
    list.setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);
  const options = useMemo(() => PAYMENT_STATUSES.map((value) => ({ value, label: PAYMENT_STATUS_LABELS[value] })), []);
  return (
    <>
      <div className="lead-filters lead-filters-2 !px-0">
        <Select
          allowClear
          placeholder="All payment statuses"
          value={list.status as PaymentStatus | undefined}
          onChange={(value?: PaymentStatus) => {
            list.setStatus(value);
            list.setPage(1);
          }}
          options={options}
        />
      </div>
      <Table<PaymentListItem>
        rowKey="id"
        className="lead-table"
        loading={list.loading}
        dataSource={list.rows}
        scroll={{ x: 1000 }}
        onRow={(row) => ({ onClick: () => row.invoice && navigate(`/accounts/invoices/${row.invoice.id}`), style: { cursor: 'pointer' } })}
        pagination={{ current: list.page, pageSize: 20, total: list.total, onChange: list.setPage, showTotal: (value) => `${value} payments` }}
        locale={{ emptyText: 'No payments yet. Request one from a verified invoice.' }}
        columns={[
          {
            title: 'Payment',
            key: 'code',
            width: 190,
            render: (_v, row) => (
              <span className="lead-code">
                <button type="button">{row.code}</button>
                <span className="lead-sub">
                  {row.mode} · {row.paidDate ? `paid ${formatDisplayDate(row.paidDate)}` : `planned ${formatDisplayDate(row.plannedDate)}`}
                </span>
              </span>
            ),
          },
          {
            title: 'Vendor / invoice',
            key: 'vendor',
            ellipsis: true,
            render: (_v, row) => (
              <span className="client-text">
                <strong>{row.vendor?.name}</strong>
                <span>
                  {row.invoice?.invoiceNo} · {row.project?.code}
                  {row.reference ? ` · ref ${row.reference}` : ''}
                </span>
              </span>
            ),
          },
          { title: 'Amount', key: 'amount', width: 140, align: 'right', render: (_v, row) => <strong className="money">{formatInrWhole(row.amount)}</strong> },
          {
            title: 'Status',
            key: 'status',
            width: 220,
            render: (_v, row) => (
              <span className="flex flex-col gap-1">
                <PaymentStatusPill status={row.status} />
                <span className="text-xs text-slate-500">
                  Requested by {row.requestedBy.name}
                  {row.can.decide ? ' · you can approve' : row.can.pay ? ' · ready to release' : ''}
                </span>
              </span>
            ),
          },
        ]}
      />
    </>
  );
}

function VendorBalances({ summary }: { summary: AccountsSummary | null }) {
  return (
    <Table
      rowKey={(row) => row.vendor.id}
      className="lead-table"
      loading={summary === null}
      dataSource={summary?.vendorBalances ?? []}
      pagination={false}
      locale={{ emptyText: 'No outstanding balances on verified invoices.' }}
      columns={[
        { title: 'Vendor', key: 'vendor', render: (_v, row) => <span className="client-text"><strong>{row.vendor.name}</strong><span>{row.vendor.code}{row.vendor.gstin ? ` · ${row.vendor.gstin}` : ''}</span></span> },
        { title: 'Invoices', key: 'count', width: 100, align: 'right', render: (_v, row) => row.invoices },
        { title: 'Outstanding', key: 'outstanding', width: 160, align: 'right', render: (_v, row) => <strong className="money">{formatInrWhole(row.outstanding)}</strong> },
        {
          title: 'Overdue',
          key: 'overdue',
          width: 160,
          align: 'right',
          render: (_v, row) => (Number(row.overdue) > 0 ? <span className="money font-semibold text-red-600">{formatInrWhole(row.overdue)}</span> : '—'),
        },
      ]}
    />
  );
}

function CostsTab() {
  const [costs, setCosts] = useState<ProjectCosts | null>(null);
  useEffect(() => {
    void fetchProjectCosts()
      .then(setCosts)
      .catch(() => setCosts({ projects: [], totals: { committed: '0', received: '0', invoiced: '0', verified: '0', paid: '0', outstanding: '0', toInvoice: '0' } }));
  }, []);
  const money = (value: string) => <span className="money">{formatInrWhole(value)}</span>;
  return (
    <>
      <p className="mb-2 text-xs text-slate-500">
        Committed = approved and released POs · Received = accepted GRN quantity at PO rates with GST · Invoiced = submitted, held and verified invoices · Outstanding = invoiced − paid.
      </p>
      <Table
        rowKey={(row) => row.project.id}
        className="lead-table"
        loading={costs === null}
        dataSource={costs?.projects ?? []}
        pagination={false}
        scroll={{ x: 1000 }}
        locale={{ emptyText: 'No purchase commitments yet.' }}
        summary={() =>
          costs && costs.projects.length > 1 ? (
            <Table.Summary.Row>
              <Table.Summary.Cell index={0}>
                <strong>Total</strong>
              </Table.Summary.Cell>
              {(['committed', 'received', 'invoiced', 'paid', 'outstanding', 'toInvoice'] as const).map((key, index) => (
                <Table.Summary.Cell key={key} index={index + 1} align="right">
                  <strong>{money(costs.totals[key])}</strong>
                </Table.Summary.Cell>
              ))}
            </Table.Summary.Row>
          ) : null
        }
        columns={[
          { title: 'Project', key: 'project', render: (_v, row) => <span className="client-text"><strong>{row.project.code}</strong><span>{row.project.name}</span></span> },
          { title: 'Committed', key: 'committed', width: 140, align: 'right', render: (_v, row) => money(row.committed) },
          { title: 'Received', key: 'received', width: 140, align: 'right', render: (_v, row) => money(row.received) },
          { title: 'Invoiced', key: 'invoiced', width: 140, align: 'right', render: (_v, row) => money(row.invoiced) },
          { title: 'Paid', key: 'paid', width: 140, align: 'right', render: (_v, row) => money(row.paid) },
          { title: 'Outstanding', key: 'outstanding', width: 140, align: 'right', render: (_v, row) => <strong>{money(row.outstanding)}</strong> },
          { title: 'Yet to invoice', key: 'toInvoice', width: 140, align: 'right', render: (_v, row) => money(row.toInvoice) },
        ]}
      />
    </>
  );
}
