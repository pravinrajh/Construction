import { LockOutlined, MailOutlined, UserOutlined } from '@ant-design/icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Input } from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { AuthField } from '@/modules/auth/components/AuthField';
import { registerSchema, type RegisterValues } from '@/modules/auth/schemas/auth';

type RegisterFormProps = {
  submitting: boolean;
  error: string | null;
  onSubmit: (values: RegisterValues) => Promise<void> | void;
};

export function RegisterForm({ submitting, error, onSubmit }: RegisterFormProps) {
  const { control, handleSubmit } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { firstName: '', lastName: '', email: '', password: '' },
  });

  return (
    <form
      className="auth-form"
      noValidate
      onSubmit={(event) => {
        void handleSubmit(onSubmit)(event);
      }}
    >
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          name="firstName"
          control={control}
          render={({ field, fieldState }) => (
            <AuthField id="register-first" label="First name" error={fieldState.error?.message}>
              <Input {...field} id="register-first" autoFocus autoComplete="given-name" prefix={<UserOutlined />} size="large" status={fieldState.error ? 'error' : ''} />
            </AuthField>
          )}
        />
        <Controller
          name="lastName"
          control={control}
          render={({ field, fieldState }) => (
            <AuthField id="register-last" label="Last name" error={fieldState.error?.message}>
              <Input {...field} id="register-last" autoComplete="family-name" size="large" status={fieldState.error ? 'error' : ''} />
            </AuthField>
          )}
        />
      </div>
      <Controller
        name="email"
        control={control}
        render={({ field, fieldState }) => (
          <AuthField id="register-email" label="Work email" error={fieldState.error?.message}>
            <Input {...field} id="register-email" type="email" autoComplete="email" placeholder="name@company.com" prefix={<MailOutlined />} size="large" status={fieldState.error ? 'error' : ''} />
          </AuthField>
        )}
      />
      <Controller
        name="password"
        control={control}
        render={({ field, fieldState }) => (
          <AuthField id="register-password" label="Password" error={fieldState.error?.message} hint="At least 8 characters, with a letter and a number.">
            <Input.Password {...field} id="register-password" autoComplete="new-password" prefix={<LockOutlined />} size="large" status={fieldState.error ? 'error' : ''} />
          </AuthField>
        )}
      />
      <Button className="auth-submit" type="primary" htmlType="submit" size="large" block loading={submitting}>
        Create account
      </Button>
    </form>
  );
}
