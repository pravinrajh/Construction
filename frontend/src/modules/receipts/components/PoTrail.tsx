import { ArrowRightOutlined, CheckCircleFilled } from '@ant-design/icons';
import type { PoStep, PoStepKind, PoTrack, TrackedGrn, TrackedInvoice } from '@sipl/shared';
import { Button, Table } from 'antd';
import { useNavigate } from 'react-router-dom';
import { GrnBillingPill, GrnStatusPill, InvoicePaymentPill, InvoiceStatusPill, ReturnPill } from '@/components/common/ReceiptPills';
import { formatDisplayDate, formatInrWhole } from '@/modules/leads/format';

export const qty = (value: string) => Number(value).toLocaleString('en-IN', { maximumFractionDigits: 3 });

export const newInvoicePath = (poId: string, grnIds: readonly string[]) => `/accounts/invoices/new?poId=${poId}&grns=${grnIds.join(',')}`;

/** What to do, and how it reads for someone who has to wait for a colleague. */
const STEPS: Record<PoStepKind, { act: string; wait: string }> = {
  PO_RELEASE: { act: 'Approve and release PO', wait: 'PO waiting for release' },
  GRN_SUBMIT: { act: 'Submit GRN', wait: 'Draft GRN with stores' },
  GRN_APPROVE: { act: 'Review GRN', wait: 'GRN waiting for approval' },
  INVOICE_CREATE: { act: 'Create invoice', wait: 'Waiting for invoice' },
  INVOICE_SUBMIT: { act: 'Submit invoice', wait: 'Draft invoice with accounts' },
  INVOICE_CLEAR: { act: 'Clear invoice hold', wait: 'Invoice on hold' },
  INVOICE_VERIFY: { act: 'Verify invoice', wait: 'Invoice waiting to be verified' },
  PAYMENT_REQUEST: { act: 'Request payment', wait: 'Payment not requested yet' },
  PAYMENT_APPROVE: { act: 'Approve payment', wait: 'Payment waiting for approval' },
  PAYMENT_RELEASE: { act: 'Record payment', wait: 'Payment approved, not paid yet' },
  RECEIVE: { act: 'Record next delivery', wait: 'Waiting for delivery' },
  RETURN: { act: 'Return rejected material', wait: 'Rejected material to return' },
};

function stepPath(step: PoStep, poId: string): string {
  if (step.kind === 'RECEIVE') return `/stores/grns/new?poId=${poId}`;
  if (step.kind === 'INVOICE_CREATE') return newInvoicePath(poId, [step.targetId]);
  if (step.kind === 'PO_RELEASE') return `/procurement/purchase-orders/${poId}`;
  if (step.kind === 'GRN_SUBMIT' || step.kind === 'GRN_APPROVE' || step.kind === 'RETURN') return `/stores/grns/${step.targetId}`;
  return `/accounts/invoices/${step.targetId}`;
}

/** The step to show first: one this person can do, otherwise the first one anybody has to do. */
export const leadStep = (steps: readonly PoStep[]) => steps.find((step) => step.mine) ?? steps[0];

export function StepAction({ step, poId, primary = false }: { step: PoStep; poId: string; primary?: boolean }) {
  const navigate = useNavigate();
  const text = STEPS[step.kind];
  if (!step.mine) return <span className="pt-wait">{text.wait}</span>;
  return (
    <Button size="small" type={primary ? 'primary' : 'default'} onClick={() => navigate(stepPath(step, poId))}>
      {text.act} <ArrowRightOutlined />
    </Button>
  );
}

export function NextSteps({ steps, poId }: { steps: readonly PoStep[]; poId: string }) {
  if (steps.length === 0) {
    return (
      <p className="pt-done">
        <CheckCircleFilled /> Everything on this PO is received, invoiced and settled.
      </p>
    );
  }
  const first = leadStep(steps);
  return (
    <section className="pt-next">
      <h3>What&apos;s next</h3>
      <ul>
        {steps.map((step) => (
          <li key={`${step.kind}:${step.targetId}`}>
            <span>
              <strong>{step.code}</strong>
              {step.amount ? <span className="money"> {formatInrWhole(step.amount)}</span> : null}
            </span>
            <StepAction step={step} poId={poId} primary={step === first} />
          </li>
        ))}
      </ul>
    </section>
  );
}

const share = (part: string, whole: string) => (Number(whole) > 0 ? Math.min(100, Math.floor((Number(part) / Number(whole)) * 100)) : 0);

export function StageMeter({ part, whole, left, leftLabel, empty }: { part: string; whole: string; left: string; leftLabel: string; empty: string }) {
  const percent = share(part, whole);
  if (Number(whole) === 0) return <span className="pt-meter pt-muted">{empty}</span>;
  return (
    <span className="pt-meter">
      <span className="rv-meter">
        <span style={{ width: `${percent}%` }} />
      </span>
      <span className="pt-meter-text">
        <strong>{percent}%</strong>
        <span>{Number(left) > 0 ? `${formatInrWhole(left)} ${leftLabel}` : 'Nothing left'}</span>
      </span>
    </span>
  );
}

