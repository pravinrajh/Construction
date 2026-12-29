import { Navigate, Outlet } from 'react-router-dom';
import { useAppSelector } from '@/app/store/hooks';

export function ProtectedRoute() {
  const activeTenant = useAppSelector((state) => state.tenant.activeTenant);

  if (!activeTenant) {
    return <Navigate to="/tenants/select" replace />;
  }

  return <Outlet />;
}
