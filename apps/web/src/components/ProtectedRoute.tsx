import * as React from 'react';
import { Navigate, useLocation, Outlet } from 'react-router-dom';
import { useSelector } from 'react-redux';
import type { RootState } from '../store/store';
import { Role } from '@xconnect/contracts';

interface ProtectedRouteProps {
  allowedRoles?: Role[];
  children?: React.ReactNode;
}

export function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
  const { status, user } = useSelector((state: RootState) => state.auth);
  const location = useLocation();

  if (status === 'unknown') {
    return (
      <div
        className="flex min-h-screen items-center justify-center bg-background p-4"
        role="status"
        aria-live="polite"
      >
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span className="text-sm font-medium">Checking session...</span>
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (user?.mustResetPassword) {
    if (location.pathname !== '/change-password') {
      return <Navigate to="/change-password" replace />;
    }
    return children ? <>{children}</> : <Outlet />;
  }

  if (allowedRoles && allowedRoles.length > 0 && user?.role) {
    if (!allowedRoles.includes(user.role)) {
      const ownDashboard = user.role === Role.STUDENT ? '/student' : '/teacher';
      return <Navigate to={ownDashboard} replace />;
    }
  }

  return children ? <>{children}</> : <Outlet />;
}

export function PublicAuthRoute({ children }: { children?: React.ReactNode }) {
  const { status, user } = useSelector((state: RootState) => state.auth);

  if (status === 'unknown') {
    return (
      <div
        className="flex min-h-screen items-center justify-center bg-background p-4"
        role="status"
        aria-live="polite"
      >
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span className="text-sm font-medium">Checking session...</span>
        </div>
      </div>
    );
  }

  if (status === 'authenticated' && user) {
    if (user.mustResetPassword) {
      return <Navigate to="/change-password" replace />;
    }
    const dashboard = user.role === Role.STUDENT ? '/student' : '/teacher';
    return <Navigate to={dashboard} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}
