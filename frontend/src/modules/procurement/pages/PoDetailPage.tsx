import { ArrowLeftOutlined, CheckOutlined, CloseOutlined, EditOutlined, PrinterOutlined, RocketOutlined, RollbackOutlined, SaveOutlined, SendOutlined, SnippetsOutlined, StopOutlined } from '@ant-design/icons';
import { PO_CHARGE_LABELS, type PoCharge, type PoDetail, type PoLineView, type PoTemplate } from '@sipl/shared';
import { Alert, Button, Card, Descriptions, Form, Input, Modal, Select, Steps, Table, message } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { PoStatusPill } from '@/components/common/ProcurementPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDateTime, formatDisplayDate, formatInr, formatInrWhole, todayIso, addDaysIso } from '@/modules/leads/format';
import { useProcurementAccess } from '@/modules/leads/access';
import { RemarksModal } from '@/modules/projects/components/ProjectDialogs';
import { PoReceiptsCard } from '@/modules/receipts/components/PoReceiptsCard';
import { chargeProblem, ChargesEditor, cleanCharges, isPercent, MONEY, QTY } from '@/modules/procurement/components/ChargesEditor';
import { TemplateDialog, type TemplateStart } from '@/modules/procurement/components/TemplateDialog';
import {
  cancelPurchaseOrder,
  decidePurchaseOrder,
  fetchPoTemplates,
  fetchPurchaseOrder,
  releasePurchaseOrder,
  revisePurchaseOrder,
  submitPurchaseOrder,
  updatePurchaseOrder,
} from '@/modules/procurement/services/procurement-api';

const qty = (value: string) => Number(value).toLocaleString('en-IN');
type Prompt = 'APPROVE' | 'SEND_BACK' | 'REJECT' | 'CANCEL' | 'REVISE' | null;
type EditLine = { quantity: string; rate: string; taxPercent: string };
const STEP_STATUS: Record<string, 'wait' | 'process' | 'finish' | 'error'> = {
  WAITING: 'wait',
  PENDING: 'process',
  APPROVED: 'finish',
  SENT_BACK: 'error',
  REJECTED: 'error',
  CANCELLED: 'wait',
};

