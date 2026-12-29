import { FOLLOW_UP_METHOD_LABELS, FOLLOW_UP_METHODS, type FollowUpMethod, type LeadOwnerOption } from '@sipl/shared';
import { Form, Input, Modal, Select, message } from 'antd';
import { useEffect, useState } from 'react';
import { readApiError } from '@/modules/auth/services/auth-api';
import { logFollowUp } from '@/modules/leads/services/follow-up-api';
import { fetchLeadOwners } from '@/modules/leads/services/lead-api';

type Values = {
  followUpAt: string;
  method: FollowUpMethod;
  summary: string;
  nextAction?: string | undefined;
  nextFollowUpDate?: string | undefined;
  opportunityId?: string | undefined;
  ownerUserId?: string | undefined;
};

function localDateTime(date = new Date()): string {
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 16);
}

export function FollowUpModal({
  open,
  leadId,
  leadCode,
  opportunities = [],
  defaultOpportunityId,
  onClose,
  onSaved,
}: {
  open: boolean;
  leadId: string;
  leadCode: string;
  opportunities?: Array<{ id: string; code: string; title: string }>;
  defaultOpportunityId?: string | undefined;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<Values>();
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    form.resetFields();
    form.setFieldsValue({ followUpAt: localDateTime(), method: 'CALL', opportunityId: defaultOpportunityId });
    void fetchLeadOwners()
      .then(setOwners)
      .catch(() => undefined);
  }, [open, defaultOpportunityId, form]);

  return (
    <Modal
      open={open}
      title={`Log follow-up · ${leadCode}`}
      okText="Save follow-up"
      confirmLoading={saving}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          setSaving(true);
          try {
            await logFollowUp(leadId, {
              followUpAt: new Date(values.followUpAt).toISOString(),
              method: values.method,
              summary: values.summary,
              nextAction: values.nextAction?.trim() || null,
              nextFollowUpDate: values.nextFollowUpDate || null,
              opportunityId: values.opportunityId ?? null,
              ownerUserId: values.ownerUserId ?? null,
            });
            void message.success('Follow-up saved.');
            form.resetFields();
            onSaved();
          } catch (reason) {
            void message.error(readApiError(reason, 'Unable to save the follow-up.'));
          } finally {
            setSaving(false);
          }
        });
      }}
    >
      <Form form={form} layout="vertical" requiredMark="optional">
        <div className="grid gap-x-3 md:grid-cols-2">
          <Form.Item name="followUpAt" label="Date and time" rules={[{ required: true, message: 'Enter when it happened.' }]}>
            <Input type="datetime-local" />
          </Form.Item>
          <Form.Item name="method" label="Communication method" rules={[{ required: true }]}>
            <Select options={FOLLOW_UP_METHODS.map((value) => ({ value, label: FOLLOW_UP_METHOD_LABELS[value] }))} />
          </Form.Item>
        </div>
        <Form.Item
          name="summary"
          label="Discussion summary"
          rules={[{ required: true, min: 3, message: 'Write a short discussion summary.' }]}
        >
          <Input.TextArea rows={4} maxLength={5000} showCount />
        </Form.Item>
        <Form.Item name="nextAction" label="Next action">
          <Input maxLength={500} placeholder="For example: share revised layout" />
        </Form.Item>
        <div className="grid gap-x-3 md:grid-cols-2">
          <Form.Item
            name="nextFollowUpDate"
            label="Next follow-up date"
            extra="Leave empty to clear the reminder."
          >
            <Input type="date" />
          </Form.Item>
          <Form.Item name="ownerUserId" label="Owner" extra="Defaults to you.">
            <Select allowClear showSearch optionFilterProp="label" options={owners.map((owner) => ({ value: owner.id, label: owner.name }))} />
          </Form.Item>
        </div>
        {opportunities.length > 0 ? (
          <Form.Item name="opportunityId" label="Opportunity">
            <Select allowClear options={opportunities.map((item) => ({ value: item.id, label: `${item.code} · ${item.title}` }))} />
          </Form.Item>
        ) : null}
      </Form>
    </Modal>
  );
}
