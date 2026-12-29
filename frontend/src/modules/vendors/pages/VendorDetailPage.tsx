import { ArrowLeftOutlined, CheckOutlined, DeleteOutlined, EditOutlined, LockOutlined, PlusOutlined, RollbackOutlined, SendOutlined, StopOutlined, UnlockOutlined } from '@ant-design/icons';
import { VENDOR_DOCUMENT_LABELS, VENDOR_DOCUMENT_TYPES, type VendorDetail, type VendorDocumentType, type VendorDocumentView } from '@sipl/shared';
import { Alert, Button, Card, Descriptions, Empty, Form, Input, Modal, Select, Table, Timeline, message } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { VendorStatusPill } from '@/components/common/MasterPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDateTime, formatDisplayDate } from '@/modules/leads/format';
import {
  addVendorDocument,
  blockVendor,
  decideVendor,
  fetchVendor,
  removeVendorDocument,
  submitVendor,
  unblockVendor,
} from '@/modules/materials/services/master-api';
import { RemarksModal } from '@/modules/projects/components/ProjectDialogs';
import { VendorFormModal } from '@/modules/vendors/components/VendorFormModal';

const text = (value: string | number | null | undefined) => (value === null || value === undefined || value === '' ? '—' : String(value));
const ACTION_LABELS: Record<VendorDetail['history'][number]['action'], string> = {
  SUBMITTED: 'Submitted for approval',
  CHANGE_SUBMITTED: 'Tax or bank change submitted',
  APPROVED: 'Approved',
  SENT_BACK: 'Sent back',
  BLOCKED: 'Blocked',
  UNBLOCKED: 'Unblocked',
};
const DOC_STATE: Record<VendorDocumentView['state'], { label: string; className: string }> = {
  VALID: { label: 'Valid', className: 'text-green-700' },
  EXPIRING: { label: 'Expiring soon', className: 'font-semibold text-amber-600' },
  EXPIRED: { label: 'Expired', className: 'font-semibold text-red-600' },
  NO_EXPIRY: { label: 'No expiry', className: 'text-slate-500' },
};

type Prompt = { kind: 'approve' | 'sendBack' | 'block' | 'unblock' } | null;

