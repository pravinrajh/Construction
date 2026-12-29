import type { PoCharge, PoTemplate, PoTemplateInput, PoTemplateList, VendorView } from '@sipl/shared';
import { Checkbox, Form, Input, Modal, Select, message } from 'antd';
import { useEffect, useState } from 'react';
import { readApiError } from '@/modules/auth/services/auth-api';
import { fetchVendors } from '@/modules/materials/services/master-api';
import { chargeProblem, ChargesEditor, cleanCharges, isPercent } from '@/modules/procurement/components/ChargesEditor';
import { savePoTemplate } from '@/modules/procurement/services/procurement-api';

export type TemplateStart = Partial<PoTemplateInput> & { id?: string };
type Fields = { name: string; description?: string; vendorId?: string; deliveryLocation?: string; deliveryDays?: string; paymentTerms?: string; otherTerms?: string; taxPercent: string; active: boolean };

export const templateStart = (template: PoTemplate): TemplateStart => ({ ...template, vendorId: template.vendor?.id ?? null });

/** Create or change a template. `start` also fills it from an existing purchase order. */
export function TemplateDialog({ start, onClose, onSaved }: { start: TemplateStart | null; onClose: () => void; onSaved: (list: PoTemplateList) => void }) {
  const [form] = Form.useForm<Fields>();
  const [charges, setCharges] = useState<PoCharge[]>([]);
  const [vendors, setVendors] = useState<VendorView[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!start) return;
    form.resetFields();
    form.setFieldsValue({
      name: start.name ?? '',
      description: start.description ?? '',
      deliveryLocation: start.deliveryLocation ?? '',
      deliveryDays: start.deliveryDays === null || start.deliveryDays === undefined ? '' : String(start.deliveryDays),
      paymentTerms: start.paymentTerms ?? '',
      otherTerms: start.otherTerms ?? '',
      taxPercent: String(Number(start.taxPercent ?? '18')),
      active: start.active ?? true,
      ...(start.vendorId ? { vendorId: start.vendorId } : {}),
    });
    setCharges((start.charges ?? []).map((charge) => ({ ...charge, amount: String(Number(charge.amount)) })));
    void fetchVendors({ selectable: true, pageSize: 100 })
      .then((result) => setVendors(result.vendors))
      .catch(() => undefined);
  }, [start, form]);

  const save = () => {
    void form.validateFields().then(async (values) => {
      const problem = chargeProblem(charges);
      if (problem) {
        void message.warning(problem);
        return;
      }
      setBusy(true);
      try {
        const list = await savePoTemplate(start?.id ?? null, {
          name: values.name.trim(),
          description: values.description?.trim() || null,
          vendorId: values.vendorId ?? null,
          deliveryLocation: values.deliveryLocation?.trim() || null,
          deliveryDays: values.deliveryDays ? Number(values.deliveryDays) : null,
          paymentTerms: values.paymentTerms?.trim() || null,
          otherTerms: values.otherTerms?.trim() || null,
          taxPercent: values.taxPercent,
          charges: cleanCharges(charges),
          active: values.active,
        });
        void message.success(`Template "${values.name.trim()}" saved.`);
        onSaved(list);
        onClose();
      } catch (reason) {
        void message.error(readApiError(reason, 'Unable to save the template.'));
      } finally {
        setBusy(false);
      }
    });
  };

  return (
    <Modal open={start !== null} title={start?.id ? 'Edit template' : 'New template'} okText="Save template" confirmLoading={busy} width={720} forceRender onCancel={onClose} onOk={save}>
      <Form form={form} layout="vertical" requiredMark="optional">
        <div className="grid gap-x-3 md:grid-cols-2">
          <Form.Item name="name" label="Name" rules={[{ required: true, min: 2, message: 'Give the template a name.' }]}>
            <Input maxLength={100} placeholder="Ceiling material, rate contract" />
          </Form.Item>
          <Form.Item name="description" label="When to use it">
            <Input maxLength={300} />
          </Form.Item>
          <Form.Item name="vendorId" label="Vendor">
            <Select allowClear showSearch optionFilterProp="label" placeholder="Any vendor" options={vendors.map((vendor) => ({ value: vendor.id, label: `${vendor.code} · ${vendor.tradeName ?? vendor.legalName}` }))} />
          </Form.Item>
          <Form.Item name="paymentTerms" label="Payment terms">
            <Input maxLength={1000} placeholder="30 days from invoice" />
          </Form.Item>
          <Form.Item name="deliveryLocation" label="Deliver to">
            <Input maxLength={300} />
          </Form.Item>
          <div className="grid grid-cols-2 gap-x-3">
            <Form.Item name="deliveryDays" label="Deliver in" rules={[{ pattern: /^\d{1,3}$/, message: 'Enter whole days.' }]}>
              <Input inputMode="numeric" suffix="days" />
            </Form.Item>
            <Form.Item name="taxPercent" label="GST %" required rules={[{ validator: (_rule, value: string) => (isPercent(value ?? '') ? Promise.resolve() : Promise.reject(new Error('Enter 0 to 100.'))) }]}>
              <Input inputMode="decimal" />
            </Form.Item>
          </div>
        </div>
        <Form.Item name="otherTerms" label="Terms and conditions">
          <Input.TextArea rows={4} maxLength={5000} placeholder="Warranty, unloading, test certificates…" />
        </Form.Item>
        <Form.Item label="Transport and other charges">
          <ChargesEditor value={charges} onChange={setCharges} />
        </Form.Item>
        <Form.Item name="active" valuePropName="checked" className="!mb-0">
          <Checkbox>Offer this template on new purchase orders</Checkbox>
        </Form.Item>
      </Form>
    </Modal>
  );
}
