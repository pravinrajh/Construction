import { LockOutlined, MailOutlined } from '@ant-design/icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Input } from 'antd';
import { useState, type KeyboardEvent } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { AuthField } from '@/modules/auth/components/AuthField';
import { loginSchema, type LoginValues } from '@/modules/auth/schemas/auth';

type LoginFormProps = {
  submitting: boolean;
  error: string | null;
  onSubmit: (values: LoginValues) => Promise<void> | void;
};

export function LoginForm({ submitting, error, onSubmit }: LoginFormProps) {
  const [capsLock, setCapsLock] = useState(false);
  const { control, handleSubmit } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  function readCapsLock(event: KeyboardEvent<HTMLInputElement>) {
    setCapsLock(event.getModifierState('CapsLock'));
  }

  return (
    <form
      className="auth-form"
      noValidate
      onSubmit={(event) => {
        void handleSubmit(onSubmit)(event);
      }}
    >
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <Controller
        name="email"
        control={control}
        render={({ field, fieldState }) => (
          <AuthField id="login-email" label="Email" error={fieldState.error?.message}>
            <Input
              {...field}
              id="login-email"
              type="email"
              autoFocus
              autoComplete="email"
              placeholder="name@company.com"
              prefix={<MailOutlined />}
              size="large"
              status={fieldState.error ? 'error' : ''}
            />
          </AuthField>
        )}
      />
      <Controller
        name="password"
        control={control}
        render={({ field, fieldState }) => (
          <AuthField
            id="login-password"
            label="Password"
            error={fieldState.error?.message}
            hint={capsLock ? <span className="auth-caps">Caps Lock is on</span> : null}
          >
            <Input.Password
              {...field}
              id="login-password"
              autoComplete="current-password"
              placeholder="Enter your password"
              prefix={<LockOutlined />}
              size="large"
              status={fieldState.error ? 'error' : ''}
              onKeyDown={readCapsLock}
              onKeyUp={readCapsLock}
              onBlur={() => {
                setCapsLock(false);
                field.onBlur();
              }}
            />
          </AuthField>
        )}
      />
      <Link className="auth-forgot" to="/forgot-password">
        Forgot password?
      </Link>
      <Button className="auth-submit" type="primary" htmlType="submit" size="large" block loading={submitting}>
        {submitting ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}
