import { ArrowLeftOutlined, CheckOutlined, EditOutlined, StopOutlined, TrophyOutlined } from '@ant-design/icons';
import type { QuoteInput, RfqDetail, RfqLineView, RfqVendorView } from '@sipl/shared';
import { Alert, Button, Card, Form, Input, InputNumber, Modal, Radio, Table, message } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { L1Tag, PoStatusPill, RfqStatusPill, RfqVendorPill } from '@/components/common/ProcurementPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDisplayDate, formatInr, formatInrWhole, todayIso } from '@/modules/leads/format';
import { RemarksModal } from '@/modules/projects/components/ProjectDialogs';
import { awardRfq, cancelRfq, fetchRfq, recordQuote } from '@/modules/procurement/services/procurement-api';

const qty = (value: string) => Number(value).toLocaleString('en-IN');
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;

export function RfqDetailPage() {
  const navigate = useNavigate();
  const { rfqId = '' } = useParams();
  const [detail, setDetail] = useState<RfqDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [quoting, setQuoting] = useState<RfqVendorView | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [award, setAward] = useState<Record<string, string>>({});
  const [why, setWhy] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const load = (next: RfqDetail) => {
    setDetail(next);
    // Start from the lowest quote on each line; the buyer can change it.
    setAward(Object.fromEntries(next.lines.flatMap((line) => (line.l1RfqVendorId ? [[line.id, line.l1RfqVendorId]] : []))));
    setWhy({});
  };

  useEffect(() => {
    void fetchRfq(rfqId)
      .then(load)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to open this RFQ.')));
  }, [rfqId]);

  if (!detail) return error ? <Alert type="error" showIcon title={error} /> : null;
  const { rfq, can } = detail;
  const quoted = detail.vendors.filter((row) => row.status === 'QUOTED');
  const awarding = can.award;
  const missingWhy = detail.lines.filter((line) => award[line.id] && award[line.id] !== line.l1RfqVendorId && (why[line.id] ?? '').trim().length < 5);

  const submitAward = () => {
    const awards = detail.lines.flatMap((line) => (award[line.id] ? [{ rfqLineId: line.id, rfqVendorId: award[line.id]!, justification: why[line.id]?.trim() || null }] : []));
    const vendors = new Set(awards.map((item) => item.rfqVendorId));
    Modal.confirm({
      title: `Award ${awards.length} line${awards.length === 1 ? '' : 's'}?`,
      content: `${vendors.size} draft purchase order${vendors.size === 1 ? '' : 's'} will be raised, one per vendor. Lines not awarded go back to "To buy".`,
      okText: 'Award and raise POs',
      onOk: async () => {
        setBusy(true);
        try {
          const result = await awardRfq(rfq.id, { awards, deliveryDate: null });
          load(result);
          void message.success(`Raised ${result.created.map((po) => po.code).join(', ')}.`);
        } catch (reason) {
          void message.error(readApiError(reason, 'Unable to award.'));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const vendorColumn = (row: RfqVendorView) => ({
    title: (
      <span className="flex flex-col">
        <span className="flex items-center gap-1">
          {row.vendor.name}
          {row.isL1 ? <L1Tag /> : null}
        </span>
        <span className="text-xs font-normal text-slate-500">{row.vendor.code}</span>
      </span>
    ),
    key: row.id,
    width: 190,
    render: (_v: unknown, line: RfqLineView) => {
      const quote = line.quotes.find((item) => item.rfqVendorId === row.id);
      const awarded = line.awardedRfqVendorId === row.id;
      if (!quote) return <span className="text-slate-400">{row.status === 'DECLINED' ? 'Declined' : 'No quote'}</span>;
      return (
        <span className={`quote-cell${quote.isL1 ? ' is-l1' : ''}${awarded ? ' is-awarded' : ''}`}>
          {awarding ? (
            <Radio checked={award[line.id] === row.id} onChange={() => setAward((current) => ({ ...current, [line.id]: row.id }))} />
          ) : null}
          <span className="flex flex-col">
            <strong className="money">
              {formatInr(quote.rate)} {quote.isL1 ? <L1Tag /> : null}
            </strong>
            <span className="text-xs text-slate-500">
              +{Number(quote.taxPercent)}% · {formatInrWhole(quote.total)}
            </span>
            {awarded ? <span className="text-xs font-semibold text-green-700">Awarded</span> : null}
          </span>
        </span>
      );
    },
  });

  return (
    <div className="space-y-4">
      <PageTitle
        title={
          <span className="flex flex-wrap items-center gap-3">
            {rfq.code}
            <RfqStatusPill status={rfq.status} />
          </span>
        }
        subtitle={`${detail.project?.code ?? ''} · ${rfq.title} · quotes due ${formatDisplayDate(rfq.dueDate)}`}
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/procurement/rfqs')}>
              All RFQs
            </Button>
            {can.cancel ? (
              <Button danger icon={<StopOutlined />} onClick={() => setCancelling(true)}>
                Cancel RFQ
              </Button>
            ) : null}
            {awarding ? (
              <Button type="primary" icon={<TrophyOutlined />} loading={busy} disabled={Object.keys(award).length === 0 || missingWhy.length > 0} onClick={submitAward}>
                Award and raise POs
              </Button>
            ) : null}
          </>
        }
      />
      {rfq.notes ? <Alert type={rfq.status === 'CANCELLED' ? 'error' : 'info'} showIcon title="Notes" description={<span className="whitespace-pre-line">{rfq.notes}</span>} /> : null}
      {awarding && missingWhy.length > 0 ? (
        <Alert type="warning" showIcon title={`Give a justification for ${missingWhy.length} line${missingWhy.length === 1 ? '' : 's'} not awarded to the lowest quote (L1).`} />
      ) : null}

      <Card title={`Vendors · ${quoted.length} of ${detail.vendors.length} quoted`}>
        <Table<RfqVendorView>
          size="small"
          rowKey="id"
          pagination={false}
          dataSource={detail.vendors}
          className="pt-tight"
          scroll={{ x: 960 }}
          columns={[
            {
              title: 'Vendor',
              key: 'vendor',
              render: (_v, row) => (
                <span className="client-text">
                  <strong className="flex items-center gap-1">
                    {row.vendor.name} {row.isL1 ? <L1Tag /> : null}
                  </strong>
                  <span>{row.vendor.code}</span>
                </span>
              ),
            },
            { title: 'Status', key: 'status', width: 120, render: (_v, row) => <RfqVendorPill status={row.status} /> },
            { title: 'Quote', key: 'ref', width: 130, render: (_v, row) => (row.quoteRef ? `${row.quoteRef}${row.quoteDate ? ` · ${formatDisplayDate(row.quoteDate)}` : ''}` : '—') },
            { title: 'Delivery', key: 'days', width: 80, render: (_v, row) => (row.deliveryDays === null ? '—' : `${row.deliveryDays} days`) },
            { title: 'Payment', key: 'pay', width: 120, ellipsis: true, render: (_v, row) => row.paymentTerms ?? '—' },
            {
              title: 'Valid until',
              key: 'valid',
              width: 105,
              render: (_v, row) => (row.evaluation.validUntil ? <span className={row.evaluation.expired ? 'font-semibold text-red-600' : ''}>{formatDisplayDate(row.evaluation.validUntil)}{row.evaluation.expired ? ' (expired)' : ''}</span> : '—'),
            },
            {
              title: 'Landed total',
              key: 'total',
              width: 155,
              align: 'right',
              render: (_v, row) =>
                row.status === 'QUOTED' ? (
                  <span className="flex flex-col items-end">
                    <strong className="money">{formatInrWhole(row.evaluation.total)}</strong>
                    <span className="text-xs text-slate-500">
                      {row.evaluation.complete ? `incl. tax, freight ${formatInrWhole(row.freight)}` : `${row.evaluation.quoted} of ${detail.lines.length} lines quoted`}
                    </span>
                  </span>
                ) : (
                  '—'
                ),
            },
            {
              title: '',
              key: 'act',
              width: 125,
              render: (_v, row) =>
                can.quote ? (
                  <Button size="small" icon={<EditOutlined />} onClick={() => setQuoting(row)}>
                    {row.status === 'INVITED' ? 'Enter quote' : 'Edit quote'}
                  </Button>
                ) : null,
            },
          ]}
        />
      </Card>

      <Card title="Comparison statement" extra={<span className="text-xs text-slate-500">L1 = lowest total including tax on the line</span>}>
        <Table<RfqLineView>
          size="small"
          rowKey="id"
          pagination={false}
          dataSource={detail.lines}
          className="pt-tight"
          scroll={{ x: 360 + detail.vendors.length * 190 + (awarding ? 240 : 0) }}
          columns={[
            {
              title: 'Item',
              key: 'item',
              width: 260,
              fixed: 'left',
              render: (_v, line) => (
                <span className="client-text">
                  <strong>
                    {line.material?.code} · {line.description}
                  </strong>
                  <span>
                    {qty(line.quantity)} {line.uom} · {line.indent?.code} · BOQ {formatInr(line.boqRate)}
                  </span>
                </span>
              ),
            },
            ...detail.vendors.map(vendorColumn),
            ...(awarding
              ? [
                  {
                    title: 'Justification (if not L1)',
                    key: 'why',
                    width: 240,
                    render: (_v: unknown, line: RfqLineView) =>
                      award[line.id] && award[line.id] !== line.l1RfqVendorId ? (
                        <Input
                          size="small"
                          maxLength={1000}
                          status={(why[line.id] ?? '').trim().length < 5 ? 'error' : ''}
                          placeholder="e.g. Faster delivery, better quality"
                          value={why[line.id] ?? ''}
                          onChange={(event) => setWhy((current) => ({ ...current, [line.id]: event.target.value }))}
                        />
                      ) : (
                        <span className="text-xs text-slate-400">{award[line.id] ? 'Lowest quote' : 'Not awarded'}</span>
                      ),
                  },
                ]
              : rfq.status === 'AWARDED'
                ? [{ title: 'Justification', key: 'why', width: 220, render: (_v: unknown, line: RfqLineView) => line.justification ?? '—' }]
                : []),
          ]}
        />
      </Card>

      {detail.purchaseOrders.length > 0 ? (
        <Card title="Purchase orders raised">
          <ul className="space-y-2">
            {detail.purchaseOrders.map((po) => (
              <li key={po.id} className="flex flex-wrap items-center gap-3">
                <button type="button" className="link-button" onClick={() => navigate(`/procurement/purchase-orders/${po.id}`)}>
                  {po.revision > 0 ? `${po.code} R${po.revision}` : po.code}
                </button>
                <span>{po.vendor.name}</span>
                <span className="money">{formatInrWhole(po.total)}</span>
                <PoStatusPill status={po.status} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <QuoteModal
        row={quoting}
        lines={detail.lines}
        onClose={() => setQuoting(null)}
        onSave={(input) => recordQuote(rfq.id, quoting!.id, input).then(load)}
      />
      <RemarksModal
        open={cancelling}
        title={`Cancel ${rfq.code}`}
        okText="Cancel RFQ"
        danger
        required
        label="Reason"
        onClose={() => setCancelling(false)}
        onSubmit={(remarks) => cancelRfq(rfq.id, remarks ?? '').then(load)}
      />
    </div>
  );
}

type QuoteForm = {
  quoteRef?: string;
  quoteDate?: string;
  deliveryDays?: number | null;
  validityDays?: number | null;
  paymentTerms?: string;
  freight?: string;
  otherCharges?: string;
  remarks?: string;
};

function QuoteModal({ row, lines, onClose, onSave }: { row: RfqVendorView | null; lines: RfqLineView[]; onClose: () => void; onSave: (input: QuoteInput) => Promise<unknown> }) {
  const [form] = Form.useForm<QuoteForm>();
  const [rates, setRates] = useState<Record<string, { rate: string; tax: string }>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!row) return;
    form.resetFields();
    form.setFieldsValue({
      quoteRef: row.quoteRef ?? '',
      quoteDate: row.quoteDate ?? todayIso(),
      deliveryDays: row.deliveryDays,
      validityDays: row.validityDays ?? 30,
      paymentTerms: row.paymentTerms ?? '',
      freight: row.freight === '0.00' ? '' : row.freight,
      otherCharges: row.otherCharges === '0.00' ? '' : row.otherCharges,
      remarks: row.remarks ?? '',
    });
    setRates(
      Object.fromEntries(
        lines.map((line) => {
          const quote = line.quotes.find((item) => item.rfqVendorId === row.id);
          return [line.id, { rate: quote?.rate ?? '', tax: quote ? String(Number(quote.taxPercent)) : '18' }];
        }),
      ),
    );
  }, [row]);

  const save = (declined: boolean) => {
    void form.validateFields().then(async (values) => {
      const entered = lines.filter((line) => (rates[line.id]?.rate ?? '') !== '');
      if (!declined && entered.length === 0) {
        void message.warning('Enter a rate for at least one line.');
        return;
      }
      if (!declined && entered.some((line) => !MONEY.test(rates[line.id]!.rate) || Number(rates[line.id]!.rate) <= 0 || !/^\d{1,3}(\.\d{1,2})?$/.test(rates[line.id]!.tax))) {
        void message.warning('Rates need up to 2 decimals and tax a % between 0 and 100.');
        return;
      }
      setBusy(true);
      try {
        await onSave({
          declined,
          quoteRef: values.quoteRef?.trim() || null,
          quoteDate: values.quoteDate || null,
          freight: values.freight?.trim() || '0',
          otherCharges: values.otherCharges?.trim() || '0',
          deliveryDays: values.deliveryDays ?? null,
          paymentTerms: values.paymentTerms?.trim() || null,
          validityDays: values.validityDays ?? null,
          remarks: values.remarks?.trim() || null,
          lines: declined ? [] : entered.map((line) => ({ rfqLineId: line.id, rate: rates[line.id]!.rate, taxPercent: rates[line.id]!.tax })),
        });
        void message.success(declined ? 'Marked as declined.' : 'Quotation saved.');
        onClose();
      } catch (reason) {
        void message.error(readApiError(reason, 'Unable to save the quotation.'));
      } finally {
        setBusy(false);
      }
    });
  };

  return (
    <Modal
      open={row !== null}
      title={`Quotation · ${row?.vendor.name ?? ''}`}
      width={820}
      destroyOnHidden
      onCancel={onClose}
      footer={[
        <Button key="decline" danger onClick={() => save(true)} disabled={busy}>
          Vendor declined
        </Button>,
        <Button key="cancel" onClick={onClose}>
          Close
        </Button>,
        <Button key="save" type="primary" icon={<CheckOutlined />} loading={busy} onClick={() => save(false)}>
          Save quotation
        </Button>,
      ]}
    >
      <Form form={form} layout="vertical" requiredMark="optional">
        <div className="grid gap-x-3 md:grid-cols-4">
          <Form.Item name="quoteRef" label="Quote ref">
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item name="quoteDate" label="Quote date">
            <Input type="date" max={todayIso()} />
          </Form.Item>
          <Form.Item name="deliveryDays" label="Delivery (days)">
            <InputNumber min={0} max={3650} className="w-full" />
          </Form.Item>
          <Form.Item name="validityDays" label="Valid for (days)">
            <InputNumber min={0} max={3650} className="w-full" />
          </Form.Item>
        </div>
        <div className="grid gap-x-3 md:grid-cols-[2fr_1fr_1fr]">
          <Form.Item name="paymentTerms" label="Payment terms">
            <Input maxLength={500} placeholder="e.g. 30 days from invoice" />
          </Form.Item>
          <Form.Item name="freight" label="Freight (₹)" rules={[{ pattern: MONEY, message: 'Up to 2 decimals.' }]}>
            <Input inputMode="decimal" placeholder="0" />
          </Form.Item>
          <Form.Item name="otherCharges" label="Other charges (₹)" rules={[{ pattern: MONEY, message: 'Up to 2 decimals.' }]}>
            <Input inputMode="decimal" placeholder="0" />
          </Form.Item>
        </div>
      </Form>
      <Table<RfqLineView>
        size="small"
        rowKey="id"
        pagination={false}
        dataSource={lines}
        columns={[
          {
            title: 'Item',
            key: 'item',
            render: (_v, line) => (
              <span className="client-text">
                <strong>{line.description}</strong>
                <span>
                  {qty(line.quantity)} {line.uom} · BOQ {formatInr(line.boqRate)}
                </span>
              </span>
            ),
          },
          {
            title: 'Rate (₹)',
            key: 'rate',
            width: 150,
            render: (_v, line) => (
              <Input
                inputMode="decimal"
                placeholder="Not quoted"
                value={rates[line.id]?.rate ?? ''}
                onChange={(event) => setRates((current) => ({ ...current, [line.id]: { rate: event.target.value, tax: current[line.id]?.tax ?? '18' } }))}
              />
            ),
          },
          {
            title: 'GST %',
            key: 'tax',
            width: 100,
            render: (_v, line) => (
              <Input
                inputMode="decimal"
                value={rates[line.id]?.tax ?? '18'}
                onChange={(event) => setRates((current) => ({ ...current, [line.id]: { rate: current[line.id]?.rate ?? '', tax: event.target.value } }))}
              />
            ),
          },
          {
            title: 'Line total',
            key: 'total',
            width: 130,
            align: 'right',
            render: (_v, line) => {
              const entry = rates[line.id];
              if (!entry || !MONEY.test(entry.rate)) return '—';
              const amount = Number(line.quantity) * Number(entry.rate);
              return <span className="money">{formatInrWhole(String(Math.round(amount * (1 + Number(entry.tax || 0) / 100))))}</span>;
            },
          },
        ]}
      />
    </Modal>
  );
}
