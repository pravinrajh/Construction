import { ArrowLeftOutlined, CheckOutlined, CloseOutlined, EditOutlined, FileAddOutlined, RollbackOutlined, SendOutlined, StopOutlined } from '@ant-design/icons';
import { RETURN_LABELS, type GrnDetail, type GrnLineView, type ReturnStatus } from '@sipl/shared';
import { Alert, Button, Card, Descriptions, Form, Input, Modal, Select, Table, message } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { GrnBillingPill, GrnStatusPill, InspectionPill, InvoiceStatusPill, ReturnPill } from '@/components/common/ReceiptPills';
import { DocumentsCard } from '@/modules/documents/components/DocumentsCard';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDateTime, formatDisplayDate, formatInr } from '@/modules/leads/format';
import { RemarksModal } from '@/modules/projects/components/ProjectDialogs';
import { newInvoicePath } from '@/modules/receipts/components/PoTrail';
import { cancelGrn, decideGrn, fetchGrn, submitGrn, updateGrnReturn } from '@/modules/receipts/services/receipts-api';

const qty = (value: string) => Number(value).toLocaleString('en-IN', { maximumFractionDigits: 3 });
type Prompt = 'APPROVE' | 'REJECT' | 'CANCEL' | null;

export function GrnDetailPage() {
  const navigate = useNavigate();
  const { grnId = '' } = useParams();
  const [detail, setDetail] = useState<GrnDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnForm] = Form.useForm<{ returnStatus: ReturnStatus; remarks: string }>();

  useEffect(() => {
    void fetchGrn(grnId)
      .then(setDetail)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to open this GRN.')));
  }, [grnId]);

  if (!detail) return error ? <Alert type="error" showIcon title={error} /> : null;
  const { grn, can } = detail;
  const act = (work: Promise<GrnDetail>, done: string) =>
    work
      .then((next) => {
        setDetail(next);
        void message.success(done);
      })
      .catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to update the GRN.')));

  return (
    <div className="space-y-4">
      <PageTitle
        title={
          <span className="flex flex-wrap items-center gap-3">
            {grn.code}
            <GrnStatusPill status={grn.status} />
            <ReturnPill status={grn.returnStatus} />
          </span>
        }
        subtitle={`${detail.po?.displayCode ?? ''} · ${detail.vendor?.name ?? ''} · ${detail.project?.code ?? ''} ${detail.project?.name ?? ''}`}
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/stores?tab=grns')}>
              All GRNs
            </Button>
            {can.cancel ? (
              <Button danger icon={<StopOutlined />} onClick={() => setPrompt('CANCEL')}>
                Cancel GRN
              </Button>
            ) : null}
            {can.edit ? (
              <Button icon={<EditOutlined />} onClick={() => navigate(`/stores/grns/${grn.id}/edit`)}>
                Edit
              </Button>
            ) : null}
            {can.updateReturn ? (
              <Button
                icon={<RollbackOutlined />}
                onClick={() => {
                  returnForm.setFieldsValue({ returnStatus: grn.returnStatus === 'RETURNED' ? 'REPLACED' : 'RETURNED', remarks: '' });
                  setReturnOpen(true);
                }}
              >
                Update return
              </Button>
            ) : null}
            {can.invoice && detail.po ? (
              <Button type="primary" icon={<FileAddOutlined />} onClick={() => navigate(newInvoicePath(detail.po!.id, [grn.id]))}>
                Create invoice
              </Button>
            ) : null}
            {can.submit ? (
              <Button
                type="primary"
                icon={<SendOutlined />}
                onClick={() =>
                  Modal.confirm({
                    title: `Submit ${grn.code}?`,
                    content:
                      detail.discrepancies.length === 0
                        ? 'No discrepancy: it will be accepted straight away and the PO balance updated.'
                        : `${detail.discrepancies.length} finding(s) will go to an approver before the quantity counts as received.`,
                    okText: 'Submit',
                    onOk: () => act(submitGrn(grn.id), 'GRN submitted.'),
                  })
                }
              >
                Submit
              </Button>
            ) : null}
            {can.decide ? (
              <>
                <Button danger icon={<CloseOutlined />} onClick={() => setPrompt('REJECT')}>
                  Reject
                </Button>
                <Button type="primary" icon={<CheckOutlined />} onClick={() => setPrompt('APPROVE')}>
                  Approve
                </Button>
              </>
            ) : null}
          </>
        }
      />

      {detail.discrepancies.length > 0 ? (
        <Alert
          type={grn.status === 'APPROVED' ? 'info' : 'warning'}
          showIcon
          title={
            detail.discrepanciesArePreview
              ? 'These will need an approver when you submit'
              : grn.status === 'PENDING_APPROVAL'
                ? detail.createdByYouAndPending
                  ? 'Waiting for an approver (you recorded this GRN, so you cannot approve it)'
                  : 'Discrepancies to review'
                : 'Discrepancies'
          }
          description={
            <ul className="list-disc pl-4">
              {detail.discrepancies.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          }
        />
      ) : grn.status === 'DRAFT' ? (
        <Alert type="success" showIcon title="No discrepancy so far. This GRN will be accepted on submission." />
      ) : null}
      {grn.decisionRemarks && grn.status !== 'DRAFT' ? (
        <Alert type={grn.status === 'REJECTED' || grn.status === 'CANCELLED' ? 'error' : 'info'} showIcon title={grn.status === 'CANCELLED' ? 'Cancelled' : 'Decision'} description={grn.decisionRemarks} />
      ) : null}

      <div className="detail-grid">
        <Card title="Lines">
          <Table<GrnLineView>
            size="small"
            rowKey="id"
            pagination={false}
            dataSource={detail.lines}
            scroll={{ x: 620 }}
            className="pt-tight"
            columns={[
              {
                title: 'Item',
                key: 'item',
                render: (_v, line) => (
                  <span className="client-text">
                    <strong>{line.description}</strong>
                    <span>
                      PO qty {qty(line.orderedQty)} {line.uom} · {formatInr(line.rate)} + {Number(line.taxPercent)}%
                    </span>
                  </span>
                ),
              },
              { title: 'Delivery note', key: 'challan', width: 85, align: 'right', render: (_v, line) => qty(line.challanQty) },
              {
                title: 'Received',
                key: 'received',
                width: 85,
                align: 'right',
                render: (_v, line) => (
                  <span className="flex flex-col items-end">
                    {qty(line.receivedQty)}
                    {Number(line.shortQty) > 0 ? <span className="text-xs text-amber-700">short {qty(line.shortQty)}</span> : null}
                  </span>
                ),
              },
              { title: 'Accepted', key: 'accepted', width: 85, align: 'right', render: (_v, line) => <strong>{qty(line.acceptedQty)}</strong> },
              {
                title: 'Rejected',
                key: 'rejected',
                width: 130,
                render: (_v, line) =>
                  Number(line.rejectedQty) > 0 ? (
                    <span className="flex flex-col">
                      <span className="font-semibold text-red-600">{qty(line.rejectedQty)}</span>
                      <span className="text-xs text-slate-500">{line.rejectionReason}</span>
                    </span>
                  ) : (
                    '0'
                  ),
              },
              {
                title: 'Invoiced',
                key: 'billed',
                width: 85,
                align: 'right',
                render: (_v, line) => {
                  const left = Number(line.acceptedQty) - Number(line.billedQty);
                  return (
                    <span className="flex flex-col items-end">
                      {qty(line.billedQty)}
                      {grn.status === 'APPROVED' && left > 0 ? <span className="text-xs text-amber-700">{qty(String(left))} left</span> : null}
                    </span>
                  );
                },
              },
            ]}
          />
          <div className="mt-3 text-right text-sm">
            Accepted value with GST <strong className="money">{formatInr(grn.acceptedValue)}</strong>
          </div>
        </Card>
        <div className="lead-column">
        <Card title="Delivery">
          <Descriptions column={1} size="small">
            <Descriptions.Item label="Purchase order">
              {detail.po ? (
                <button type="button" className="link-button" onClick={() => navigate(`/procurement/purchase-orders/${detail.po!.id}`)}>
                  {detail.po.displayCode}
                </button>
              ) : (
                '—'
              )}
              {grn.poRevision > 0 ? <span className="block text-xs text-slate-500">Received against revision R{grn.poRevision}</span> : null}
            </Descriptions.Item>
            <Descriptions.Item label="Vendor">{detail.vendor?.name ?? '—'}</Descriptions.Item>
            <Descriptions.Item label="Received on">{formatDisplayDate(grn.receiptDate)}</Descriptions.Item>
            <Descriptions.Item label="Delivery note">
              {grn.deliveryNote}
              {grn.deliveryNoteDate ? ` · ${formatDisplayDate(grn.deliveryNoteDate)}` : ''}
            </Descriptions.Item>
            {grn.vehicleNo ? <Descriptions.Item label="Vehicle">{grn.vehicleNo}</Descriptions.Item> : null}
            <Descriptions.Item label="Inspection">
              <InspectionPill status={grn.inspectionStatus} />
            </Descriptions.Item>
            {grn.remarks ? <Descriptions.Item label="Remarks">{grn.remarks}</Descriptions.Item> : null}
            <Descriptions.Item label="Recorded by">
              {grn.createdBy.name} · {formatDateTime(grn.createdAt)}
            </Descriptions.Item>
            {grn.approvedAt ? (
              <Descriptions.Item label="Accepted">
                {formatDateTime(grn.approvedAt)}
                {grn.decidedBy ? ` · ${grn.decidedBy.name}` : ' · on submission'}
              </Descriptions.Item>
            ) : null}
            {grn.returnStatus !== 'NONE' ? (
              <Descriptions.Item label="Rejected material">
                {RETURN_LABELS[grn.returnStatus]}
                {grn.returnRemarks ? <span className="block text-xs text-slate-500">{grn.returnRemarks}</span> : null}
              </Descriptions.Item>
            ) : null}
          </Descriptions>
        </Card>
        {detail.billing.status !== 'NONE' ? (
          <Card title="Supplier invoice" extra={<GrnBillingPill status={detail.billing.status} />}>
            {Number(detail.billing.toInvoice) > 0 ? (
              <p className="text-sm">
                <strong className="money">{formatInr(detail.billing.toInvoice)}</strong> with GST is still to be invoiced.
              </p>
            ) : (
              <p className="text-sm">All accepted quantity is on an invoice.</p>
            )}
            {detail.billing.invoices.map((invoice) => (
              <p key={invoice.id} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                {can.openInvoices ? (
                  <button type="button" className="link-button" onClick={() => navigate(`/accounts/invoices/${invoice.id}`)}>
                    {invoice.invoiceNo}
                  </button>
                ) : (
                  <strong>{invoice.invoiceNo}</strong>
                )}
                <InvoiceStatusPill status={invoice.status} />
              </p>
            ))}
          </Card>
        ) : null}
        <DocumentsCard key={grn.status} entity="GRN" entityId={grn.id} />
        </div>
      </div>

      <RemarksModal
        open={prompt !== null}
        title={prompt === 'APPROVE' ? `Accept ${grn.code} with these discrepancies` : prompt === 'REJECT' ? `Reject ${grn.code}` : `Cancel ${grn.code}`}
        okText={prompt === 'APPROVE' ? 'Approve' : prompt === 'REJECT' ? 'Reject' : 'Cancel GRN'}
        danger={prompt !== 'APPROVE'}
        required={prompt !== 'APPROVE'}
        label={prompt === 'CANCEL' ? 'Reason' : 'Remarks'}
        onClose={() => setPrompt(null)}
        onSubmit={(remarks) => {
          if (prompt === 'CANCEL') return cancelGrn(grn.id, remarks ?? '').then(setDetail);
          if (prompt === 'APPROVE' || prompt === 'REJECT') return decideGrn(grn.id, { decision: prompt, remarks }).then(setDetail);
          return Promise.resolve();
        }}
      />
      <Modal
        open={returnOpen}
        title="Rejected material"
        okText="Save"
        onCancel={() => setReturnOpen(false)}
        onOk={() =>
          returnForm.validateFields().then((values) =>
            act(updateGrnReturn(grn.id, values), 'Return updated.').then(() => setReturnOpen(false)),
          )
        }
      >
        <Form form={returnForm} layout="vertical">
          <Form.Item name="returnStatus" label="Status" rules={[{ required: true }]}>
            <Select
              options={(['PENDING', 'RETURNED', 'REPLACED'] as const).map((value) => ({ value, label: RETURN_LABELS[value] }))}
            />
          </Form.Item>
          <Form.Item name="remarks" label="Note" rules={[{ required: true, min: 3, message: 'Add a note, e.g. the return challan or replacement GRN.' }]}>
            <Input.TextArea rows={3} maxLength={2000} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
