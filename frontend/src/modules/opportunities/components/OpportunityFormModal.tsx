import type { LeadOwnerOption, OpportunityView } from '@sipl/shared';
import { Form, Input, InputNumber, Modal, Select, message } from 'antd';
import { useEffect, useState } from 'react';
import { readApiError } from '@/modules/auth/services/auth-api';
import { fetchLeadOwners } from '@/modules/leads/services/lead-api';
import { createOpportunity, updateOpportunity } from '@/modules/opportunities/services/opportunity-api';

type Values = {
  title?: string | undefined;
  estimatedValue?: string | undefined;
  probability: number;
  expectedClosureDate?: string | undefined;
  competition?: string | undefined;
  notes?: string | undefined;
  ownerUserId?: string | undefined;
};

const clean = (value: string | undefined | null) => (value && value.trim().length > 0 ? value.trim() : null);

/** Creates an opportunity from a qualified lead, or edits an existing open opportunity. */
export function OpportunityFormModal({
  open,
  lead,
  opportunity,
  onClose,
  onSaved,
}: {
  open: boolean;
  lead?: { id: string; code: string; projectName: string; expectedValue: string | null; ownerId: string } | undefined;
  opportunity?: OpportunityView | undefined;
  onClose: () => void;
  onSaved: (saved: OpportunityView) => void;
}) {
  const [form] = Form.useForm<Values>();
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  const [saving, setSaving] = useState(false);
  const editing = Boolean(opportunity);

  useEffect(() => {
    if (!open) {
      return;
    }
    form.resetFields();
    void fetchLeadOwners()
      .then(setOwners)
      .catch(() => undefined);
    if (opportunity) {
      form.setFieldsValue({
        title: opportunity.title,
        estimatedValue: opportunity.estimatedValue ?? undefined,
        probability: opportunity.probability,
        expectedClosureDate: opportunity.expectedClosureDate ?? undefined,
        competition: opportunity.competition ?? undefined,
        notes: opportunity.notes ?? undefined,
        ownerUserId: opportunity.owner.id,
      });
    } else if (lead) {
      form.setFieldsValue({
        title: lead.projectName,
        estimatedValue: lead.expectedValue ?? undefined,
        probability: 25,
        ownerUserId: lead.ownerId,
      });
    }
  }, [open, opportunity, lead, form]);

  return (
    <Modal
      open={open}
      title={editing ? `Edit ${opportunity?.code}` : `Convert ${lead?.code} to an opportunity`}
      okText={editing ? 'Save changes' : 'Create opportunity'}
      confirmLoading={saving}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          setSaving(true);
          const input = {
            title: clean(values.title),
            estimatedValue: clean(values.estimatedValue),
            probability: values.probability,
            expectedClosureDate: clean(values.expectedClosureDate),
            competition: clean(values.competition),
            notes: clean(values.notes),
            ownerUserId: values.ownerUserId ?? null,
          };
          try {
            const saved =
              editing && opportunity
                ? await updateOpportunity(opportunity.id, {
                    ...input,
                    title: input.title ?? opportunity.title,
                    ownerUserId: input.ownerUserId ?? opportunity.owner.id,
                  })
                : await createOpportunity({ ...input, leadId: lead?.id ?? '' });
            void message.success(editing ? 'Opportunity updated.' : `Opportunity ${saved.code} created.`);
            onSaved(saved);
          } catch (reason) {
            void message.error(readApiError(reason, 'Unable to save the opportunity.'));
          } finally {
            setSaving(false);
          }
        });
      }}
    >
      <Form form={form} layout="vertical" requiredMark="optional">
        <Form.Item name="title" label="Opportunity title" rules={[{ required: editing, min: 2 }]}>
          <Input maxLength={200} />
        </Form.Item>
        <div className="grid gap-x-3 md:grid-cols-2">
          <Form.Item
            name="estimatedValue"
            label="Estimated value (₹)"
            rules={[{ pattern: /^\d{1,12}(\.\d{1,2})?$/, message: 'Enter an amount with up to 2 decimals.' }]}
          >
            <Input inputMode="decimal" placeholder="e.g. 4500000" />
          </Form.Item>
          <Form.Item name="probability" label="Probability (%)" rules={[{ required: true }]}>
            <InputNumber min={0} max={100} className="w-full" />
          </Form.Item>
          <Form.Item name="expectedClosureDate" label="Expected closure date">
            <Input type="date" />
          </Form.Item>
          <Form.Item name="ownerUserId" label="Owner">
            <Select showSearch optionFilterProp="label" options={owners.map((owner) => ({ value: owner.id, label: owner.name }))} />
          </Form.Item>
        </div>
        <Form.Item name="competition" label="Competition">
          <Input.TextArea rows={2} maxLength={1000} placeholder="Competing firms, their strengths, price position" />
        </Form.Item>
        <Form.Item name="notes" label="Notes">
          <Input.TextArea rows={3} maxLength={5000} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
