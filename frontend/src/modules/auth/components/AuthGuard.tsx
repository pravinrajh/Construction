import { Spin } from 'antd';
import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { restoreSessionThunk } from '@/modules/auth/redux/session';
import { useAppDispatch, useAppSelector } from '@/app/store/hooks';

export function AuthGuard() {
  const dispatch = useAppDispatch();
  const location = useLocation();
  const status = useAppSelector((state) => state.auth.status);

  useEffect(() => {
    if (status === 'unknown') {
      void dispatch(restoreSessionThunk());
    }
  }, [dispatch, status]);

  if (status === 'unknown') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spin size="large" />
      </div>
    );
  }

  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
