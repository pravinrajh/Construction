import { ArrowLeftOutlined, MailOutlined } from '@ant-design/icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Input } from 'antd';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { AuthField, AuthHeading } from '@/modules/auth/components/AuthField';
import { forgotPasswordSchema, type ForgotPasswordValues } from '@/modules/auth/schemas/auth';
import { forgotPassword, readApiError } from '@/modules/auth/services/auth-api';

export function ForgotPasswordPage() {
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { control, handleSubmit } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  async function onSubmit(values: ForgotPasswordValues) {
    setSubmitting(true);
    setError(null);
    try {
      setMessage(await forgotPassword(values.email));
    } catch (caught) {
      setError(readApiError(caught, 'Unable to start password reset.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <AuthHeading title="Forgot your password?">Enter your work email to ask for a reset link.</AuthHeading>
      <form
        className="auth-form"
        noValidate
        onSubmit={(event) => {
          void handleSubmit(onSubmit)(event);
        }}
      >
        <Controller
          name="email"
          control={control}
          render={({ field, fieldState }) => (
            <AuthField id="forgot-email" label="Email" error={fieldState.error?.message}>
              <Input
                {...field}
                id="forgot-email"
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
        {message ? <Alert type="success" showIcon title={message} /> : null}
        {error ? <Alert type="error" showIcon title={error} /> : null}
        <Button className="auth-submit" type="primary" htmlType="submit" size="large" block loading={submitting}>
          Send reset link
        </Button>
      </form>
      <p className="auth-foot">
        <Link to="/login">
          <ArrowLeftOutlined /> Back to sign in
        </Link>
      </p>
    </div>
  );
}
