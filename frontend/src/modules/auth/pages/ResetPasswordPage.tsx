import { ArrowLeftOutlined, LockOutlined } from '@ant-design/icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Input } from 'antd';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import { AuthField, AuthHeading } from '@/modules/auth/components/AuthField';
import { resetPasswordSchema, type ResetPasswordValues } from '@/modules/auth/schemas/auth';
import { readApiError, resetPassword } from '@/modules/auth/services/auth-api';

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { control, handleSubmit } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '' },
  });

  async function onSubmit(values: ResetPasswordValues) {
    setSubmitting(true);
    setError(null);
    try {
      setMessage(await resetPassword(token, values.password));
    } catch (caught) {
      setError(readApiError(caught, 'Unable to reset the password.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <AuthHeading title="Choose a new password">You will use it the next time you sign in.</AuthHeading>
      {token.length === 0 ? <Alert className="mb-4" type="warning" showIcon title="This reset link is incomplete. Open the full link again, or ask for a new one." /> : null}
      <form
        className="auth-form"
        noValidate
        onSubmit={(event) => {
          void handleSubmit(onSubmit)(event);
        }}
      >
        <Controller
          name="password"
          control={control}
          render={({ field, fieldState }) => (
            <AuthField id="reset-password" label="New password" error={fieldState.error?.message} hint="At least 8 characters, with a letter and a number.">
              <Input.Password
                {...field}
                id="reset-password"
                autoComplete="new-password"
                prefix={<LockOutlined />}
                size="large"
                status={fieldState.error ? 'error' : ''}
              />
            </AuthField>
          )}
        />
        {message ? <Alert type="success" showIcon title={message} /> : null}
        {error ? <Alert type="error" showIcon title={error} /> : null}
        <Button className="auth-submit" type="primary" htmlType="submit" size="large" block loading={submitting} disabled={token.length === 0}>
          Update password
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