export function StageStrip({ totals }: { totals: PoTrack['totals'] }) {
  return (
    <dl className="pt-strip">
      <div>
        <dt>Ordered</dt>
        <dd>{formatInrWhole(totals.ordered)}</dd>
        <span className="pt-muted">Goods with GST</span>
      </div>
      <div>
        <dt>Received</dt>
        <dd>{formatInrWhole(totals.received)}</dd>
        <StageMeter part={totals.received} whole={totals.ordered} left={totals.toReceive} leftLabel="to receive" empty="—" />
      </div>
      <div>
        <dt>Invoiced</dt>
        <dd>{formatInrWhole(totals.invoiced)}</dd>
        <StageMeter part={totals.invoiced} whole={totals.received} left={totals.toInvoice} leftLabel="to invoice" empty="Nothing received yet" />
      </div>
      {totals.paid !== null && totals.toPay !== null ? (
        <div>
          <dt>Paid</dt>
          <dd>{formatInrWhole(totals.paid)}</dd>
          <StageMeter part={totals.paid} whole={totals.invoiceTotal} left={totals.toPay} leftLabel="to pay" empty="No invoice submitted yet" />
        </div>
      ) : null}
    </dl>
  );
}

function InvoiceLinks({ invoices, open }: { invoices: TrackedGrn['invoices']; open: boolean }) {
  const navigate = useNavigate();
  return (
    <span className="flex flex-col items-start gap-1">
      {invoices.map((invoice) =>
        open ? (
          <button key={invoice.id} type="button" className="link-button" onClick={() => navigate(`/accounts/invoices/${invoice.id}`)}>
            {invoice.invoiceNo}
          </button>
        ) : (
          <span key={invoice.id}>{invoice.invoiceNo}</span>
        ),
      )}
    </span>
  );
}

/** Every GRN of a PO, whether it is invoiced, and what is left on it. */
export function GrnTrail({ poId, grns, canInvoice, openInvoices }: { poId: string; grns: TrackedGrn[]; canInvoice: boolean; openInvoices: boolean }) {
  const navigate = useNavigate();
  return (
    <Table<TrackedGrn>
      size="small"
      rowKey="id"
      pagination={false}
      dataSource={grns}
      scroll={{ x: 590 }}
      className="pt-tight"
      locale={{ emptyText: 'No deliveries recorded yet.' }}
      columns={[
        {
          title: 'GRN',
          key: 'grn',
          render: (_v, grn) => (
            <span className="client-text">
              <button type="button" className="link-button text-left" onClick={() => navigate(`/stores/grns/${grn.id}`)}>
                {grn.code}
              </button>
              <span>
                {formatDisplayDate(grn.receiptDate)} · DC {grn.deliveryNote}
              </span>
            </span>
          ),
        },
        {
          title: 'Status',
          key: 'status',
          width: 115,
          render: (_v, grn) => (
            <span className="flex flex-wrap gap-1">
              <GrnStatusPill status={grn.status} />
              <ReturnPill status={grn.returnStatus} />
            </span>
          ),
        },
        { title: 'Accepted', key: 'value', width: 95, align: 'right', render: (_v, grn) => <span className="money">{formatInrWhole(grn.acceptedValue)}</span> },
        {
          title: 'Invoice',
          key: 'invoice',
          width: 125,
          render: (_v, grn) => (
            <span className="flex flex-col items-start gap-1">
              <GrnBillingPill status={grn.billing} />
              <InvoiceLinks invoices={grn.invoices} open={openInvoices} />
            </span>
          ),
        },
        {
          title: 'Left to invoice',
          key: 'left',
          width: 125,
          align: 'right',
          render: (_v, grn) =>
            Number(grn.toInvoice) > 0 ? (
              <span className="flex flex-col items-end gap-1">
                <strong className="money">{formatInrWhole(grn.toInvoice)}</strong>
                {canInvoice && grn.canInvoice ? (
                  <Button size="small" onClick={() => navigate(newInvoicePath(poId, [grn.id]))}>
                    Create invoice
                  </Button>
                ) : null}
              </span>
            ) : (
              '—'
            ),
        },
      ]}
    />
  );
}

/** Every supplier invoice of a PO, with the GRNs it covers and what is left to pay. */
export function InvoiceTrail({ invoices, open }: { invoices: TrackedInvoice[]; open: boolean }) {
  return (
    <Table<TrackedInvoice>
      size="small"
      rowKey="id"
      pagination={false}
      dataSource={invoices}
      scroll={{ x: 590 }}
      className="pt-tight"
      locale={{ emptyText: 'No supplier invoices yet.' }}
      columns={[
        {
          title: 'Invoice',
          key: 'invoice',
          render: (_v, invoice) => (
            <span className="client-text">
              <InvoiceLinks invoices={[invoice]} open={open} />
              <span>
                {invoice.code} · due {formatDisplayDate(invoice.dueDate)}
              </span>
            </span>
          ),
        },
        { title: 'For GRN', key: 'grns', width: 150, render: (_v, invoice) => invoice.grns.map((grn) => <span key={grn.id} className="block text-sm">{grn.code}</span>) },
        {
          title: 'Status',
          key: 'status',
          width: 105,
          render: (_v, invoice) => (
            <span className="flex flex-wrap gap-1">
              <InvoiceStatusPill status={invoice.status} />
              {invoice.status === 'VERIFIED' && invoice.paymentStatus ? <InvoicePaymentPill status={invoice.paymentStatus} overdue={invoice.overdue} /> : null}
            </span>
          ),
        },
        { title: 'Amount', key: 'total', width: 95, align: 'right', render: (_v, invoice) => <span className="money">{formatInrWhole(invoice.total)}</span> },
        {
          title: 'Left to pay',
          key: 'outstanding',
          width: 95,
          align: 'right',
          render: (_v, invoice) =>
            invoice.outstanding === null || invoice.status === 'REJECTED' || invoice.status === 'CANCELLED' ? '—' : <strong className="money">{formatInrWhole(invoice.outstanding)}</strong>,
        },
      ]}
    />
  );
}
