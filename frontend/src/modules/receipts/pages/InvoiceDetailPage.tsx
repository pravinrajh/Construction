import {
  ArrowLeftOutlined,
  CheckOutlined,
  CloseOutlined,
  DollarOutlined,
  EditOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
  StopOutlined,
} from '@ant-design/icons';
import { PAYMENT_MODES, type InvoiceDetail, type PaymentMode, type PaymentView } from '@sipl/shared';
import { Alert, Button, Card, Descriptions, Form, Input, Modal, Select, Table, message } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { InvoicePaymentPill, InvoiceStatusPill, MatchPill, PaymentStatusPill } from '@/components/common/ReceiptPills';
import { DocumentsCard } from '@/modules/documents/components/DocumentsCard';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDateTime, formatDisplayDate, formatInr, todayIso } from '@/modules/leads/format';
import { RemarksModal } from '@/modules/projects/components/ProjectDialogs';
import {
  cancelInvoice,
  cancelPayment,
  decideInvoiceException,
  decidePayment,
  fetchInvoice,
  holdInvoice,
  markPaymentPaid,
  rejectInvoice,
  releaseInvoiceHold,
  requestPayment,
  submitInvoice,
  verifyInvoice,
} from '@/modules/receipts/services/receipts-api';

const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const qty = (value: string) => Number(value).toLocaleString('en-IN', { maximumFractionDigits: 3 });
type Prompt =
  | { kind: 'EXCEPTION_APPROVE' | 'EXCEPTION_REJECT' | 'HOLD' | 'REJECT' | 'CANCEL' }
  | { kind: 'PAYMENT_APPROVE' | 'PAYMENT_REJECT' | 'PAYMENT_CANCEL'; payment: PaymentView }
  | null;

