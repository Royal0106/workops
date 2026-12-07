import { Result, Spin } from 'antd';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import type { UserRole } from '../api/types';
import { useAuth } from './AuthContext';

/** Route guard for the UI. (Real enforcement happens in the API; this only shapes navigation.) */
export function RequireAuth({ roles }: { roles?: UserRole[] }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Spin fullscreen tip="Loading…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) {
    return <Result status="403" title="Not allowed" subTitle="Your role cannot access this page." />;
  }
  return <Outlet />;
}
