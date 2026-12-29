import { CheckCircleOutlined, FileAddOutlined, InboxOutlined, SearchOutlined, WalletOutlined } from '@ant-design/icons';
import type { PoTracker, TrackedPo } from '@sipl/shared';
import { Alert, Checkbox, Input, Table } from 'antd';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { useAccountsAccess, useProcurementAccess } from '@/modules/leads/access';
import { formatDisplayDate, formatInrWhole } from '@/modules/leads/format';
import { GrnTrail, InvoiceTrail, leadStep, NextSteps, StageMeter, StepAction } from '@/modules/receipts/components/PoTrail';
import { fetchPoTracker } from '@/modules/receipts/services/receipts-api';

type Stage = 'receive' | 'invoice' | 'pay' | 'done';
const IN_STAGE: Record<Stage, (order: TrackedPo) => boolean> = {
  receive: (order) => order.next.some((step) => step.kind === 'RECEIVE'),
  invoice: (order) => order.next.some((step) => step.kind === 'INVOICE_CREATE'),
  pay: (order) => Number(order.totals.toPay ?? 0) > 0,
  done: (order) => order.next.length === 0,
};
const total = (orders: readonly TrackedPo[], pick: (order: TrackedPo) => string | null) => formatInrWhole(String(orders.reduce((sum, order) => sum + Number(pick(order) ?? 0), 0)));

const count = (rows: readonly { status: string }[], noun: string) => {
  const live = rows.filter((row) => row.status !== 'CANCELLED' && row.status !== 'REJECTED').length;
  return `${live} ${noun}${live === 1 ? '' : 's'}`;
};