export function InvoiceDetailPage() {
  const navigate = useNavigate();
  const { invoiceId = '' } = useParams();
  const [detail, setDetail] = useState<InvoiceDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [paying, setPaying] = useState<PaymentView | null>(null);
  const [verifyForm] = Form.useForm<{ accountCode: string; remarks?: string }>();
  const [requestForm] = Form.useForm<{ amount: string; mode: PaymentMode; plannedDate: string; bankAccount?: string; remarks?: string }>();
  const [paidForm] = Form.useForm<{ paidDate: string; mode: PaymentMode; reference: string; bankAccount?: string }>();

  useEffect(() => {
    void fetchInvoice(invoiceId)
      .then(setDetail)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to open this invoice.')));
  }, [invoiceId]);

  if (!detail) return error ? <Alert type="error" showIcon title={error} /> : null;
  const { invoice, can } = detail;
  const act = (work: Promise<InvoiceDetail>, done: string) =>
    work
      .then((next) => {
        setDetail(next);
        void message.success(done);
        return true;
      })
      .catch((reason: unknown) => {
        void message.error(readApiError(reason, 'Unable to update the invoice.'));
        return false;
      });
  const exceptionOpen = invoice.status === 'ON_HOLD' && invoice.matchStatus === 'MISMATCH' && !invoice.exceptionAt;

  return (
    <div className="space-y-4">
      <PageTitle
        title={
          <span className="flex flex-wrap items-center gap-3">
            {invoice.invoiceNo}
            <InvoiceStatusPill status={invoice.status} />
            {invoice.status !== 'DRAFT' ? <MatchPill status={invoice.matchStatus} cleared={invoice.exceptionAt !== null} /> : null}
            {invoice.status === 'VERIFIED' ? <InvoicePaymentPill status={invoice.paymentStatus} overdue={invoice.overdue} /> : null}
          </span>
        }
        subtitle={`${invoice.code} · ${detail.vendor?.name ?? ''} · ${detail.po?.displayCode ?? ''} · ${detail.project?.code ?? ''}`}
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/accounts')}>
              Accounts
            </Button>
            {can.cancel ? (
              <Button danger icon={<StopOutlined />} onClick={() => setPrompt({ kind: 'CANCEL' })}>
                Cancel
              </Button>
            ) : null}
            {can.reject ? (
              <Button danger icon={<CloseOutlined />} onClick={() => setPrompt({ kind: exceptionOpen && can.decideException ? 'EXCEPTION_REJECT' : 'REJECT' })}>
                Reject
              </Button>
            ) : null}
            {can.edit ? (
              <Button icon={<EditOutlined />} onClick={() => navigate(`/accounts/invoices/${invoice.id}/edit`)}>
                Edit
              </Button>
            ) : null}
            {can.submit ? (
              <Button
                type="primary"
                icon={<SendOutlined />}
                onClick={() =>
                  Modal.confirm({
                    title: `Submit ${invoice.invoiceNo} for matching?`,
                    content:
                      detail.findings.length === 0
                        ? 'It matches the PO and accepted GRN quantity, and will be ready to verify.'
                        : `${detail.findings.length} difference(s) will put it on hold for an authorised reviewer.`,
                    okText: 'Submit',
                    onOk: () => act(submitInvoice(invoice.id), 'Invoice submitted.'),
                  })
                }
              >
                Submit
              </Button>
            ) : null}
            {can.hold ? (
              <Button icon={<PauseCircleOutlined />} onClick={() => setPrompt({ kind: 'HOLD' })}>
                Put on hold
              </Button>
            ) : null}
            {can.releaseHold ? (
              <Button icon={<PlayCircleOutlined />} onClick={() => void act(releaseInvoiceHold(invoice.id), 'Hold released.')}>
                Release hold
              </Button>
            ) : null}
            {can.decideException ? (
              <Button type="primary" icon={<SafetyCertificateOutlined />} onClick={() => setPrompt({ kind: 'EXCEPTION_APPROVE' })}>
                Approve exception
              </Button>
            ) : null}
            {can.verify ? (
              <Button
                type="primary"
                icon={<CheckOutlined />}
                onClick={() => {
                  verifyForm.setFieldsValue({ accountCode: invoice.accountCode ?? '', remarks: '' });
                  setVerifyOpen(true);
                }}
              >
                Verify
              </Button>
            ) : null}
            {can.requestPayment ? (
              <Button
                type="primary"
                icon={<DollarOutlined />}
                onClick={() => {
                  requestForm.setFieldsValue({ amount: invoice.available, mode: 'NEFT', plannedDate: invoice.dueDate < todayIso() ? todayIso() : invoice.dueDate, bankAccount: '', remarks: '' });
                  setRequestOpen(true);
                }}
              >
                Request payment
              </Button>
            ) : null}
          </>
        }
      />

      {detail.findings.length > 0 ? (
        <Alert
          type={exceptionOpen || detail.findingsArePreview ? 'warning' : 'info'}
          showIcon
          title={
            detail.findingsArePreview
              ? 'These differences will put the invoice on hold when submitted'
              : exceptionOpen
                ? detail.createdByYouAndException
                  ? 'Match exception: waiting for an authorised reviewer (you registered this invoice)'
                  : 'Match exception: PO / GRN / invoice differences'
                : invoice.exceptionAt
                  ? `Mismatch cleared by ${invoice.exceptionBy?.name ?? ''} · ${formatDateTime(invoice.exceptionAt)}`
                  : 'Differences'
          }
          description={
            <>
              <ul className="list-disc pl-4">
                {detail.findings.map((item) => (
                  <li key={item.message}>{item.message}</li>
                ))}
              </ul>
              {invoice.exceptionRemarks ? <p className="mt-1">“{invoice.exceptionRemarks}”</p> : null}
            </>
          }
        />
      ) : invoice.status === 'DRAFT' ? (
        <Alert type="success" showIcon title="Matches the PO and accepted GRN quantity." />
      ) : null}
      {invoice.status === 'ON_HOLD' && invoice.holdReason && !exceptionOpen ? <Alert type="warning" showIcon title="On hold" description={invoice.holdReason} /> : null}
      {(invoice.status === 'REJECTED' || invoice.status === 'CANCELLED') && invoice.closingRemarks ? (
        <Alert type="error" showIcon title={invoice.status === 'REJECTED' ? 'Rejected' : 'Cancelled'} description={invoice.closingRemarks} />
      ) : null}

      <div className="detail-grid">
        <div className="space-y-4">
          <Card title="Lines">
            <Table
              size="small"
              rowKey="id"
              pagination={false}
              dataSource={detail.lines}
              className="pt-tight"
              scroll={{ x: 600 }}
              columns={[
                {
                  title: 'Item',
                  key: 'item',
                  render: (_v, line) => (
                    <span className="client-text">
                      <strong>{line.description}</strong>
                      <span>
                        {line.grn ? (
                          <button type="button" className="link-button" onClick={() => navigate(`/stores/grns/${line.grn!.id}`)}>
                            {line.grn.code}
                          </button>
                        ) : null}
                      </span>
                    </span>
                  ),
                },
                { title: 'Qty', key: 'qty', width: 90, align: 'right', render: (_v, line) => `${qty(line.quantity)} ${line.uom}` },
                {
                  title: 'Rate',
                  key: 'rate',
                  width: 110,
                  align: 'right',
                  render: (_v, line) => (
                    <span className="flex flex-col items-end">
                      <span className={line.rateAbovePo ? 'font-semibold text-red-600' : ''}>{formatInr(line.rate)}</span>
                      {line.rateAbovePo ? <span className="text-xs text-slate-500">PO {formatInr(line.poRate)}</span> : null}
                    </span>
                  ),
                },
                {
                  title: 'GST',
                  key: 'tax',
                  width: 70,
                  align: 'right',
                  render: (_v, line) => (
                    <span className={line.taxDiffers ? 'font-semibold text-red-600' : ''}>
                      {Number(line.taxPercent)}%{line.taxDiffers ? ` (PO ${Number(line.poTaxPercent)}%)` : ''}
                    </span>
                  ),
                },
                { title: 'Total', key: 'total', width: 120, align: 'right', render: (_v, line) => <strong className="money">{formatInr(line.total)}</strong> },
              ]}
            />
            <div className="mt-3 flex flex-col items-end gap-1 text-sm">
              <span>
                Goods {formatInr(invoice.subtotal)} · GST {formatInr(invoice.taxAmount)}
              </span>
              <span>
                Freight {formatInr(invoice.freight)} · Other {formatInr(invoice.otherCharges)}
              </span>
              <span className="text-base">
                Invoice total <strong className="money">{formatInr(invoice.total)}</strong>
              </span>
            </div>
          </Card>
          {invoice.status === 'VERIFIED' || detail.payments.length > 0 ? (
            <Card title="Payments">
              <div className="mb-3 flex flex-wrap gap-6 text-sm">
                <span>
                  Paid <strong className="money">{formatInr(invoice.paid)}</strong>
                </span>
                <span>
                  In process <strong className="money">{formatInr(invoice.inProcess)}</strong>
                </span>
                <span>
                  Outstanding <strong className={`money ${invoice.overdue ? 'text-red-600' : ''}`}>{formatInr(invoice.outstanding)}</strong>
                </span>
              </div>
              <Table<PaymentView>
                size="small"
                rowKey="id"
                pagination={false}
                dataSource={detail.payments}
                className="pt-tight"
                scroll={{ x: 610 }}
                locale={{ emptyText: 'No payments yet.' }}
                columns={[
                  {
                    title: 'Payment',
                    key: 'code',
                    render: (_v, payment) => (
                      <span className="client-text">
                        <strong>
                          {payment.code} · {payment.mode}
                        </strong>
                        <span>
                          {payment.paidDate ? `Paid ${formatDisplayDate(payment.paidDate)} · ref ${payment.reference}` : `Planned ${formatDisplayDate(payment.plannedDate)}`}
                          {payment.bankAccount ? ` · ${payment.bankAccount}` : ''}
                        </span>
                        <span>
                          Requested by {payment.requestedBy.name}
                          {payment.decidedBy ? ` · decided by ${payment.decidedBy.name}` : ''}
                          {payment.decisionRemarks ? ` · “${payment.decisionRemarks}”` : ''}
                        </span>
                      </span>
                    ),
                  },
                  { title: 'Amount', key: 'amount', width: 115, align: 'right', render: (_v, payment) => <strong className="money">{formatInr(payment.amount)}</strong> },
                  { title: 'Status', key: 'status', width: 155, render: (_v, payment) => <PaymentStatusPill status={payment.status} /> },
                  {
                    title: '',
                    key: 'actions',
                    width: 165,
                    fixed: 'right',
                    align: 'right',
                    render: (_v, payment) => (
                      <span className="flex flex-wrap justify-end gap-1">
                        {payment.can.decide ? (
                          <>
                            <Button size="small" danger onClick={() => setPrompt({ kind: 'PAYMENT_REJECT', payment })}>
                              Reject
                            </Button>
                            <Button size="small" type="primary" onClick={() => setPrompt({ kind: 'PAYMENT_APPROVE', payment })}>
                              Approve
                            </Button>
                          </>
                        ) : null}
                        {payment.can.pay ? (
                          <Button
                            size="small"
                            type="primary"
                            onClick={() => {
                              paidForm.setFieldsValue({ paidDate: todayIso(), mode: payment.mode, reference: '', bankAccount: payment.bankAccount ?? '' });
                              setPaying(payment);
                            }}
                          >
                            Mark paid
                          </Button>
                        ) : null}
                        {payment.can.cancel ? (
                          <Button size="small" onClick={() => setPrompt({ kind: 'PAYMENT_CANCEL', payment })}>
                            Cancel
                          </Button>
                        ) : null}
                      </span>
                    ),
                  },
                ]}
              />
            </Card>
          ) : null}
        </div>
        <div className="lead-column">
        <Card title="Invoice">
          <Descriptions column={1} size="small">
            <Descriptions.Item label="Vendor">
              {detail.vendor?.name ?? '—'}
              {invoice.vendorGstin ? <span className="block text-xs text-slate-500">GSTIN on invoice {invoice.vendorGstin}</span> : null}
            </Descriptions.Item>
            <Descriptions.Item label="Purchase order">
              {detail.po ? (
                <button type="button" className="link-button" onClick={() => navigate(`/procurement/purchase-orders/${detail.po!.id}`)}>
                  {detail.po.displayCode}
                </button>
              ) : (
                '—'
              )}
              {detail.po ? <span className="block text-xs text-slate-500">PO value {formatInr(detail.po.total)}</span> : null}
            </Descriptions.Item>
            <Descriptions.Item label="Invoice date">{formatDisplayDate(invoice.invoiceDate)}</Descriptions.Item>
            <Descriptions.Item label="Due">
              <span className={invoice.overdue ? 'font-semibold text-red-600' : ''}>
                {formatDisplayDate(invoice.dueDate)}
                {invoice.overdue ? ' · overdue' : ''}
              </span>
            </Descriptions.Item>
            {invoice.accountCode ? <Descriptions.Item label="Account code">{invoice.accountCode}</Descriptions.Item> : null}
            {invoice.remarks ? <Descriptions.Item label="Remarks">{invoice.remarks}</Descriptions.Item> : null}
            <Descriptions.Item label="Registered by">
              {invoice.createdBy.name} · {formatDateTime(invoice.createdAt)}
            </Descriptions.Item>
            {invoice.verifiedAt ? (
              <Descriptions.Item label="Verified">
                {formatDateTime(invoice.verifiedAt)} · {invoice.verifiedBy?.name}
              </Descriptions.Item>
            ) : null}
          </Descriptions>
          <p className="mt-3 text-xs text-slate-500">
            Rate tolerance {detail.rules.rateTolerance}% · {detail.rules.invoiceMultipleGrns ? 'one invoice may cover several GRNs' : 'one GRN per invoice'} ·{' '}
            {detail.rules.grnMultipleInvoices ? 'a GRN may be billed across invoices' : 'a GRN is billed on one invoice'}
          </p>
        </Card>
        <DocumentsCard key={invoice.status} entity="INVOICE" entityId={invoice.id} />
        </div>
      </div>

      <RemarksModal
        open={prompt !== null}
        title={
          prompt?.kind === 'EXCEPTION_APPROVE'
            ? 'Approve the match exception'
            : prompt?.kind === 'EXCEPTION_REJECT' || prompt?.kind === 'REJECT'
              ? `Reject ${invoice.invoiceNo}`
              : prompt?.kind === 'HOLD'
                ? `Put ${invoice.invoiceNo} on hold`
                : prompt?.kind === 'CANCEL'
                  ? `Cancel ${invoice.invoiceNo}`
                  : prompt && 'payment' in prompt
                    ? `${prompt.kind === 'PAYMENT_APPROVE' ? 'Approve' : prompt.kind === 'PAYMENT_REJECT' ? 'Reject' : 'Cancel'} ${prompt.payment.code} · ${formatInr(prompt.payment.amount)}`
                    : ''
        }
        okText={prompt?.kind === 'EXCEPTION_APPROVE' || prompt?.kind === 'PAYMENT_APPROVE' ? 'Approve' : prompt?.kind === 'HOLD' ? 'Hold' : 'Confirm'}
        danger={prompt?.kind !== 'EXCEPTION_APPROVE' && prompt?.kind !== 'PAYMENT_APPROVE' && prompt?.kind !== 'HOLD'}
        required={prompt?.kind !== 'PAYMENT_APPROVE'}
        label={prompt?.kind === 'HOLD' || prompt?.kind === 'CANCEL' || prompt?.kind === 'REJECT' || prompt?.kind === 'PAYMENT_CANCEL' ? 'Reason' : 'Remarks'}
        onClose={() => setPrompt(null)}
        onSubmit={(remarks) => {
          if (!prompt) return Promise.resolve();
          switch (prompt.kind) {
            case 'EXCEPTION_APPROVE':
              return decideInvoiceException(invoice.id, { decision: 'APPROVE', remarks }).then(setDetail);
            case 'EXCEPTION_REJECT':
              return decideInvoiceException(invoice.id, { decision: 'REJECT', remarks }).then(setDetail);
            case 'REJECT':
              return rejectInvoice(invoice.id, remarks ?? '').then(setDetail);
            case 'HOLD':
              return holdInvoice(invoice.id, remarks ?? '').then(setDetail);
            case 'CANCEL':
              return cancelInvoice(invoice.id, remarks ?? '').then(setDetail);
            case 'PAYMENT_APPROVE':
              return decidePayment(prompt.payment.id, { decision: 'APPROVE', remarks }).then(setDetail);
            case 'PAYMENT_REJECT':
              return decidePayment(prompt.payment.id, { decision: 'REJECT', remarks }).then(setDetail);
            case 'PAYMENT_CANCEL':
              return cancelPayment(prompt.payment.id, remarks ?? '').then(setDetail);
          }
        }}
      />

      <Modal
        open={verifyOpen}
        title={`Verify ${invoice.invoiceNo}`}
        okText="Verify"
        onCancel={() => setVerifyOpen(false)}
        onOk={() => verifyForm.validateFields().then((values) => act(verifyInvoice(invoice.id, { accountCode: values.accountCode.trim(), remarks: values.remarks?.trim() || null }), 'Invoice verified.').then((ok) => ok && setVerifyOpen(false)))}
      >
        <Form form={verifyForm} layout="vertical">
          <Form.Item name="accountCode" label="Account / cost code" rules={[{ required: true, message: 'Enter the accounting code.' }]}>
            <Input maxLength={60} placeholder="e.g. 5100-MAT" />
          </Form.Item>
          <Form.Item name="remarks" label="Remarks">
            <Input.TextArea rows={2} maxLength={2000} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={requestOpen}
        title={`Request payment · ${formatInr(invoice.available)} available`}
        okText="Request"
        onCancel={() => setRequestOpen(false)}
        onOk={() =>
          requestForm.validateFields().then((values) =>
            act(
              requestPayment({
                invoiceId: invoice.id,
                amount: values.amount,
                mode: values.mode,
                plannedDate: values.plannedDate,
                bankAccount: values.bankAccount?.trim() || null,
                remarks: values.remarks?.trim() || null,
              }),
              'Payment requested. It needs an approver other than you.',
            ).then((ok) => ok && setRequestOpen(false)),
          )
        }
      >
        <Form form={requestForm} layout="vertical">
          <div className="grid grid-cols-2 gap-x-3">
            <Form.Item
              name="amount"
              label="Amount (₹)"
              rules={[
                { required: true, pattern: MONEY, message: 'Up to 2 decimals.' },
                { validator: (_r, value: string) => (Number(value) > 0 && Number(value) <= Number(invoice.available) ? Promise.resolve() : Promise.reject(new Error(`Between 0 and ${invoice.available}.`))) },
              ]}
            >
              <Input inputMode="decimal" />
            </Form.Item>
            <Form.Item name="plannedDate" label="Planned date" rules={[{ required: true }]}>
              <Input type="date" />
            </Form.Item>
          </div>
          <Form.Item name="mode" label="Mode">
            <Select options={PAYMENT_MODES.map((value) => ({ value, label: value }))} />
          </Form.Item>
          <Form.Item name="bankAccount" label="Bank account reference">
            <Input maxLength={100} placeholder="e.g. HDFC ****4321" />
          </Form.Item>
          <Form.Item name="remarks" label="Remarks">
            <Input.TextArea rows={2} maxLength={2000} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={paying !== null}
        title={paying ? `Record ${paying.code} as paid · ${formatInr(paying.amount)}` : ''}
        okText="Mark paid"
        onCancel={() => setPaying(null)}
        onOk={() =>
          paidForm.validateFields().then((values) =>
            act(
              markPaymentPaid(paying!.id, { paidDate: values.paidDate, mode: values.mode, reference: values.reference.trim(), bankAccount: values.bankAccount?.trim() || null }),
              'Payment recorded.',
            ).then((ok) => ok && setPaying(null)),
          )
        }
      >
        <Form form={paidForm} layout="vertical">
          <div className="grid grid-cols-2 gap-x-3">
            <Form.Item name="paidDate" label="Paid on" rules={[{ required: true }]}>
              <Input type="date" max={todayIso()} />
            </Form.Item>
            <Form.Item name="mode" label="Mode">
              <Select options={PAYMENT_MODES.map((value) => ({ value, label: value }))} />
            </Form.Item>
          </div>
          <Form.Item name="reference" label="UTR / cheque / transaction ref." rules={[{ required: true, min: 2, message: 'Enter the payment reference.' }]}>
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item name="bankAccount" label="Bank account reference">
            <Input maxLength={100} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
