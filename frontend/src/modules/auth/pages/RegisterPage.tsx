import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthHeading } from '@/modules/auth/components/AuthField';
import { RegisterForm } from '@/modules/auth/components/RegisterForm';
import { registerThunk } from '@/modules/auth/redux/session';
import type { RegisterValues } from '@/modules/auth/schemas/auth';
import { useAppDispatch } from '@/app/store/hooks';

export function RegisterPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(values: RegisterValues) {
    setSubmitting(true);
    setError(null);
    try {
      await dispatch(registerThunk(values)).unwrap();
      navigate('/tenants/select');
    } catch (caught) {
      setError(typeof caught === 'string' ? caught : 'Unable to create the account.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <AuthHeading title="Create your account">Next, you can register a company or join one you were invited to.</AuthHeading>
      <RegisterForm submitting={submitting} error={error} onSubmit={onSubmit} />
      <p className="auth-foot">
        Already registered? <Link to="/login">Sign in</Link>
      </p>
    </div>
  );
}