export function VendorDetailPage() {
  const navigate = useNavigate();
  const { vendorId = '' } = useParams();
  const [detail, setDetail] = useState<VendorDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [addingDoc, setAddingDoc] = useState(false);
  const [docForm] = Form.useForm<{ docType: VendorDocumentType; docNumber?: string; validFrom?: string; validTo?: string; notes?: string }>();

  const load = () =>
    fetchVendor(vendorId)
      .then((result) => {
        setDetail(result);
        setError(null);
      })
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to open this vendor.')));

  useEffect(() => {
    void load();
  }, [vendorId]);

  if (!detail) {
    return error ? <Alert type="error" showIcon title={error} /> : null;
  }
  const { vendor, can } = detail;
  const apply = (next: Promise<VendorDetail>) => next.then(setDetail);
  const lastSendBack = [...detail.history].reverse().find((item) => item.action === 'SENT_BACK');

  return (
    <div className="space-y-4">
      <PageTitle
        title={
          <span className="flex flex-wrap items-center gap-3">
            {vendor.code}
            <VendorStatusPill status={vendor.status} />
          </span>
        }
        subtitle={vendor.legalName}
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/masters/vendors')}>
              Vendors
            </Button>
            {can.edit ? (
              <Button icon={<EditOutlined />} onClick={() => setEditing(true)}>
                Edit
              </Button>
            ) : null}
            {can.submit ? (
              <Button
                type="primary"
                icon={<SendOutlined />}
                onClick={() =>
                  void apply(submitVendor(vendor.id))
                    .then(() => void message.success('Submitted for approval.'))
                    .catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to submit.')))
                }
              >
                Submit for approval
              </Button>
            ) : null}
            {can.decide ? (
              <>
                <Button icon={<RollbackOutlined />} onClick={() => setPrompt({ kind: 'sendBack' })}>
                  Send back
                </Button>
                <Button type="primary" icon={<CheckOutlined />} onClick={() => setPrompt({ kind: 'approve' })}>
                  Approve
                </Button>
              </>
            ) : null}
            {can.block ? (
              <Button danger icon={<StopOutlined />} onClick={() => setPrompt({ kind: 'block' })}>
                Block
              </Button>
            ) : null}
            {can.unblock ? (
              <Button icon={<UnlockOutlined />} onClick={() => setPrompt({ kind: 'unblock' })}>
                Unblock
              </Button>
            ) : null}
          </>
        }
      />

      {detail.waitingForOtherApprover ? (
        <Alert type="warning" showIcon title="You submitted this vendor, so another approver must approve it." />
      ) : vendor.status === 'PENDING_APPROVAL' ? (
        <Alert type="warning" showIcon title={`Waiting for approval${vendor.submittedBy ? ` · submitted by ${vendor.submittedBy.name}` : ''}`} />
      ) : null}
      {vendor.status === 'DRAFT' && lastSendBack ? (
        <Alert type="warning" showIcon title={`Sent back by ${lastSendBack.actor.name}`} description={lastSendBack.remarks} />
      ) : null}
      {vendor.status === 'BLOCKED' ? <Alert type="error" showIcon title="Blocked — not selectable for purchase" description={vendor.blockedReason} /> : null}
      {vendor.documentAlerts.expired > 0 ? (
        <Alert type="error" showIcon title={`${vendor.documentAlerts.expired} document${vendor.documentAlerts.expired === 1 ? ' has' : 's have'} expired. Ask the vendor for renewals.`} />
      ) : null}

      <div className="detail-grid">
        <div className="space-y-4">
          <Card title="Company and contact">
            <Descriptions column={{ xs: 1, md: 2 }} size="small">
              <Descriptions.Item label="Legal name">{vendor.legalName}</Descriptions.Item>
              <Descriptions.Item label="Trade name">{text(vendor.tradeName)}</Descriptions.Item>
              <Descriptions.Item label="GSTIN">{text(vendor.gstin)}</Descriptions.Item>
              <Descriptions.Item label="PAN">{text(vendor.pan)}</Descriptions.Item>
              <Descriptions.Item label="Contact">{text(vendor.contactPerson)}</Descriptions.Item>
              <Descriptions.Item label="Phone">{text(vendor.phone)}</Descriptions.Item>
              <Descriptions.Item label="Email">{text(vendor.email)}</Descriptions.Item>
              <Descriptions.Item label="Supplies">{vendor.categories.map((item) => item.name).join(', ') || '—'}</Descriptions.Item>
              <Descriptions.Item label="Address" span={2}>
                {[vendor.addressLine1, vendor.addressLine2, vendor.city, vendor.state, vendor.postalCode].filter(Boolean).join(', ') || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Payment terms">{text(vendor.paymentTerms)}</Descriptions.Item>
              <Descriptions.Item label="Credit days">{text(vendor.creditDays)}</Descriptions.Item>
            </Descriptions>
          </Card>

          <Card
            title="Documents"
            extra={
              can.manageDocuments ? (
                <Button
                  size="small"
                  icon={<PlusOutlined />}
                  onClick={() => {
                    docForm.resetFields();
                    setAddingDoc(true);
                  }}
                >
                  Add document
                </Button>
              ) : null
            }
          >
            {detail.documents.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No documents recorded." />
            ) : (
              <Table<VendorDocumentView>
                size="small"
                rowKey="id"
                pagination={false}
                dataSource={detail.documents}
                columns={[
                  { title: 'Document', key: 'type', render: (_v, row) => VENDOR_DOCUMENT_LABELS[row.docType] },
                  { title: 'Number', key: 'number', render: (_v, row) => text(row.docNumber) },
                  { title: 'Valid until', key: 'to', render: (_v, row) => formatDisplayDate(row.validTo) },
                  { title: 'State', key: 'state', render: (_v, row) => <span className={DOC_STATE[row.state].className}>{DOC_STATE[row.state].label}</span> },
                  ...(can.manageDocuments
                    ? [
                        {
                          title: '',
                          key: 'remove',
                          width: 50,
                          render: (_v: unknown, row: VendorDocumentView) => (
                            <button
                              type="button"
                              className="row-action"
                              aria-label="Remove document"
                              onClick={() =>
                                Modal.confirm({
                                  title: `Remove ${VENDOR_DOCUMENT_LABELS[row.docType]}?`,
                                  okText: 'Remove',
                                  okButtonProps: { danger: true },
                                  onOk: () => apply(removeVendorDocument(vendor.id, row.id)),
                                })
                              }
                            >
                              <DeleteOutlined />
                            </button>
                          ),
                        },
                      ]
                    : []),
                ]}
              />
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card title={<span className="flex items-center gap-2">{can.seeBank ? null : <LockOutlined />}Bank account</span>}>
            {vendor.bank.onFile || vendor.bank.bankName ? (
              <Descriptions column={1} size="small">
                <Descriptions.Item label="Bank">{text(vendor.bank.bankName)}</Descriptions.Item>
                <Descriptions.Item label="Account name">{text(vendor.bank.accountName)}</Descriptions.Item>
                <Descriptions.Item label="Account number">{text(vendor.bank.accountNumber)}</Descriptions.Item>
                <Descriptions.Item label="IFSC">{text(vendor.bank.ifsc)}</Descriptions.Item>
              </Descriptions>
            ) : (
              <span className="text-sm text-slate-500">No bank details on file.</span>
            )}
            {!can.seeBank ? <p className="mt-2 text-xs text-slate-500">Bank details are masked. They need bank access to view.</p> : null}
          </Card>
          <Card title="Approval history">
            {detail.history.length === 0 ? (
              <span className="text-sm text-slate-500">Not submitted yet.</span>
            ) : (
              <Timeline
                items={detail.history.map((item) => ({
                  color: item.action === 'APPROVED' || item.action === 'UNBLOCKED' ? 'green' : item.action === 'BLOCKED' ? 'red' : 'orange',
                  content: (
                    <div className="text-sm">
                      <strong>{ACTION_LABELS[item.action]}</strong> · round {item.round}
                      {item.remarks ? <div>{item.remarks}</div> : null}
                      <div className="text-xs text-slate-500">
                        {item.actor.name} · {formatDateTime(item.createdAt)}
                      </div>
                    </div>
                  ),
                }))}
              />
            )}
          </Card>
        </div>
      </div>

      <VendorFormModal
        open={editing}
        vendor={vendor}
        onClose={() => setEditing(false)}
        onSaved={(_id, note) => {
          setEditing(false);
          void message.success('Vendor saved.');
          if (note) void message.warning(note, 8);
          void load();
        }}
      />
      <RemarksModal
        open={prompt !== null}
        title={
          prompt?.kind === 'approve'
            ? `Approve ${vendor.code}`
            : prompt?.kind === 'sendBack'
              ? `Send ${vendor.code} back`
              : prompt?.kind === 'block'
                ? `Block ${vendor.code}`
                : `Unblock ${vendor.code}`
        }
        okText={prompt?.kind === 'approve' ? 'Approve' : prompt?.kind === 'sendBack' ? 'Send back' : prompt?.kind === 'block' ? 'Block' : 'Unblock'}
        danger={prompt?.kind === 'block' || prompt?.kind === 'sendBack'}
        required={prompt?.kind !== 'approve'}
        label={prompt?.kind === 'block' || prompt?.kind === 'unblock' ? 'Reason' : 'Remarks'}
        onClose={() => setPrompt(null)}
        onSubmit={(remarks) => {
          if (!prompt) return Promise.resolve();
          if (prompt.kind === 'block') return apply(blockVendor(vendor.id, remarks ?? ''));
          if (prompt.kind === 'unblock') return apply(unblockVendor(vendor.id, remarks ?? ''));
          return apply(decideVendor(vendor.id, { decision: prompt.kind === 'approve' ? 'APPROVE' : 'SEND_BACK', remarks }));
        }}
      />
      <Modal
        open={addingDoc}
        title="Add vendor document"
        okText="Add"
        destroyOnHidden
        onCancel={() => setAddingDoc(false)}
        onOk={() => {
          void docForm.validateFields().then(async (values) => {
            try {
              await apply(
                addVendorDocument(vendor.id, {
                  docType: values.docType,
                  docNumber: values.docNumber?.trim() || null,
                  validFrom: values.validFrom || null,
                  validTo: values.validTo || null,
                  notes: values.notes?.trim() || null,
                }),
              );
              setAddingDoc(false);
            } catch (reason) {
              void message.error(readApiError(reason, 'Unable to add the document.'));
            }
          });
        }}
      >
        <Form form={docForm} layout="vertical">
          <Form.Item name="docType" label="Document" rules={[{ required: true }]}>
            <Select options={VENDOR_DOCUMENT_TYPES.map((value) => ({ value, label: VENDOR_DOCUMENT_LABELS[value] }))} />
          </Form.Item>
          <Form.Item name="docNumber" label="Number">
            <Input maxLength={100} />
          </Form.Item>
          <div className="grid gap-x-3 md:grid-cols-2">
            <Form.Item name="validFrom" label="Valid from">
              <Input type="date" />
            </Form.Item>
            <Form.Item name="validTo" label="Valid until" extra="Leave empty if it does not expire.">
              <Input type="date" />
            </Form.Item>
          </div>
          <Form.Item name="notes" label="Notes">
            <Input maxLength={500} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
