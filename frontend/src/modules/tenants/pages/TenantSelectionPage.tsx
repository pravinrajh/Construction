import { LogoutOutlined, PlusOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Input } from 'antd';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandMark';
import { AuthField, AuthHeading } from '@/modules/auth/components/AuthField';
import { applySession, logoutThunk } from '@/modules/auth/redux/session';
import { createCompanySchema, type CreateCompanyValues } from '@/modules/auth/schemas/auth';
import { readApiError } from '@/modules/auth/services/auth-api';
import { TenantSelector } from '@/modules/tenants/components/TenantSelector';
import { createCompany, switchCompany } from '@/modules/tenants/services/tenant-api';
import { useAppDispatch, useAppSelector } from '@/app/store/hooks';

const FIELDS: { name: keyof CreateCompanyValues; label: string; wide?: boolean }[] = [
  { name: 'name', label: 'Company name', wide: true },
  { name: 'email', label: 'Company email' },
  { name: 'phone', label: 'Phone' },
  { name: 'line1', label: 'Address', wide: true },
  { name: 'city', label: 'City' },
  { name: 'country', label: 'Country' },
  { name: 'registrationNumber', label: 'Registration number', wide: true },
];

export function TenantSelectionPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const companies = useAppSelector((state) => state.tenant.companies);
  const activeTenant = useAppSelector((state) => state.tenant.activeTenant);
  const [pendingTenantId, setPendingTenantId] = useState<string | null>(null);
  const user = useAppSelector((state) => state.auth.user);
  const [adding, setAdding] = useState(false);
  const showForm = adding || companies.length === 0;
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { control, handleSubmit } = useForm<CreateCompanyValues>({
    resolver: zodResolver(createCompanySchema),
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      line1: '',
      city: '',
      country: 'India',
      registrationNumber: '',
    },
  });

  async function onSelect(tenantId: string) {
    setPendingTenantId(tenantId);
    setError(null);
    try {
      const session = await switchCompany(tenantId);
      applySession(dispatch, session);
      navigate('/');
    } catch (caught) {
      setError(readApiError(caught, 'You cannot open that company.'));
    } finally {
      setPendingTenantId(null);
    }
  }

  async function onCreate(values: CreateCompanyValues) {
    setCreating(true);
    setError(null);
    try {
      const session = await createCompany({
        name: values.name,
        email: values.email,
        phone: values.phone,
        address: { line1: values.line1, city: values.city, country: values.country },
        registrationNumber: values.registrationNumber,
      });
      applySession(dispatch, session);
      navigate('/');
    } catch (caught) {
      setError(readApiError(caught, 'Unable to register the company.'));
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="company-page">
      <header className="company-top">
        <BrandLogo name="MIPL" />
        <Button
          icon={<LogoutOutlined />}
          onClick={() => {
            void dispatch(logoutThunk()).then(() => {
              navigate('/login');
            });
          }}
        >
          Sign out
        </Button>
      </header>
      <main className="company-body">
        <AuthHeading title={user ? `Hello, ${user.firstName}` : 'Choose a company'}>
          {companies.length > 0 ? 'Choose the company you want to work in.' : 'You are not in a company yet. Register yours to start.'}
        </AuthHeading>
        {user?.platformRole === 'SUPER_ADMIN' ? (
          <p className="company-admin">
            <SafetyCertificateOutlined /> Signed in as super admin
          </p>
        ) : null}
        {error ? <Alert className="!mb-4" type="error" showIcon title={error} /> : null}
        {companies.length > 0 ? (
          <TenantSelector
            companies={companies}
            activeTenantId={activeTenant?.id ?? null}
            pendingTenantId={pendingTenantId}
            onSelect={(tenantId) => {
              void onSelect(tenantId);
            }}
          />
        ) : null}
        {showForm ? (
          <section className="company-new">
            <h2>Register a company</h2>
            <form
              className="grid gap-4 sm:grid-cols-2"
              noValidate
              onSubmit={(event) => {
                void handleSubmit(onCreate)(event);
              }}
            >
              {FIELDS.map(({ name, label, wide }) => (
                <div key={name} className={wide ? 'sm:col-span-2' : ''}>
                  <Controller
                    name={name}
                    control={control}
                    render={({ field, fieldState }) => (
                      <AuthField id={`company-${name}`} label={label} error={fieldState.error?.message}>
                        <Input {...field} id={`company-${name}`} size="large" status={fieldState.error ? 'error' : ''} />
                      </AuthField>
                    )}
                  />
                </div>
              ))}
              <div className="flex flex-wrap gap-3 sm:col-span-2">
                <Button type="primary" size="large" htmlType="submit" loading={creating}>
                  Register company
                </Button>
                {companies.length > 0 ? (
                  <Button
                    size="large"
                    onClick={() => {
                      setAdding(false);
                    }}
                  >
                    Cancel
                  </Button>
                ) : null}
              </div>
            </form>
          </section>
        ) : (
          <Button
            className="company-add"
            type="dashed"
            size="large"
            block
            icon={<PlusOutlined />}
            onClick={() => {
              setAdding(true);
            }}
          >
            Register a new company
          </Button>
        )}
      </main>
    </div>
  );
}
