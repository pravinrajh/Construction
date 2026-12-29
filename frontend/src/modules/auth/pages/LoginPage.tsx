import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthHeading } from '@/modules/auth/components/AuthField';
import { LoginForm } from '@/modules/auth/components/LoginForm';
import { loginThunk } from '@/modules/auth/redux/session';
import type { LoginValues } from '@/modules/auth/schemas/auth';
import { useAppDispatch } from '@/app/store/hooks';

export function LoginPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(values: LoginValues) {
    setSubmitting(true);
    setError(null);
    try {
      const session = await dispatch(loginThunk(values)).unwrap();
      navigate(session.activeTenant ? '/' : '/tenants/select');
    } catch (caught) {
      setError(typeof caught === 'string' ? caught : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <AuthHeading title="Welcome back">Sign in with your work email to continue.</AuthHeading>
      <LoginForm submitting={submitting} error={error} onSubmit={onSubmit} />
      <p className="auth-foot">
        New here? <Link to="/register">Create an account</Link>
      </p>
    </div>
  );
}
