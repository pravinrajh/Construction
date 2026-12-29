import { WORK_PACKAGE_LABELS, WORK_PACKAGES, type LeadOwnerOption, type TenderView, type WorkPackage } from '@sipl/shared';
import { Checkbox, Form, Input, InputNumber, Modal, Select, message } from 'antd';
import { useEffect, useState } from 'react';
import { readApiError } from '@/modules/auth/services/auth-api';
import { fetchLeadOwners } from '@/modules/leads/services/lead-api';
import { todayIso } from '@/modules/leads/format';
import { createTender, updateTender } from '@/modules/tenders/services/tender-api';

type Values = {
  title: string;
  clientReference?: string | undefined;
  receivedDate: string;
  submissionDueDate?: string | undefined;
  packages: WorkPackage[];
  exclusions?: string | undefined;
  validityDays?: number | null | undefined;
  taxNotes?: string | undefined;
  ownerUserId?: string | undefined;
  status?: 'DRAFT' | 'SUBMITTED' | 'CLARIFICATION' | 'NEGOTIATION' | undefined;
  clarifications?: string | undefined;
  negotiationNotes?: string | undefined;
};

const clean = (value: string | undefined | null) => (value && value.trim().length > 0 ? value.trim() : null);

export function TenderFormModal({
  open,
  opportunity,
  tender,
  onClose,
  onSaved,
}: {
  open: boolean;
  opportunity?: { id: string; code: string; title: string; ownerId: string } | undefined;
  tender?: TenderView | undefined;
  onClose: () => void;
  onSaved: (saved: TenderView) => void;
}) {
  const [form] = Form.useForm<Values>();
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  const [saving, setSaving] = useState(false);
  const editing = Boolean(tender);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    void fetchLeadOwners()
      .then(setOwners)
      .catch(() => undefined);
    if (tender) {
      form.setFieldsValue({
        title: tender.title,
        clientReference: tender.clientReference ?? undefined,
        receivedDate: tender.receivedDate,
        submissionDueDate: tender.submissionDueDate ?? undefined,
        packages: tender.packages,
        exclusions: tender.exclusions ?? undefined,
        validityDays: tender.validityDays,
        taxNotes: tender.taxNotes ?? undefined,
        ownerUserId: tender.owner.id,
        status: tender.status === 'WON' || tender.status === 'LOST' ? 'NEGOTIATION' : tender.status,
        clarifications: tender.clarifications ?? undefined,
        negotiationNotes: tender.negotiationNotes ?? undefined,
      });
    } else if (opportunity) {
      form.setFieldsValue({
        title: opportunity.title,
        receivedDate: todayIso(),
        packages: ['INTERIOR'],
        validityDays: 30,
        ownerUserId: opportunity.ownerId,
      });
    }
  }, [open, tender, opportunity, form]);

  return (
    <Modal
      open={open}
      width={720}
      title={editing ? `Edit ${tender?.code}` : `New tender for ${opportunity?.code}`}
      okText={editing ? 'Save changes' : 'Create tender'}
      confirmLoading={saving}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          setSaving(true);
          const base = {
            title: values.title.trim(),
            clientReference: clean(values.clientReference),
            receivedDate: values.receivedDate,
            submissionDueDate: clean(values.submissionDueDate),
            packages: values.packages,
            exclusions: clean(values.exclusions),
            validityDays: values.validityDays ?? null,
            taxNotes: clean(values.taxNotes),
          };
          try {
            const saved =
              editing && tender
                ? await updateTender(tender.id, {
                    ...base,
                    ownerUserId: values.ownerUserId ?? tender.owner.id,
                    status: values.status ?? 'DRAFT',
                    clarifications: clean(values.clarifications),
                    negotiationNotes: clean(values.negotiationNotes),
                  })
                : await createTender({ ...base, ownerUserId: values.ownerUserId ?? null, opportunityId: opportunity?.id ?? '' });
            void message.success(editing ? 'Tender updated.' : `Tender ${saved.code} created.`);
            onSaved(saved);
          } catch (reason) {
            void message.error(readApiError(reason, 'Unable to save the tender.'));
          } finally {
            setSaving(false);
          }
        });
      }}
    >
      <Form form={form} layout="vertical" requiredMark="optional">
        <Form.Item name="title" label="Tender / enquiry title" rules={[{ required: true, min: 2 }]}>
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item name="packages" label="Packages in scope" rules={[{ required: true, type: 'array', min: 1, message: 'Choose at least one package.' }]}>
          <Checkbox.Group options={WORK_PACKAGES.map((value) => ({ value, label: WORK_PACKAGE_LABELS[value] }))} />
        </Form.Item>
        <div className="grid gap-x-3 md:grid-cols-3">
          <Form.Item name="clientReference" label="Client reference">
            <Input maxLength={100} placeholder="RFQ / enquiry no." />
          </Form.Item>
          <Form.Item name="receivedDate" label="Received on" rules={[{ required: true }]}>
            <Input type="date" />
          </Form.Item>
          <Form.Item name="submissionDueDate" label="Submission due">
            <Input type="date" />
          </Form.Item>
          <Form.Item name="validityDays" label="Validity (days)">
            <InputNumber min={1} max={365} className="w-full" />
          </Form.Item>
          <Form.Item name="ownerUserId" label="Owner">
            <Select showSearch optionFilterProp="label" options={owners.map((owner) => ({ value: owner.id, label: owner.name }))} />
          </Form.Item>
          {editing ? (
            <Form.Item name="status" label="Status">
              <Select
                options={[
                  { value: 'DRAFT', label: 'In preparation' },
                  { value: 'SUBMITTED', label: 'Submitted' },
                  { value: 'CLARIFICATION', label: 'Clarification' },
                  { value: 'NEGOTIATION', label: 'Negotiation' },
                ]}
              />
            </Form.Item>
          ) : null}
        </div>
        <Form.Item name="taxNotes" label="Taxes">
          <Input maxLength={1000} placeholder="e.g. GST 18% extra as applicable" />
        </Form.Item>
        <Form.Item name="exclusions" label="Exclusions">
          <Input.TextArea rows={2} maxLength={5000} />
        </Form.Item>
        {editing ? (
          <>
            <Form.Item name="clarifications" label="Client clarifications">
              <Input.TextArea rows={3} maxLength={10000} />
            </Form.Item>
            <Form.Item name="negotiationNotes" label="Negotiation notes">
              <Input.TextArea rows={3} maxLength={10000} />
            </Form.Item>
          </>
        ) : null}
      </Form>
    </Modal>
  );
}
