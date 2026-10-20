import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from './store/hooks';
import { setCustomNavigate } from './api/navigationHelper';
import { performTokenRefresh } from './api/sessionManager';
import { setUnauthenticated } from './store/authSlice';
import { AdminLayout } from './components/layout/AdminLayout';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { DepartmentsPage } from './pages/DepartmentsPage';
import { ClustersPage } from './pages/ClustersPage';
import { BatchesPage } from './pages/BatchesPage';
import { TeachersPage } from './pages/TeachersPage';
import { StudentsPage } from './pages/StudentsPage';
import { ImportWizardPage } from './pages/ImportWizardPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { AdminQuizzesPage } from './pages/AdminQuizzesPage';
import { Loader2 } from 'lucide-react';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const status = useAppSelector((state) => state.auth.status);

  if (status === 'unknown') {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
          <p className="text-xs font-medium text-slate-400">Verifying administrator session...</p>
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

export const App: React.FC = () => {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  useEffect(() => {
    setCustomNavigate(navigate);
    return () => setCustomNavigate(null);
  }, [navigate]);

  useEffect(() => {
    // Attempt proactive token refresh on initial load
    performTokenRefresh(dispatch)
      .then((res) => {
        if (!res) {
          dispatch(setUnauthenticated());
        }
      })
      .catch(() => {
        dispatch(setUnauthenticated());
      });
  }, [dispatch]);

  const authStatus = useAppSelector((state) => state.auth.status);

  return (
    <Routes>
      <Route
        path="/login"
        element={
          authStatus === 'authenticated' ? <Navigate to="/" replace /> : <AdminLoginPage />
        }
      />

      <Route
        element={
          <ProtectedRoute>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<AdminDashboardPage />} />
        <Route path="/departments" element={<DepartmentsPage />} />
        <Route path="/clusters" element={<ClustersPage />} />
        <Route path="/batches" element={<BatchesPage />} />
        <Route path="/teachers" element={<TeachersPage />} />
        <Route path="/students" element={<StudentsPage />} />
        <Route path="/imports" element={<ImportWizardPage />} />
        <Route path="/quizzes" element={<AdminQuizzesPage />} />
        <Route path="/audit" element={<AuditLogsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default App;
