import { ArrowLeftOutlined, SaveOutlined, SendOutlined } from '@ant-design/icons';
import { PO_CHARGE_LABELS, type Billable, type BillableLine, type InvoiceDetail } from '@sipl/shared';
import { Alert, Button, Card, Checkbox, Form, Input, Table, message } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { addDaysIso, formatDisplayDate, formatInr, todayIso } from '@/modules/leads/format';
import { createInvoice, fetchBillable, fetchInvoice, updateInvoice } from '@/modules/receipts/services/receipts-api';

const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const QTY = /^\d{1,10}(\.\d{1,3})?$/;
const TAX = /^\d{1,3}(\.\d{1,2})?$/;
const qty = (value: string) => Number(value).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const trim = (value: string) => String(Number(value));
type Row = { on: boolean; quantity: string; rate: string; taxPercent: string };
type Header = { invoiceNo: string; invoiceDate: string; dueDate?: string; vendorGstin?: string; freight?: string; otherCharges?: string; remarks?: string };

/** Register a supplier invoice against a PO (new), or edit a draft invoice. Lines are accepted GRN quantities. */
export function InvoiceFormPage() {
  const navigate = useNavigate();
  const { invoiceId } = useParams();
  const [params] = useSearchParams();
  const [billable, setBillable] = useState<Billable | null>(null);
  const [existing, setExisting] = useState<InvoiceDetail | null>(null);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<'draft' | 'submit' | null>(null);
  const [form] = Form.useForm<Header>();
  const invoiceDate = Form.useWatch('invoiceDate', form);
  const freight = Form.useWatch('freight', form);
  const otherCharges = Form.useWatch('otherCharges', form);

  useEffect(() => {
    const load = async () => {
      const invoice = invoiceId ? await fetchInvoice(invoiceId) : null;
      const poId = invoice?.po?.id ?? params.get('poId');
      if (!poId) throw new Error('Choose a purchase order first.');
      const result = await fetchBillable(poId);
      const mine = new Map((invoice?.lines ?? []).map((line) => [line.grnLineId, line]));
      // A draft's own lines are billed against it; add them back so they can be edited.
      const lines: BillableLine[] = result.lines.map((line) => {
        const own = mine.get(line.grnLineId);
        return own ? { ...line, billedQty: trim(String(Number(line.billedQty) - Number(own.quantity))), unbilledQty: String(Number(line.unbilledQty) + Number(own.quantity)) } : line;
      });
      // Opened from a GRN: tick that GRN's lines. Otherwise tick everything the company rule allows on one invoice.
      const open = lines.filter((line) => Number(line.unbilledQty) > 0);
      const asked = new Set((params.get('grns') ?? '').split(',').filter(Boolean));
      const start = asked.size > 0 ? asked : new Set(result.rules.invoiceMultipleGrns ? open.map((line) => line.grnId) : open.slice(0, 1).map((line) => line.grnId));
      setBillable({ ...result, lines: lines.filter((line) => Number(line.unbilledQty) > 0 || mine.has(line.grnLineId)) });
      setExisting(invoice);
      setRows(
        Object.fromEntries(
          lines.map((line) => {
            const own = mine.get(line.grnLineId);
            return [
              line.grnLineId,
              own
                ? { on: true, quantity: trim(own.quantity), rate: own.rate, taxPercent: trim(own.taxPercent) }
                : { on: !invoice && start.has(line.grnId) && Number(line.unbilledQty) > 0, quantity: trim(line.unbilledQty), rate: line.poRate, taxPercent: trim(line.poTaxPercent) },
            ];
          }),
        ),
      );
      form.setFieldsValue(
        invoice
          ? {
              invoiceNo: invoice.invoice.invoiceNo,
              invoiceDate: invoice.invoice.invoiceDate,
              dueDate: invoice.invoice.dueDate,
              vendorGstin: invoice.invoice.vendorGstin ?? '',
              freight: invoice.invoice.freight,
              otherCharges: invoice.invoice.otherCharges,
              remarks: invoice.invoice.remarks ?? '',
            }
          : { invoiceDate: todayIso(), vendorGstin: result.vendor?.gstin ?? '', freight: '0', otherCharges: '0' },
      );
    };
    load().catch((reason: unknown) => setError(readApiError(reason, reason instanceof Error ? reason.message : 'Unable to load the purchase order.')));
  }, [invoiceId, params, form]);

  const totals = useMemo(() => {
    let goods = 0;
    let tax = 0;
    let expected = 0;
    for (const line of billable?.lines ?? []) {
      const row = rows[line.grnLineId];
      if (!row?.on) continue;
      const amount = Number(row.quantity || 0) * Number(row.rate || 0);
      goods += amount;
      tax += (amount * Number(row.taxPercent || 0)) / 100;
      expected += Number(row.quantity || 0) * Number(line.poRate) * (1 + Number(line.poTaxPercent) / 100);
    }
    return { goods, tax, total: goods + tax + Number(freight || 0) + Number(otherCharges || 0), expected };
  }, [billable, rows, freight, otherCharges]);

  if (error) return <Alert type="error" showIcon title={error} />;
  if (!billable) return null;

  const grns = [...new Map(billable.lines.map((line) => [line.grnId, line.grnCode])).entries()].map(([id, code]) => {
    const own = billable.lines.filter((line) => line.grnId === id);
    const on = own.filter((line) => rows[line.grnLineId]?.on).length;
    return { id, code, all: on === own.length, some: on > 0 };
  });
  const tickGrn = (grnId: string, on: boolean) =>
    setRows((current) => ({
      ...current,
      ...Object.fromEntries(
        billable.lines
          .filter((line) => line.grnId === grnId || (on && !billable.rules.invoiceMultipleGrns))
          .map((line) => [line.grnLineId, { ...current[line.grnLineId]!, on: on && line.grnId === grnId }]),
      ),
    }));
  const grnCount = new Set(billable.lines.filter((line) => rows[line.grnLineId]?.on).map((line) => line.grnId)).size;
  const set = (id: string, patch: Partial<Row>) => setRows((current) => ({ ...current, [id]: { ...current[id]!, ...patch } }));

  const save = (submit: boolean) => {
    void form.validateFields().then(async (values) => {
      const chosen = billable.lines.filter((line) => rows[line.grnLineId]?.on);
      if (chosen.length === 0) {
        void message.warning('Tick at least one GRN line to bill.');
        return;
      }
      for (const line of chosen) {
        const row = rows[line.grnLineId]!;
        if (!QTY.test(row.quantity) || Number(row.quantity) <= 0 || !MONEY.test(row.rate) || Number(row.rate) <= 0 || !TAX.test(row.taxPercent)) {
          void message.warning(`${line.description} (${line.grnCode}): check the quantity, rate and GST %.`);
          return;
        }
        if (Number(row.quantity) > Number(line.unbilledQty)) {
          void message.warning(`${line.description} (${line.grnCode}): only ${qty(line.unbilledQty)} ${line.uom} is left to bill.`);
          return;
        }
      }
      const body = {
        invoiceNo: values.invoiceNo.trim(),
        invoiceDate: values.invoiceDate,
        dueDate: values.dueDate || null,
        vendorGstin: values.vendorGstin?.trim() || null,
        freight: values.freight || '0',
        otherCharges: values.otherCharges || '0',
        remarks: values.remarks?.trim() || null,
        lines: chosen.map((line) => {
          const row = rows[line.grnLineId]!;
          return { grnLineId: line.grnLineId, quantity: row.quantity, rate: row.rate, taxPercent: row.taxPercent };
        }),
        submit,
      };
      setSaving(submit ? 'submit' : 'draft');
      try {
        const result = existing ? await updateInvoice(existing.invoice.id, body) : await createInvoice({ poId: billable.po.id, ...body });
        void message.success(
          submit
            ? result.invoice.matchStatus === 'MATCHED'
              ? `${result.invoice.code} matched the PO and GRN. It is ready to verify.`
              : `${result.invoice.code} has differences and is on hold for review.`
            : `${result.invoice.code} saved as draft.`,
        );
        navigate(`/accounts/invoices/${result.invoice.id}`);
      } catch (reason) {
        void message.error(readApiError(reason, 'Unable to save the invoice.'));
      } finally {
        setSaving(null);
      }
    });
  };

  return (
    <div className="space-y-4">
      <PageTitle
        title={existing ? `Edit ${existing.invoice.code}` : 'Register supplier invoice'}
        subtitle={`${billable.po.displayCode} · ${billable.vendor?.name ?? ''} · ${billable.project?.code ?? ''}. Bill accepted GRN quantity; rates and GST are checked against the PO when you submit.`}
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(existing ? `/accounts/invoices/${existing.invoice.id}` : '/accounts?tab=pending')}>
              Back
            </Button>
            <Button icon={<SaveOutlined />} loading={saving === 'draft'} onClick={() => save(false)}>
              Save draft
            </Button>
            <Button type="primary" icon={<SendOutlined />} loading={saving === 'submit'} onClick={() => save(true)}>
              Save and match
            </Button>
          </>
        }
      />
      {billable.lines.length === 0 ? <Alert type="info" showIcon title="Nothing left to bill on this purchase order. All accepted GRN quantity is already on invoices." /> : null}
      {!billable.rules.invoiceMultipleGrns && grnCount > 1 ? <Alert type="warning" showIcon title="Company rule: an invoice can cover only one GRN. Untick lines from the other GRNs." /> : null}
      <div className="detail-grid">
        <Card title="Accepted GRN quantity">
          {grns.length > 1 ? (
            <div className="pt-pick">
              <span>GRNs on this invoice</span>
              {grns.map((grn) => (
                <Checkbox key={grn.id} checked={grn.all} indeterminate={grn.some && !grn.all} onChange={(event) => tickGrn(grn.id, event.target.checked)}>
                  {grn.code}
                </Checkbox>
              ))}
            </div>
          ) : null}
          <Table<BillableLine>
            rowKey="grnLineId"
            size="small"
            pagination={false}
            dataSource={billable.lines}
            scroll={{ x: 610 }}
            className="pt-tight"
            columns={[
              {
                title: '',
                key: 'on',
                width: 40,
                render: (_v, line) => <Checkbox checked={rows[line.grnLineId]?.on} onChange={(event) => set(line.grnLineId, { on: event.target.checked })} />,
              },
              {
                title: 'GRN line',
                key: 'item',
                render: (_v, line) => (
                  <span className="client-text">
                    <strong>{line.description}</strong>
                    <span>
                      {line.grnCode} · accepted {qty(line.acceptedQty)} · billed {qty(line.billedQty)} · left <strong>{qty(line.unbilledQty)}</strong> {line.uom}
                      {!billable.rules.grnMultipleInvoices && line.grnOnOtherInvoice ? ' · on another invoice' : ''}
                    </span>
                  </span>
                ),
              },
              {
                title: 'Qty',
                key: 'qty',
                width: 115,
                render: (_v, line) => (
                  <Input size="small" inputMode="decimal" suffix={line.uom} disabled={!rows[line.grnLineId]?.on} value={rows[line.grnLineId]?.quantity} onChange={(event) => set(line.grnLineId, { quantity: event.target.value })} />
                ),
              },
              {
                title: 'Left after',
                key: 'left',
                width: 80,
                align: 'right',
                render: (_v, line) => {
                  const row = rows[line.grnLineId];
                  const left = Number(line.unbilledQty) - (row?.on ? Number(row.quantity || 0) : 0);
                  return left < 0 ? <span className="text-red-600">Over by {qty(String(-left))}</span> : <strong>{qty(String(left))}</strong>;
                },
              },
              {
                title: 'Rate',
                key: 'rate',
                width: 110,
                render: (_v, line) => {
                  const row = rows[line.grnLineId];
                  const above = row && Number(row.rate) > Number(line.poRate);
                  return (
                    <span className="flex flex-col">
                      <Input size="small" inputMode="decimal" status={above ? 'warning' : ''} disabled={!row?.on} value={row?.rate} onChange={(event) => set(line.grnLineId, { rate: event.target.value })} />
                      <span className={`text-xs ${above ? 'text-amber-700' : 'text-slate-500'}`}>PO {formatInr(line.poRate)}</span>
                    </span>
                  );
                },
              },
              {
                title: 'GST %',
                key: 'tax',
                width: 80,
                render: (_v, line) => {
                  const row = rows[line.grnLineId];
                  const differs = row && Number(row.taxPercent) !== Number(line.poTaxPercent);
                  return (
                    <span className="flex flex-col">
                      <Input size="small" inputMode="decimal" status={differs ? 'warning' : ''} disabled={!row?.on} value={row?.taxPercent} onChange={(event) => set(line.grnLineId, { taxPercent: event.target.value })} />
                      <span className={`text-xs ${differs ? 'text-amber-700' : 'text-slate-500'}`}>PO {Number(line.poTaxPercent)}%</span>
                    </span>
                  );
                },
              },
            ]}
          />
          <div className="mt-3 flex flex-col items-end gap-1 text-sm">
            <span>Goods {formatInr(totals.goods.toFixed(2))} · GST {formatInr(totals.tax.toFixed(2))}</span>
            <span className="text-base">
              Invoice total <strong className="money">{formatInr(totals.total.toFixed(2))}</strong>
            </span>
            {totals.goods + totals.tax > totals.expected + 0.005 ? (
              <span className="text-xs text-amber-700">Goods with GST are {formatInr((totals.goods + totals.tax - totals.expected).toFixed(2))} above the PO value of this quantity — it will go on hold.</span>
            ) : null}
          </div>
        </Card>
        <Card title="Invoice">
          <Form form={form} layout="vertical" requiredMark="optional">
            <Form.Item name="invoiceNo" label="Supplier invoice no." rules={[{ required: true, message: 'Enter the invoice number.' }]}>
              <Input maxLength={60} />
            </Form.Item>
            <div className="grid grid-cols-2 gap-x-3">
              <Form.Item name="invoiceDate" label="Invoice date" rules={[{ required: true }]}>
                <Input type="date" max={todayIso()} />
              </Form.Item>
              <Form.Item name="dueDate" label="Due date" extra={invoiceDate ? `Blank = ${billable.rules.creditDays} days (${formatDisplayDate(addDaysIso(invoiceDate, billable.rules.creditDays))})` : undefined}>
                <Input type="date" min={invoiceDate} />
              </Form.Item>
            </div>
            <Form.Item name="vendorGstin" label="GSTIN on invoice">
              <Input maxLength={20} />
            </Form.Item>
            <div className="grid grid-cols-2 gap-x-3">
              <Form.Item name="freight" label="Freight (₹)" rules={[{ pattern: MONEY, message: 'Up to 2 decimals.' }]}>
                <Input inputMode="decimal" />
              </Form.Item>
              <Form.Item name="otherCharges" label="Other (₹)" rules={[{ pattern: MONEY, message: 'Up to 2 decimals.' }]}>
                <Input inputMode="decimal" />
              </Form.Item>
            </div>
            <p className="-mt-2 mb-3 text-xs text-slate-500">
              PO allows{' '}
              {billable.poCharges.length > 0 ? billable.poCharges.map((charge) => `${PO_CHARGE_LABELS[charge.type]}${charge.description ? ` (${charge.description})` : ''} ${formatInr(charge.amount)}`).join(' + ') : 'no extra charges'};{' '}
              {formatInr(billable.chargesBilled)} already billed. Enter transport as freight and the rest as other.
            </p>
            <Form.Item name="remarks" label="Remarks">
              <Input.TextArea rows={3} maxLength={2000} />
            </Form.Item>
          </Form>
        </Card>
      </div>
    </div>
  );
}