export function PoDetailPage() {
  const navigate = useNavigate();
  const { poId = '' } = useParams();
  const [detail, setDetail] = useState<PoDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [editing, setEditing] = useState(false);
  const [lines, setLines] = useState<Record<string, EditLine>>({});
  const [charges, setCharges] = useState<PoCharge[]>([]);
  const [saving, setSaving] = useState(false);
  const access = useProcurementAccess();
  const [templates, setTemplates] = useState<PoTemplate[]>([]);
  const [saveAs, setSaveAs] = useState<TemplateStart | null>(null);
  const [form] = Form.useForm<{ deliveryLocation: string; deliveryDate: string; paymentTerms?: string; otherTerms?: string }>();

  const load = (next: PoDetail) => {
    setDetail(next);
    setEditing(false);
  };
  useEffect(() => {
    void fetchPurchaseOrder(poId)
      .then(load)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to open this purchase order.')));
  }, [poId]);

  if (!detail) return error ? <Alert type="error" showIcon title={error} /> : null;
  const { po, can } = detail;
  const draft = po.status === 'DRAFT';
  const act = (work: Promise<PoDetail>, done: string) =>
    work
      .then((next) => {
        load(next);
        void message.success(done);
      })
      .catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to update the purchase order.')));

  const startEdit = () => {
    form.setFieldsValue({
      deliveryLocation: po.deliveryLocation,
      deliveryDate: po.deliveryDate,
      paymentTerms: po.paymentTerms ?? '',
      otherTerms: po.otherTerms ?? '',
    });
    setCharges(detail.charges.map((charge) => ({ type: charge.type, description: charge.description, amount: String(Number(charge.amount)) })));
    setLines(Object.fromEntries(detail.lines.map((line) => [line.id, { quantity: line.quantity.replace(/\.?0+$/, ''), rate: line.rate, taxPercent: String(Number(line.taxPercent)) }])));
    setEditing(true);
    void fetchPoTemplates()
      .then((list) => setTemplates(list.templates.filter((item) => item.active)))
      .catch(() => undefined);
  };

  /** Terms, GST and charges from a template. Vendor, quantities and rates stay as awarded. */
  const applyTemplate = (id: string) => {
    const template = templates.find((item) => item.id === id);
    if (!template) return;
    form.setFieldsValue({
      ...(template.deliveryLocation ? { deliveryLocation: template.deliveryLocation } : {}),
      ...(template.deliveryDays === null ? {} : { deliveryDate: addDaysIso(todayIso(), template.deliveryDays) }),
      ...(template.paymentTerms ? { paymentTerms: template.paymentTerms } : {}),
      ...(template.otherTerms ? { otherTerms: template.otherTerms } : {}),
    });
    setCharges(template.charges.map((charge) => ({ ...charge, amount: String(Number(charge.amount)) })));
    setLines((now) => Object.fromEntries(Object.entries(now).map(([key, line]) => [key, { ...line, taxPercent: String(Number(template.taxPercent)) }])));
  };

  const save = () => {
    void form.validateFields().then(async (values) => {
      const bad = detail.lines.find((line) => {
        const entry = lines[line.id];
        return !entry || !QTY.test(entry.quantity) || Number(entry.quantity) <= 0 || !MONEY.test(entry.rate) || Number(entry.rate) <= 0 || !isPercent(entry.taxPercent);
      });
      if (bad) {
        void message.warning(`${bad.description}: check the quantity, rate and GST %.`);
        return;
      }
      const wrong = chargeProblem(charges);
      if (wrong) {
        void message.warning(wrong);
        return;
      }
      setSaving(true);
      try {
        load(
          await updatePurchaseOrder(po.id, {
            deliveryLocation: values.deliveryLocation,
            deliveryDate: values.deliveryDate,
            paymentTerms: values.paymentTerms?.trim() || null,
            otherTerms: values.otherTerms?.trim() || null,
            freight: '0',
            otherCharges: '0',
            charges: cleanCharges(charges),
            lines: detail.lines.map((line) => ({ id: line.id, ...lines[line.id]! })),
          }),
        );
        void message.success('Purchase order saved. Check the approval route before submitting.');
      } catch (reason) {
        void message.error(readApiError(reason, 'Unable to save.'));
      } finally {
        setSaving(false);
      }
    });
  };

  const currentRound = detail.approvals.filter((step) => step.round === po.round);
  const routeItems = draft
    ? detail.check.route.map((step) => ({ title: step.label, description: <span className="text-xs">{step.reason}</span>, status: 'wait' as const }))
    : currentRound.map((step) => ({
        title: `${step.label}${step.decidedBy ? ` · ${step.decidedBy.name}` : ''}`,
        status: STEP_STATUS[step.status] ?? 'wait',
        description: (
          <span className="text-xs">
            {step.reason}
            {step.remarks ? <span className="block">“{step.remarks}”</span> : null}
            {step.decidedAt ? <span className="block text-slate-500">{formatDateTime(step.decidedAt)}</span> : null}
          </span>
        ),
      }));
  const pendingIndex = currentRound.findIndex((step) => step.status === 'PENDING');

  return (
    <div className="space-y-4">
      <PageTitle
        title={
          <span className="flex flex-wrap items-center gap-3">
            {po.displayCode}
            <PoStatusPill status={po.status} />
          </span>
        }
        subtitle={`${detail.vendor?.name ?? ''} · ${detail.project?.code ?? ''} ${detail.project?.name ?? ''}`}
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/procurement/purchase-orders')}>
              All POs
            </Button>
            {editing ? null : (
              <Button icon={<PrinterOutlined />} onClick={() => navigate(`/procurement/purchase-orders/${po.id}/print`)}>
                Print
              </Button>
            )}
            {access.manage && !editing ? (
              <Button
                icon={<SnippetsOutlined />}
                onClick={() =>
                  setSaveAs({
                    deliveryLocation: po.deliveryLocation,
                    paymentTerms: po.paymentTerms,
                    otherTerms: po.otherTerms,
                    taxPercent: detail.lines[0]?.taxPercent ?? '18',
                    charges: detail.charges,
                    vendorId: detail.vendor?.status === 'APPROVED' ? detail.vendor.id : null,
                  })
                }
              >
                Save as template
              </Button>
            ) : null}
            {can.cancel && !editing ? (
              <Button danger icon={<StopOutlined />} onClick={() => setPrompt('CANCEL')}>
                Cancel PO
              </Button>
            ) : null}
            {can.revise ? (
              <Button icon={<EditOutlined />} onClick={() => setPrompt('REVISE')}>
                Revise
              </Button>
            ) : null}
            {can.edit && !editing ? (
              <Button icon={<EditOutlined />} onClick={startEdit}>
                Edit
              </Button>
            ) : null}
            {editing ? (
              <>
                <Button onClick={() => setEditing(false)}>Discard</Button>
                <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={save}>
                  Save
                </Button>
              </>
            ) : null}
            {can.submit && !editing ? (
              <Button
                type="primary"
                icon={<SendOutlined />}
                onClick={() =>
                  Modal.confirm({
                    title: `Submit ${po.displayCode} for approval?`,
                    content: `Route: ${detail.check.route.map((step) => step.label).join(' → ')}. Quantities are checked again against the indents.`,
                    okText: 'Submit',
                    onOk: () => act(submitPurchaseOrder(po.id), 'Submitted for approval.'),
                  })
                }
              >
                Submit for approval
              </Button>
            ) : null}
            {can.decide ? (
              <>
                <Button danger icon={<CloseOutlined />} onClick={() => setPrompt('REJECT')}>
                  Reject
                </Button>
                <Button icon={<RollbackOutlined />} onClick={() => setPrompt('SEND_BACK')}>
                  Send back
                </Button>
                <Button type="primary" icon={<CheckOutlined />} onClick={() => setPrompt('APPROVE')}>
                  Approve
                </Button>
              </>
            ) : null}
            {can.release ? (
              <Button
                type="primary"
                icon={<RocketOutlined />}
                onClick={() =>
                  Modal.confirm({
                    title: `Release ${po.displayCode} to ${detail.vendor?.name ?? 'the vendor'}?`,
                    content: 'Releasing issues the approved PO to the vendor.',
                    okText: 'Release',
                    onOk: () => act(releasePurchaseOrder(po.id), 'Released to the vendor.'),
                  })
                }
              >
                Release to vendor
              </Button>
            ) : null}
          </>
        }
      />

      {po.status === 'PENDING_APPROVAL' && detail.currentStage ? (
        <Alert
          type="info"
          showIcon
          title={`Waiting for ${detail.currentStage.label}`}
          description={can.decide ? 'You are the approver at this stage.' : detail.createdByYouAndPending ? 'You raised this purchase order, so you cannot approve it.' : detail.currentStage.reason}
        />
      ) : null}
      {draft && detail.hasReceipts ? <Alert type="info" showIcon title="Material has been received against this PO. Quantities cannot go below what was received." /> : null}
      {draft && po.revisionReason && po.revision > 0 ? <Alert type="info" showIcon title={`Revision ${po.revision}`} description={po.revisionReason} /> : null}
      {draft && po.closingRemarks ? <Alert type="warning" showIcon title="Sent back" description={po.closingRemarks} /> : null}
      {po.status === 'CANCELLED' && po.closingRemarks ? <Alert type="error" showIcon title="Cancelled" description={po.closingRemarks} /> : null}
      {detail.lines.some((line) => line.aboveBoq) ? (
        <Alert type="warning" showIcon title={`Some rates are more than ${detail.rules.rateVariance}% above the BOQ rate — Director approval is required.`} />
      ) : null}

      <div className="detail-grid">
        <div className="lead-column">
          <Card title="Lines">
            <Table<PoLineView>
              size="small"
              rowKey="id"
              pagination={false}
              dataSource={detail.lines}
              className="pt-tight"
              scroll={{ x: 620 }}
              rowClassName={(line) => (line.aboveBoq ? 'row-changed' : '')}
              columns={[
                {
                  title: 'Item',
                  key: 'item',
                  render: (_v, line) => (
                    <span className="client-text">
                      <strong>
                        {line.material?.code} · {line.description}
                      </strong>
                      <span>
                        {line.indent?.code}
                        {line.boqItemId ? ` · BOQ ${formatInr(line.boqRate)}` : ' · non-BOQ'}
                      </span>
                    </span>
                  ),
                },
                {
                  title: 'Qty',
                  key: 'qty',
                  width: editing ? 115 : 90,
                  align: 'right',
                  render: (_v, line) =>
                    editing ? (
                      <Input size="small" inputMode="decimal" suffix={line.uom} value={lines[line.id]?.quantity} onChange={(event) => setLines((c) => ({ ...c, [line.id]: { ...c[line.id]!, quantity: event.target.value } }))} />
                    ) : (
                      <span className="flex flex-col items-end">
                        {`${qty(line.quantity)} ${line.uom}`}
                        {Number(line.receivedQty) > 0 ? <span className="text-xs text-slate-500">{qty(line.receivedQty)} received</span> : null}
                      </span>
                    ),
                },
                {
                  title: 'Rate',
                  key: 'rate',
                  width: 110,
                  align: 'right',
                  render: (_v, line) =>
                    editing ? (
                      <Input size="small" inputMode="decimal" value={lines[line.id]?.rate} onChange={(event) => setLines((c) => ({ ...c, [line.id]: { ...c[line.id]!, rate: event.target.value } }))} />
                    ) : (
                      <span className="flex flex-col items-end">
                        <span className="money">{formatInr(line.rate)}</span>
                        {line.rateVariancePct !== null && line.rateVariancePct !== 0 ? (
                          <span className={`text-xs ${line.aboveBoq ? 'font-semibold text-red-600' : line.rateVariancePct < 0 ? 'text-green-700' : 'text-amber-700'}`}>
                            {line.rateVariancePct > 0 ? '+' : ''}
                            {line.rateVariancePct}% vs BOQ
                          </span>
                        ) : null}
                      </span>
                    ),
                },
                {
                  title: 'GST %',
                  key: 'tax',
                  width: 60,
                  align: 'right',
                  render: (_v, line) =>
                    editing ? (
                      <Input size="small" inputMode="decimal" value={lines[line.id]?.taxPercent} onChange={(event) => setLines((c) => ({ ...c, [line.id]: { ...c[line.id]!, taxPercent: event.target.value } }))} />
                    ) : (
                      `${Number(line.taxPercent)}%`
                    ),
                },
                { title: 'Amount', key: 'amount', width: 110, align: 'right', render: (_v, line) => <span className="money">{formatInr(line.amount)}</span> },
                { title: 'Total', key: 'total', width: 115, align: 'right', render: (_v, line) => <strong className="money">{formatInr(line.total)}</strong> },
              ]}
            />
            <div className="mt-3 flex flex-col items-end gap-1 text-sm">
              <span>Subtotal {formatInr(po.subtotal)}</span>
              <span>GST {formatInr(po.taxAmount)}</span>
              {editing ? null : detail.charges.map((charge, index) => (
                <span key={index}>
                  {PO_CHARGE_LABELS[charge.type]}
                  {charge.description ? ` (${charge.description})` : ''} {formatInr(charge.amount)}
                </span>
              ))}
              <span className="text-base">
                PO value <strong className="money">{formatInr(po.total)}</strong>
              </span>
              {editing ? <span className="text-xs text-slate-500">Totals update after you save.</span> : null}
            </div>
          </Card>
          {editing ? (
            <Card title="Transport and other charges">
              <ChargesEditor value={charges} onChange={setCharges} />
            </Card>
          ) : null}
          <PoReceiptsCard poId={po.id} version={`${po.status}-${po.revision}`} />
        </div>

        <div className="lead-column">
          <Card title="Terms">
            {editing ? (
              <Form form={form} layout="vertical" requiredMark="optional">
                {templates.length > 0 ? (
                  <Form.Item label="Fill from a template" extra="Replaces the GST %, charges and terms on this page.">
                    <Select placeholder="Choose a template" onChange={applyTemplate} options={templates.map((item) => ({ value: item.id, label: item.name }))} />
                  </Form.Item>
                ) : null}
                <Form.Item name="deliveryLocation" label="Deliver to" rules={[{ required: true, min: 2 }]}>
                  <Input maxLength={300} />
                </Form.Item>
                <Form.Item name="deliveryDate" label="Delivery date" rules={[{ required: true }]}>
                  <Input type="date" min={todayIso()} />
                </Form.Item>
                <Form.Item name="paymentTerms" label="Payment terms">
                  <Input maxLength={1000} />
                </Form.Item>
                <Form.Item name="otherTerms" label="Other terms">
                  <Input.TextArea rows={3} maxLength={5000} />
                </Form.Item>
              </Form>
            ) : (
              <Descriptions column={1} size="small">
                <Descriptions.Item label="Vendor">
                  <span>
                    {detail.vendor ? `${detail.vendor.code} · ${detail.vendor.legalName}` : '—'}
                    {detail.vendor?.gstin ? <span className="block text-xs text-slate-500">GSTIN {detail.vendor.gstin}</span> : null}
                  </span>
                </Descriptions.Item>
                <Descriptions.Item label="Project">
                  {detail.project ? (
                    <button type="button" className="link-button" onClick={() => navigate(`/projects/${detail.project!.id}`)}>
                      {detail.project.code}
                    </button>
                  ) : (
                    '—'
                  )}
                </Descriptions.Item>
                {detail.rfq ? (
                  <Descriptions.Item label="From RFQ">
                    <button type="button" className="link-button" onClick={() => navigate(`/procurement/rfqs/${detail.rfq!.id}`)}>
                      {detail.rfq.code}
                    </button>
                  </Descriptions.Item>
                ) : null}
                {po.directReason ? <Descriptions.Item label="No RFQ because">{po.directReason}</Descriptions.Item> : null}
                <Descriptions.Item label="Deliver to">{po.deliveryLocation}</Descriptions.Item>
                <Descriptions.Item label="Delivery date">{formatDisplayDate(po.deliveryDate)}</Descriptions.Item>
                <Descriptions.Item label="Payment">{po.paymentTerms ?? '—'}</Descriptions.Item>
                {po.otherTerms ? <Descriptions.Item label="Other terms"><span className="whitespace-pre-line">{po.otherTerms}</span></Descriptions.Item> : null}
                <Descriptions.Item label="Raised by">{po.createdBy.name}</Descriptions.Item>
                {po.releasedAt ? (
                  <Descriptions.Item label="Released">
                    {formatDateTime(po.releasedAt)} · {po.releasedBy?.name}
                  </Descriptions.Item>
                ) : null}
              </Descriptions>
            )}
          </Card>
          <Card title={draft ? 'Approval route if submitted now' : `Approval route · round ${po.round}`}>
            <Steps direction="vertical" size="small" current={draft ? -1 : pendingIndex === -1 ? currentRound.length : pendingIndex} items={routeItems} />
            <p className="mt-2 text-xs text-slate-500">
              Up to {formatInrWhole(String(detail.rules.approverLimit))}: purchase approver · above: + Director · above {formatInrWhole(String(detail.rules.mdLimit))}: + MD · rate over BOQ by
              more than {detail.rules.rateVariance}%: + Director
            </p>
          </Card>
          {detail.revisions.length > 0 ? (
            <Card title="Earlier revisions">
              <ul className="space-y-2 text-sm">
                {detail.revisions.map((item) => (
                  <li key={item.id}>
                    <strong>{item.revision === 0 ? 'Original' : `R${item.revision}`}</strong>
                    {item.total ? ` · ${formatInrWhole(item.total)}` : ''} · revised {formatDateTime(item.createdAt)} by {item.createdBy.name}
                    <span className="block text-slate-600">“{item.reason}”</span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>

      <TemplateDialog start={saveAs} onClose={() => setSaveAs(null)} onSaved={() => undefined} />
      <RemarksModal
        open={prompt !== null}
        title={
          prompt === 'APPROVE'
            ? `Approve ${po.displayCode} as ${detail.currentStage?.label ?? ''}`
            : prompt === 'SEND_BACK'
              ? `Send ${po.displayCode} back`
              : prompt === 'REJECT'
                ? `Reject ${po.displayCode} (cancels the PO)`
                : prompt === 'REVISE'
                  ? `Revise ${po.displayCode}`
                  : `Cancel ${po.displayCode}`
        }
        okText={prompt === 'APPROVE' ? 'Approve' : prompt === 'SEND_BACK' ? 'Send back' : prompt === 'REJECT' ? 'Reject' : prompt === 'REVISE' ? 'Start revision' : 'Cancel PO'}
        danger={prompt !== 'APPROVE' && prompt !== 'REVISE'}
        required={prompt !== 'APPROVE'}
        label={prompt === 'APPROVE' || prompt === 'SEND_BACK' || prompt === 'REJECT' ? 'Remarks' : 'Reason'}
        onClose={() => setPrompt(null)}
        onSubmit={(remarks) => {
          if (prompt === 'CANCEL') return cancelPurchaseOrder(po.id, remarks ?? '').then(load);
          if (prompt === 'REVISE') return revisePurchaseOrder(po.id, remarks ?? '').then(load);
          if (prompt === 'APPROVE' || prompt === 'SEND_BACK' || prompt === 'REJECT') return decidePurchaseOrder(po.id, { decision: prompt, remarks }).then(load);
          return Promise.resolve();
        }}
      />
    </div>
  );
}
