import { useSelector } from 'react-redux';
import { Navigate } from 'react-router-dom';
import type { RootState } from '../store/store';
import { Role } from '@xconnect/contracts';

export function RootRedirect() {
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

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }

  if (user?.mustResetPassword) {
    return <Navigate to="/change-password" replace />;
  }

  if (user?.role === Role.STUDENT) {
    return <Navigate to="/student" replace />;
  }

  return <Navigate to="/teacher" replace />;
}
