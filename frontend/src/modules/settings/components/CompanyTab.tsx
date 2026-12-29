import { IMPLEMENTED_PERMISSIONS, type Address } from '@sipl/shared';
import { Alert, Button, Form, Input, message } from 'antd';
import { useState } from 'react';
import { useAppDispatch, useAppSelector } from '@/app/store/hooks';
import { readApiError } from '@/modules/auth/services/auth-api';
import { usePermission } from '@/modules/leads/access';
import { saveCompany } from '@/modules/settings/services/settings-api';
import { tenantsLoaded } from '@/modules/tenants/redux/tenantSlice';

type Values = { name: string; email?: string; phone?: string; registrationNumber?: string } & { [Key in keyof Address]?: string };

export function CompanyTab() {
  const dispatch = useAppDispatch();
  const { activeTenant: tenant, companies } = useAppSelector((state) => state.tenant);
  const canEdit = usePermission(IMPLEMENTED_PERMISSIONS.companyUpdate);
  const [form] = Form.useForm<Values>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!tenant) return null;
  const { address } = tenant;
  const save = async (values: Values) => {
    setBusy(true);
    setError(null);
    const text = (value?: string) => value?.trim() ?? '';
    try {
      const updated = await saveCompany(tenant.id, {
        name: text(values.name),
        ...(text(values.email) ? { email: text(values.email) } : {}),
        ...(text(values.phone) ? { phone: text(values.phone) } : {}),
        ...(text(values.registrationNumber) ? { registrationNumber: text(values.registrationNumber) } : {}),
        address: {
          line1: text(values.line1), line2: text(values.line2), city: text(values.city), state: text(values.state), postalCode: text(values.postalCode), country: text(values.country),
        },
      });
      dispatch(tenantsLoaded({ activeTenant: updated, companies: companies.map((company) => (company.tenantId === updated.id ? { ...company, name: updated.name } : company)) }));
      void message.success('Company details saved.');
    } catch (reason) {
      setError(readApiError(reason, 'Unable to save the company details.'));
    } finally {
      setBusy(false);
    }
  };
  // These can be changed but, once set, not cleared.
  const keep = (value: string | null, label: string) => (value ? [{ required: true, whitespace: true, message: `${label} cannot be empty.` }] : []);
  return (
    <Form<Values>
      form={form}
      layout="vertical"
      disabled={!canEdit || busy}
      className="max-w-3xl"
      onFinish={(values) => void save(values)}
      initialValues={{
        name: tenant.name, email: tenant.email ?? '', phone: tenant.phone ?? '', registrationNumber: tenant.registrationNumber ?? '',
        line1: address.line1 ?? '', line2: address.line2 ?? '', city: address.city ?? '', state: address.state ?? '', postalCode: address.postalCode ?? '', country: address.country ?? '',
      }}
    >
      {!canEdit ? <Alert className="mb-4" type="info" showIcon title="View only. Your role cannot change company details." /> : null}
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Form.Item name="name" label="Company name" rules={[{ required: true, min: 2, message: 'Enter the company name.' }]}>
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item name="registrationNumber" label="Registration / GST number" rules={keep(tenant.registrationNumber, 'Registration number')}>
          <Input maxLength={100} />
        </Form.Item>
        <Form.Item name="email" label="Email" rules={[...keep(tenant.email, 'Email'), { type: 'email', message: 'Enter a valid email.' }]}>
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item name="phone" label="Phone" rules={[...keep(tenant.phone, 'Phone'), { min: 5, message: 'Enter at least 5 characters.' }]}>
          <Input maxLength={30} />
        </Form.Item>
        <Form.Item name="line1" label="Address line 1"><Input maxLength={200} /></Form.Item>
        <Form.Item name="line2" label="Address line 2"><Input maxLength={200} /></Form.Item>
        <Form.Item name="city" label="City"><Input maxLength={100} /></Form.Item>
        <Form.Item name="state" label="State"><Input maxLength={100} /></Form.Item>
        <Form.Item name="postalCode" label="PIN code"><Input maxLength={20} /></Form.Item>
        <Form.Item name="country" label="Country"><Input maxLength={100} /></Form.Item>
      </div>
      <p className="mb-4 text-sm text-slate-500">Company code: {tenant.code}</p>
      {error ? <Alert className="mb-4" type="error" showIcon title={error} /> : null}
      {canEdit ? (
        <Button type="primary" htmlType="submit" loading={busy}>
          Save company
        </Button>
      ) : null}
    </Form>
  );
}
