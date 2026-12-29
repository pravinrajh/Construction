import { ArrowLeftOutlined, SaveOutlined } from '@ant-design/icons';
import type { OpenLine, PoCharge, PoTemplateList, VendorView } from '@sipl/shared';
import { Alert, Button, Card, Form, Input, Select, Table, message } from 'antd';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { addDaysIso, formatDisplayDate, formatInr, todayIso } from '@/modules/leads/format';
import { fetchVendors } from '@/modules/materials/services/master-api';
import { chargeProblem, ChargesEditor, cleanCharges, isPercent, MONEY, QTY } from '@/modules/procurement/components/ChargesEditor';
import { createPurchaseOrder, fetchOpenLines, fetchPoTemplates } from '@/modules/procurement/services/procurement-api';

type Entry = { quantity: string; rate: string; taxPercent: string };
type Fields = { vendorId: string; reason: string; deliveryLocation: string; deliveryDate: string; paymentTerms?: string; otherTerms?: string };
type Start = { lineIds?: string[]; templateId?: string } | null;
const cents = (value: number) => Math.round(value * 100) / 100;
const qty = (value: string) => Number(value).toLocaleString('en-IN');

/** A draft purchase order straight from accepted indent lines, optionally started from a template. */
export function PoCreatePage() {
  const navigate = useNavigate();
  const start = useLocation().state as Start;
  const [form] = Form.useForm<Fields>();
  const [open, setOpen] = useState<OpenLine[] | null>(null);
  const [vendors, setVendors] = useState<VendorView[]>([]);
  const [templates, setTemplates] = useState<PoTemplateList | null>(null);
  const [templateId, setTemplateId] = useState<string | undefined>(undefined);
  const [projectId, setProjectId] = useState<string | undefined>(undefined);
  const [selected, setSelected] = useState<string[]>([]);
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [tax, setTax] = useState('18');
  const [charges, setCharges] = useState<PoCharge[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyTemplate = (list: PoTemplateList, id: string | undefined) => {
    setTemplateId(id);
    const template = list.templates.find((item) => item.id === id);
    if (!template) return;
    const nextTax = String(Number(template.taxPercent));
    setTax(nextTax);
    setEntries((now) => Object.fromEntries(Object.entries(now).map(([key, entry]) => [key, { ...entry, taxPercent: nextTax }])));
    setCharges(template.charges.map((charge) => ({ ...charge, amount: String(Number(charge.amount)) })));
    form.setFieldsValue({
      ...(template.vendor?.status === 'APPROVED' ? { vendorId: template.vendor.id } : {}),
      ...(template.deliveryLocation ? { deliveryLocation: template.deliveryLocation } : {}),
      ...(template.deliveryDays === null ? {} : { deliveryDate: addDaysIso(todayIso(), template.deliveryDays) }),
      ...(template.paymentTerms ? { paymentTerms: template.paymentTerms } : {}),
      ...(template.otherTerms ? { otherTerms: template.otherTerms } : {}),
    });
  };

  useEffect(() => {
    void Promise.all([fetchOpenLines(), fetchPoTemplates(), fetchVendors({ selectable: true, pageSize: 100 })])
      .then(([lines, list, vendorList]) => {
        const free = lines.filter((line) => line.onRfq === null);
        const chosen = free.filter((line) => start?.lineIds?.includes(line.indentLineId));
        setOpen(lines);
        setTemplates(list);
        setVendors(vendorList.vendors);
        setProjectId(chosen[0]?.project?.id ?? free[0]?.project?.id);
        setSelected(chosen.map((line) => line.indentLineId));
        if (start?.templateId) applyTemplate(list, start.templateId);
      })
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load what is left to buy.')));
    // The starting choice is read once, when the page opens.
  }, []);

  if (error) return <Alert type="error" showIcon title={error} />;
  if (!open || !templates) return null;

  const projects = [...new Map(open.flatMap((line) => (line.project ? [[line.project.id, line.project] as const] : []))).values()];
  const rows = open.filter((line) => line.project?.id === projectId);
  const chosen = rows.filter((line) => selected.includes(line.indentLineId));
  const entryOf = (line: OpenLine): Entry => entries[line.indentLineId] ?? { quantity: String(Number(line.balance)), rate: '', taxPercent: tax };
  const change = (line: OpenLine, values: Partial<Entry>) => {
    setEntries((now) => ({ ...now, [line.indentLineId]: { ...entryOf(line), ...values } }));
    setSelected((now) => (now.includes(line.indentLineId) ? now : [...now, line.indentLineId]));
  };
  const amountOf = (line: OpenLine) => cents((Number(entryOf(line).quantity) || 0) * (Number(entryOf(line).rate) || 0));
  const subtotal = chosen.reduce((sum, line) => sum + amountOf(line), 0);
  const gst = chosen.reduce((sum, line) => sum + cents((amountOf(line) * (Number(entryOf(line).taxPercent) || 0)) / 100), 0);
  const extra = charges.reduce((sum, charge) => sum + (Number(charge.amount) || 0), 0);

  const save = () => {
    void form.validateFields().then(
      async (values) => {
        if (chosen.length === 0) {
          void message.warning('Choose at least one line to order.');
          return;
        }
        for (const line of chosen) {
          const entry = entryOf(line);
          const problem =
            !QTY.test(entry.quantity) || Number(entry.quantity) <= 0
              ? 'enter a quantity'
              : Number(entry.quantity) > Number(line.balance)
                ? `only ${qty(line.balance)} ${line.uom} is left to order`
                : !MONEY.test(entry.rate) || Number(entry.rate) <= 0
                  ? 'enter the rate'
                  : isPercent(entry.taxPercent)
                    ? null
                    : 'enter a GST % from 0 to 100';
          if (problem) {
            void message.warning(`${line.description}: ${problem}.`);
            return;
          }
        }
        const wrong = chargeProblem(charges);
        if (wrong) {
          void message.warning(wrong);
          return;
        }
        setSaving(true);
        try {
          const created = await createPurchaseOrder({
            vendorId: values.vendorId,
            reason: values.reason.trim(),
            deliveryLocation: values.deliveryLocation.trim(),
            deliveryDate: values.deliveryDate,
            paymentTerms: values.paymentTerms?.trim() || null,
            otherTerms: values.otherTerms?.trim() || null,
            charges: cleanCharges(charges),
            lines: chosen.map((line) => ({ indentLineId: line.indentLineId, ...entryOf(line) })),
          });
          void message.success(`${created.po.code} created as a draft. Check it, then submit it for approval.`);
          navigate(`/procurement/purchase-orders/${created.po.id}`, { replace: true });
        } catch (reason) {
          void message.error(readApiError(reason, 'Unable to create the purchase order.'));
        } finally {
          setSaving(false);
        }
      },
      () => void message.warning('Fill in the highlighted fields.'),
    );
  };

  return (
    <div className="space-y-4">
      <PageTitle
        title="Create purchase order"
        subtitle="For repeat orders, rate contracts or a single source. Use an RFQ when you need to compare quotes."
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/procurement/purchase-orders')}>
              Back
            </Button>
            <Button type="primary" icon={<SaveOutlined />} loading={saving} disabled={!templates.directAllowed} onClick={save}>
              Create draft
            </Button>
          </>
        }
      />
      {templates.directAllowed ? null : (
        <Alert
          type="warning"
          showIcon
          title="Your company requires an RFQ for every purchase order"
          description="An administrator can change this in Settings, under business rules."
          action={<Button onClick={() => navigate('/procurement?tab=lines')}>Raise an RFQ</Button>}
        />
      )}
      {templates.directAllowed && !open.some((line) => line.onRfq === null) ? (
        <Alert
          type="info"
          showIcon
          title="There is nothing to order yet"
          description={open.length > 0 ? 'Every open line is out for quotes. Award the RFQ, or accept another indent.' : 'Accept an approved indent and its lines appear here.'}
          action={<Button onClick={() => navigate('/procurement')}>Indents to buy</Button>}
        />
      ) : null}
      <div className="detail-grid">
        <div className="lead-column">
          <Card title="What to order">
            <div className="grid gap-3 pb-4 md:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="block">Start from a template</span>
                <Select
                  className="w-full"
                  allowClear
                  placeholder={templates.templates.length ? 'No template' : 'No templates saved yet'}
                  value={templateId}
                  onChange={(value?: string) => applyTemplate(templates, value)}
                  options={templates.templates.filter((item) => item.active).map((item) => ({ value: item.id, label: item.name }))}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="block">Project</span>
                <Select
                  className="w-full"
                  placeholder="Choose a project"
                  value={projectId ?? null}
                  onChange={(value: string) => {
                    setProjectId(value);
                    setSelected([]);
                  }}
                  options={projects.map((project) => ({ value: project.id, label: `${project.code} · ${project.name}` }))}
                />
              </label>
            </div>
            <Table<OpenLine>
              rowKey="indentLineId"
              size="small"
              pagination={false}
              dataSource={rows}
              scroll={{ x: 590 }}
              locale={{ emptyText: 'Nothing is left to buy. Accept an approved indent first.' }}
              rowSelection={{ selectedRowKeys: selected, onChange: (keys) => setSelected(keys as string[]), getCheckboxProps: (line) => ({ disabled: line.onRfq !== null }) }}
              columns={[
                {
                  title: 'Item',
                  key: 'item',
                  render: (_v, line) => (
                    <span className="client-text">
                      <strong>{line.description}</strong>
                      <span>
                        {line.indent.code} · needed by {formatDisplayDate(line.indent.requiredBy)}
                      </span>
                      {line.onRfq ? <span>Out for quotes on {line.onRfq.code}</span> : null}
                    </span>
                  ),
                },
                {
                  title: 'Quantity',
                  key: 'quantity',
                  width: 125,
                  render: (_v, line) => (
                    <span className="block">
                      <Input aria-label={`Quantity of ${line.description}`} inputMode="decimal" suffix={line.uom} disabled={line.onRfq !== null} value={entryOf(line).quantity} onChange={(event) => change(line, { quantity: event.target.value })} />
                      <span className="text-xs text-slate-500">{qty(line.balance)} left</span>
                    </span>
                  ),
                },
                {
                  title: 'Rate',
                  key: 'rate',
                  width: 118,
                  render: (_v, line) => (
                    <span className="block">
                      <Input aria-label={`Rate of ${line.description}`} inputMode="decimal" prefix="₹" disabled={line.onRfq !== null} value={entryOf(line).rate} onChange={(event) => change(line, { rate: event.target.value })} />
                      <span className="text-xs text-slate-500">{line.boqItemId ? `BOQ ${formatInr(line.rate)}` : 'Not in BOQ'}</span>
                    </span>
                  ),
                },
                {
                  title: 'GST %',
                  key: 'tax',
                  width: 68,
                  render: (_v, line) => (
                    <span className="block">
                      <Input aria-label={`GST % of ${line.description}`} inputMode="decimal" disabled={line.onRfq !== null} value={entryOf(line).taxPercent} onChange={(event) => change(line, { taxPercent: event.target.value })} />
                      <span className="text-xs">&nbsp;</span>
                    </span>
                  ),
                },
                { title: 'Amount', key: 'amount', width: 116, align: 'right', render: (_v, line) => (selected.includes(line.indentLineId) ? <span className="money">{formatInr(String(amountOf(line)))}</span> : '—') },
              ]}
            />
            <div className="mt-3 flex flex-col items-end gap-1 text-sm">
              <span>Subtotal {formatInr(String(cents(subtotal)))}</span>
              <span>GST {formatInr(String(cents(gst)))}</span>
              {extra > 0 ? <span>Charges {formatInr(String(cents(extra)))}</span> : null}
              <span className="text-base">
                PO value <strong className="money">{formatInr(String(cents(subtotal + gst + extra)))}</strong>
              </span>
            </div>
          </Card>
          <Card title="Transport and other charges">
            <ChargesEditor value={charges} onChange={setCharges} />
          </Card>
        </div>
        <div className="lead-column">
          <Card title="Vendor and terms">
            <Form form={form} layout="vertical" requiredMark="optional" initialValues={{ deliveryDate: addDaysIso(todayIso(), 7) }}>
              <Form.Item name="vendorId" label="Vendor (approved only)" rules={[{ required: true, message: 'Choose a vendor.' }]}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="Choose a vendor"
                  options={vendors.map((vendor) => ({ value: vendor.id, label: `${vendor.code} · ${vendor.tradeName ?? vendor.legalName}` }))}
                  onChange={(value: string) => {
                    const terms = vendors.find((vendor) => vendor.id === value)?.paymentTerms;
                    if (terms && !form.getFieldValue('paymentTerms')) form.setFieldsValue({ paymentTerms: terms });
                  }}
                />
              </Form.Item>
              <Form.Item name="reason" label="Why no RFQ?" extra="Approvers see this." rules={[{ required: true, min: 5, whitespace: true, message: 'Say why no RFQ is needed.' }]}>
                <Input.TextArea rows={2} maxLength={1000} placeholder="Repeat order at the contract rate" />
              </Form.Item>
              <Form.Item name="deliveryLocation" label="Deliver to" rules={[{ required: true, min: 2, whitespace: true, message: 'Enter the delivery location.' }]}>
                <Input maxLength={300} />
              </Form.Item>
              <Form.Item name="deliveryDate" label="Delivery date" rules={[{ required: true, message: 'Enter the delivery date.' }]}>
                <Input type="date" min={todayIso()} />
              </Form.Item>
              <Form.Item name="paymentTerms" label="Payment terms">
                <Input maxLength={1000} />
              </Form.Item>
              <Form.Item name="otherTerms" label="Terms and conditions">
                <Input.TextArea rows={4} maxLength={5000} />
              </Form.Item>
            </Form>
          </Card>
        </div>
      </div>
    </div>
  );
}