/** Every released PO from delivery to payment: what is done, what is left and who does the next step. */
export function PoTrackerPage() {
  const navigate = useNavigate();
  const openPos = useProcurementAccess().read;
  const invoicesManage = useAccountsAccess().invoicesManage;
  const [params, setParams] = useSearchParams();
  const asked = params.get('stage');
  const stage = asked && asked in IN_STAGE ? (asked as Stage) : null;
  const [tracker, setTracker] = useState<PoTracker | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [mineOnly, setMineOnly] = useState(false);

  useEffect(() => {
    void fetchPoTracker()
      .then(setTracker)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load the PO tracker.')));
  }, []);

  const orders = useMemo(() => tracker?.orders ?? [], [tracker]);
  const shown = useMemo(() => {
    const text = search.trim().toLowerCase();
    return orders.filter(
      (order) =>
        (!stage || IN_STAGE[stage](order)) &&
        (!mineOnly || order.next.some((step) => step.mine)) &&
        (!text ||
          [order.po.displayCode, order.vendor?.name, order.project?.code, order.project?.name, ...order.grns.map((grn) => grn.code), ...order.invoices.map((invoice) => invoice.invoiceNo)].some((value) =>
            value?.toLowerCase().includes(text),
          )),
    );
  }, [orders, stage, mineOnly, search]);

  if (error) return <Alert type="error" showIcon title={error} />;
  const of = (key: Stage) => orders.filter(IN_STAGE[key]);
  const seesPayments = orders.every((order) => order.totals.toPay !== null);
  const cards: { key: Stage; label: string; caption: string; tone: string; icon: ReactNode }[] = [
    { key: 'receive', label: 'To receive', caption: `${total(of('receive'), (order) => order.totals.toReceive)} still to arrive`, tone: 'blue', icon: <InboxOutlined /> },
    { key: 'invoice', label: 'To invoice', caption: `${total(of('invoice'), (order) => order.totals.toInvoice)} received, not invoiced`, tone: 'gold', icon: <FileAddOutlined /> },
    ...(seesPayments ? [{ key: 'pay' as const, label: 'To pay', caption: `${total(of('pay'), (order) => order.totals.toPay)} invoiced, not paid`, tone: 'navy', icon: <WalletOutlined /> }] : []),
    { key: 'done', label: 'Completed', caption: 'Received, invoiced and settled', tone: 'green', icon: <CheckCircleOutlined /> },
  ];

  return (
    <div className="space-y-4">
      <PageTitle title="PO tracker" subtitle="Follow each purchase order through its deliveries, invoices and payments. Open a row to see every GRN and invoice." />
      <div className={`stat-grid stat-grid-${cards.length === 4 ? 4 : 3}`}>
        {cards.map((card) => (
          <button
            key={card.key}
            type="button"
            aria-pressed={stage === card.key}
            className={`stat-card tone-${card.tone}${stage === card.key ? ' is-selected' : ''}`}
            onClick={() => setParams(stage === card.key ? {} : { stage: card.key })}
          >
            <span className="stat-icon">{card.icon}</span>
            <span className="stat-body">
              <span className="stat-label">{card.label}</span>
              <span className="stat-value">{tracker ? of(card.key).length : '–'}</span>
              <span className="stat-meta">{card.caption}</span>
            </span>
          </button>
        ))}
      </div>
      <section className="table-card">
        <div className="rv-toolbar">
          <div>
            <h2>Purchase orders</h2>
            <span>{shown.length === orders.length ? orders.length : `${shown.length} of ${orders.length}`}</span>
            {stage ? (
              <button type="button" className="rv-chip" onClick={() => setParams({})}>
                {cards.find((card) => card.key === stage)?.label} ✕
              </button>
            ) : null}
            <Checkbox checked={mineOnly} onChange={(event) => setMineOnly(event.target.checked)}>
              Only my next steps
            </Checkbox>
          </div>
          <Input allowClear prefix={<SearchOutlined />} placeholder="PO, vendor, project, GRN or invoice" aria-label="Search purchase orders" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <Table<TrackedPo>
          rowKey={(order) => order.po.id}
          className="lead-table"
          loading={tracker === null}
          dataSource={shown}
          scroll={{ x: 1080 }}
          pagination={{ pageSize: 20, hideOnSinglePage: true }}
          locale={{ emptyText: orders.length === 0 ? 'Released purchase orders appear here.' : 'No purchase order matches.' }}
          expandable={{
            expandRowByClick: true,
            expandedRowRender: (order) => (
              <div className="pt-detail">
                <NextSteps steps={order.next} poId={order.po.id} />
                <h3 className="pt-heading">GRNs ({order.grns.length})</h3>
                <GrnTrail poId={order.po.id} grns={order.grns} canInvoice={invoicesManage} openInvoices={tracker?.can.openInvoices ?? false} />
                <h3 className="pt-heading">Supplier invoices ({order.invoices.length})</h3>
                <InvoiceTrail invoices={order.invoices} open={tracker?.can.openInvoices ?? false} />
              </div>
            ),
          }}
          columns={[
            {
              title: 'Purchase order',
              key: 'po',
              width: 250,
              render: (_v, order) => (
                <span className="client-text">
                  {openPos ? (
                    <button
                      type="button"
                      className="link-button text-left"
                      onClick={(event) => {
                        event.stopPropagation();
                        navigate(`/procurement/purchase-orders/${order.po.id}`);
                      }}
                    >
                      {order.po.displayCode}
                    </button>
                  ) : (
                    <strong>{order.po.displayCode}</strong>
                  )}
                  <span>{order.vendor?.name}</span>
                  <span>
                    {order.project?.code} · {formatInrWhole(order.totals.ordered)}
                  </span>
                </span>
              ),
            },
            {
              title: 'Received',
              key: 'received',
              width: 190,
              render: (_v, order) => (
                <>
                  <StageMeter part={order.totals.received} whole={order.totals.ordered} left={order.totals.toReceive} leftLabel="left" empty="—" />
                  <span className={`pt-note${order.late ? ' is-late' : ''}`}>
                    {count(order.grns, 'GRN')}
                    {order.next.some((step) => step.kind === 'RECEIVE') ? ` · due ${formatDisplayDate(order.deliveryDate)}${order.late ? ', late' : ''}` : ''}
                  </span>
                </>
              ),
            },
            {
              title: 'Invoiced',
              key: 'invoiced',
              width: 180,
              render: (_v, order) => (
                <>
                  <StageMeter part={order.totals.invoiced} whole={order.totals.received} left={order.totals.toInvoice} leftLabel="left" empty="Nothing received yet" />
                  {order.invoices.length > 0 ? <span className="pt-note">{count(order.invoices, 'invoice')}</span> : null}
                </>
              ),
            },
            ...(seesPayments
              ? [
                  {
                    title: 'Paid',
                    key: 'paid',
                    width: 180,
                    render: (_v: unknown, order: TrackedPo) => (
                      <StageMeter part={order.totals.paid ?? '0'} whole={order.totals.invoiceTotal} left={order.totals.toPay ?? '0'} leftLabel="left" empty="No invoice submitted yet" />
                    ),
                  },
                ]
              : []),
            {
              title: 'Next step',
              key: 'next',
              width: 230,
              render: (_v, order) => {
                const step = leadStep(order.next);
                if (!step) return <span className="pt-done">Completed</span>;
                return (
                  <span className="flex flex-col items-start gap-1" onClick={(event) => step.mine && event.stopPropagation()}>
                    <StepAction step={step} poId={order.po.id} primary />
                    <span className="pt-note">
                      {step.kind === 'RECEIVE' || step.kind === 'PO_RELEASE' ? '' : step.code}
                      {order.next.length > 1 ? `${step.kind === 'RECEIVE' || step.kind === 'PO_RELEASE' ? '' : ' · '}${order.next.length - 1} more` : ''}
                    </span>
                  </span>
                );
              },
            },
          ]}
        />
      </section>
    </div>
  );
}
