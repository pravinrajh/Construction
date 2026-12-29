import type { MaterialCategory, VendorInput, VendorView } from '@sipl/shared';
import { Alert, Form, Input, InputNumber, Modal, Select, message } from 'antd';
import { useEffect, useState } from 'react';
import { readApiError } from '@/modules/auth/services/auth-api';
import { useMasterAccess } from '@/modules/leads/access';
import { createVendor, fetchCategories, updateVendor } from '@/modules/materials/services/master-api';

type Values = Partial<Record<keyof VendorInput, unknown>> & { legalName: string; categoryIds?: string[]; creditDays?: number | null };

const clean = (value: unknown) => (typeof value === 'string' && value.trim().length > 0 ? value.trim() : null);
const upper = (value: unknown) => clean(value)?.toUpperCase() ?? null;

export function VendorFormModal({
  open,
  vendor,
  onClose,
  onSaved,
}: {
  open: boolean;
  vendor?: VendorView | undefined;
  onClose: () => void;
  onSaved: (vendorId: string, note?: string) => void;
}) {
  const access = useMasterAccess();
  const [form] = Form.useForm<Values>();
  const [categories, setCategories] = useState<MaterialCategory[]>([]);
  const [saving, setSaving] = useState(false);
  const sensitiveWarning = vendor?.status === 'APPROVED';

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    void fetchCategories()
      .then(setCategories)
      .catch(() => undefined);
    if (vendor) {
      form.setFieldsValue({
        legalName: vendor.legalName,
        tradeName: vendor.tradeName ?? undefined,
        gstin: vendor.gstin ?? undefined,
        pan: vendor.pan ?? undefined,
        contactPerson: vendor.contactPerson ?? undefined,
        email: vendor.email ?? undefined,
        phone: vendor.phone ?? undefined,
        addressLine1: vendor.addressLine1 ?? undefined,
        addressLine2: vendor.addressLine2 ?? undefined,
        city: vendor.city ?? undefined,
        state: vendor.state ?? undefined,
        postalCode: vendor.postalCode ?? undefined,
        paymentTerms: vendor.paymentTerms ?? undefined,
        creditDays: vendor.creditDays,
        categoryIds: vendor.categories.map((item) => item.id),
        ...(access.vendorsBank
          ? {
              bankName: vendor.bank.bankName ?? undefined,
              bankAccountName: vendor.bank.accountName ?? undefined,
              bankAccountNumber: vendor.bank.accountNumber ?? undefined,
              bankIfsc: vendor.bank.ifsc ?? undefined,
            }
          : {}),
      });
    }
  }, [open, vendor, form, access.vendorsBank]);

  return (
    <Modal
      open={open}
      width={820}
      title={vendor ? `Edit ${vendor.code}` : 'New vendor'}
      okText={vendor ? 'Save changes' : 'Create vendor'}
      confirmLoading={saving}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          setSaving(true);
          const input: VendorInput = {
            legalName: values.legalName.trim(),
            tradeName: clean(values.tradeName),
            gstin: upper(values.gstin),
            pan: upper(values.pan),
            contactPerson: clean(values.contactPerson),
            email: clean(values.email),
            phone: clean(values.phone),
            addressLine1: clean(values.addressLine1),
            addressLine2: clean(values.addressLine2),
            city: clean(values.city),
            state: clean(values.state),
            postalCode: clean(values.postalCode),
            paymentTerms: clean(values.paymentTerms),
            creditDays: values.creditDays ?? null,
            categoryIds: values.categoryIds ?? [],
            bankName: access.vendorsBank ? clean(values.bankName) : null,
            bankAccountName: access.vendorsBank ? clean(values.bankAccountName) : null,
            bankAccountNumber: access.vendorsBank ? clean(values.bankAccountNumber) : null,
            bankIfsc: access.vendorsBank ? upper(values.bankIfsc) : null,
          };
          try {
            if (vendor) {
              const result = await updateVendor(vendor.id, input);
              onSaved(vendor.id, result.reapprovalRequired ? 'Tax or bank details changed — the vendor is back in approval.' : undefined);
            } else {
              const result = await createVendor(input);
              const note =
                result.panWarnings.length > 0
                  ? `Same PAN as ${result.panWarnings.map((item) => `${item.code} ${item.legalName}`).join(', ')} — check this is a separate branch.`
                  : undefined;
              onSaved(result.vendor.id, note);
            }
          } catch (reason) {
            void message.error(readApiError(reason, 'Unable to save the vendor.'));
          } finally {
            setSaving(false);
          }
        });
      }}
    >
      {sensitiveWarning ? (
        <Alert className="mb-4" type="info" showIcon title="Changing GSTIN, PAN or bank details sends this vendor back for approval." />
      ) : null}
      <Form form={form} layout="vertical" requiredMark="optional">
        <section className="form-section">
          <h3>Company and tax</h3>
          <div className="grid gap-x-3 md:grid-cols-2">
            <Form.Item name="legalName" label="Legal name" rules={[{ required: true, min: 2 }]}>
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item name="tradeName" label="Trade name">
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item
              name="gstin"
              label="GSTIN"
              normalize={(value: string) => value?.toUpperCase()}
              rules={[{ pattern: /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i, message: 'Enter a valid 15-character GSTIN.' }]}
            >
              <Input maxLength={15} />
            </Form.Item>
            <Form.Item
              name="pan"
              label="PAN"
              normalize={(value: string) => value?.toUpperCase()}
              rules={[{ pattern: /^[A-Z]{5}\d{4}[A-Z]$/i, message: 'Enter a valid 10-character PAN.' }]}
            >
              <Input maxLength={10} />
            </Form.Item>
          </div>
          <Form.Item name="categoryIds" label="Supplies (material categories)">
            <Select mode="multiple" optionFilterProp="label" options={categories.map((item) => ({ value: item.id, label: item.name }))} />
          </Form.Item>
        </section>
        <section className="form-section">
          <h3>Contact and address</h3>
          <div className="grid gap-x-3 md:grid-cols-3">
            <Form.Item name="contactPerson" label="Contact person">
              <Input maxLength={150} />
            </Form.Item>
            <Form.Item name="phone" label="Phone">
              <Input maxLength={30} />
            </Form.Item>
            <Form.Item name="email" label="Email" rules={[{ type: 'email', message: 'Enter a valid email.' }]}>
              <Input maxLength={255} />
            </Form.Item>
          </div>
          <div className="grid gap-x-3 md:grid-cols-2">
            <Form.Item name="addressLine1" label="Address line 1">
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item name="addressLine2" label="Address line 2">
              <Input maxLength={200} />
            </Form.Item>
          </div>
          <div className="grid gap-x-3 md:grid-cols-3">
            <Form.Item name="city" label="City">
              <Input maxLength={100} />
            </Form.Item>
            <Form.Item name="state" label="State">
              <Input maxLength={100} />
            </Form.Item>
            <Form.Item name="postalCode" label="PIN code" rules={[{ pattern: /^\d{6}$/, message: '6 digits.' }]}>
              <Input maxLength={6} inputMode="numeric" />
            </Form.Item>
          </div>
        </section>
        <section className="form-section">
          <h3>Payment terms</h3>
          <div className="grid gap-x-3 md:grid-cols-[1fr_160px]">
            <Form.Item name="paymentTerms" label="Terms">
              <Input maxLength={1000} placeholder="e.g. 30 days from invoice, 10% advance" />
            </Form.Item>
            <Form.Item name="creditDays" label="Credit days">
              <InputNumber min={0} max={365} className="w-full" />
            </Form.Item>
          </div>
        </section>
        {access.vendorsBank ? (
          <section className="form-section">
            <h3>Bank account</h3>
            <div className="grid gap-x-3 md:grid-cols-2">
              <Form.Item name="bankName" label="Bank">
                <Input maxLength={150} />
              </Form.Item>
              <Form.Item name="bankAccountName" label="Account name">
                <Input maxLength={200} />
              </Form.Item>
              <Form.Item name="bankAccountNumber" label="Account number" rules={[{ pattern: /^\d{6,20}$/, message: 'Digits only.' }]}>
                <Input maxLength={20} inputMode="numeric" />
              </Form.Item>
              <Form.Item
                name="bankIfsc"
                label="IFSC"
                normalize={(value: string) => value?.toUpperCase()}
                rules={[{ pattern: /^[A-Z]{4}0[A-Z0-9]{6}$/i, message: 'Enter a valid 11-character IFSC.' }]}
              >
                <Input maxLength={11} />
              </Form.Item>
            </div>
          </section>
        ) : (
          <p className="text-sm text-slate-500">Bank details are restricted. Ask someone with bank access to enter them.</p>
        )}
      </Form>
    </Modal>
  );
}
