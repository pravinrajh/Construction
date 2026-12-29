import { Alert, Button, Spin, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthHeading } from '@/modules/auth/components/AuthField';
import { restoreSessionThunk } from '@/modules/auth/redux/session';
import { readApiError } from '@/modules/auth/services/auth-api';
import { previewInvitation, respondToInvitation } from '@/modules/tenants/services/tenant-api';
import { useAppDispatch, useAppSelector } from '@/app/store/hooks';

type Preview = { companyName: string; email: string; roleCode: string; status: string };

export function InvitationPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const status = useAppSelector((state) => state.auth.status);
  const user = useAppSelector((state) => state.auth.user);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === 'unknown') {
      void dispatch(restoreSessionThunk());
    }
  }, [dispatch, status]);

  useEffect(() => {
    if (token.length === 0) {
      setLoading(false);
      setError('This invitation link is missing a token.');
      return;
    }
    let cancelled = false;
    void previewInvitation(token)
      .then((result) => {
        if (!cancelled) {
          setPreview(result);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(readApiError(caught, 'This invitation is no longer available.'));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function respond(decision: 'accept' | 'reject') {
    setActing(true);
    setError(null);
    try {
      await respondToInvitation(token, decision);
      setMessage(decision === 'accept' ? 'Invitation accepted. Choose the company to continue.' : 'Invitation declined.');
      if (decision === 'accept') {
        await dispatch(restoreSessionThunk());
        navigate('/tenants/select');
      }
    } catch (caught) {
      setError(readApiError(caught, 'Unable to update the invitation.'));
    } finally {
      setActing(false);
    }
  }

  return (
    <div>
      <AuthHeading title="Company invitation" />
      {loading || status === 'unknown' ? <Spin /> : null}
      {preview ? (
        <Typography.Paragraph>
          {preview.companyName} invited {preview.email} as {preview.roleCode}. Status: {preview.status}.
        </Typography.Paragraph>
      ) : null}
      {message ? <Alert className="mb-4" type="success" showIcon title={message} /> : null}
      {error ? <Alert className="mb-4" type="error" showIcon title={error} /> : null}
      {status === 'anonymous' ? (
        <Link to={`/login?next=/invitations?token=${encodeURIComponent(token)}`}>Sign in to respond</Link>
      ) : null}
      {status === 'authenticated' && preview?.status === 'PENDING' ? (
        <div className="flex gap-2">
          <Button
            type="primary"
            loading={acting}
            disabled={user?.email !== preview.email}
            onClick={() => {
              void respond('accept');
            }}
          >
            Accept
          </Button>
          <Button
            loading={acting}
            onClick={() => {
              void respond('reject');
            }}
          >
            Decline
          </Button>
        </div>
      ) : null}
      {status === 'authenticated' && user && preview && user.email !== preview.email ? (
        <Typography.Paragraph type="secondary">Sign in with {preview.email} to respond.</Typography.Paragraph>
      ) : null}
    </div>
  );
}
