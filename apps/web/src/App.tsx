import * as React from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { RootState, AppDispatch } from './store/store';
import { performTokenRefresh } from './api/sessionManager';
import { registerNavigator } from './api/navigationHelper';

export function App() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const location = useLocation();
  const status = useSelector((state: RootState) => state.auth.status);

  React.useEffect(() => {
    registerNavigator(navigate);
  }, [navigate]);

  React.useEffect(() => {
    if (status === 'unknown') {
      performTokenRefresh(dispatch);
    }
  }, [status, dispatch]);

  // Public health check route (/status) should never be blocked by auth loading
  const isPublicStatusRoute = location.pathname === '/status';

  if (status === 'unknown' && !isPublicStatusRoute) {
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

  return (
    <main className="min-h-screen bg-background text-foreground">
      <Outlet />
    </main>
  );
}
