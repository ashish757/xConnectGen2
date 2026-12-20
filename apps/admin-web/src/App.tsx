import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from './store/hooks';
import { setCustomNavigate } from './api/navigationHelper';
import { performTokenRefresh } from './api/sessionManager';
import { setUnauthenticated } from './store/authSlice';
import { AdminLayout } from './components/layout/AdminLayout';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { DepartmentsPage } from './pages/DepartmentsPage';
import { BranchesPage } from './pages/BranchesPage';
import { ClustersPage } from './pages/ClustersPage';
import { BatchGroupsPage } from './pages/BatchGroupsPage';
import { BatchesPage } from './pages/BatchesPage';
import { BatchSectionsPage } from './pages/BatchSectionsPage';
import { TeachersPage } from './pages/TeachersPage';
import { StudentsPage } from './pages/StudentsPage';
import { ImportWizardPage } from './pages/ImportWizardPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { AdminQuizzesPage } from './pages/AdminQuizzesPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { SubjectsPage } from './pages/SubjectsPage';
import { TimetablesPage } from './pages/TimetablesPage';
import { TimetableEditorPage } from './pages/TimetableEditorPage';
import { DayOverviewPage } from './pages/DayOverviewPage';
import { TeacherWeekPage } from './pages/TeacherWeekPage';
import { CalendarPage } from './pages/CalendarPage';
import { TimetableImportWizardPage } from './pages/TimetableImportWizardPage';
import { LoadingState } from './components/common/LoadingState';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { Role } from '@xconnect/contracts';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const status = useAppSelector((state) => state.auth.status);
  const user = useAppSelector((state) => state.auth.user);
  const location = useLocation();

  if (status === 'unknown') {
    return <LoadingState message="Verifying administrator session..." />;
  }

  if (status === 'unauthenticated' || !user) {
    return <Navigate to="/login" replace />;
  }

  // Role Guard: Only SUPER_ADMIN accounts can access admin-web
  if (user.role !== Role.SUPER_ADMIN) {
    return <Navigate to="/login" replace />;
  }

  // Mandatory password reset guard
  if (user.mustResetPassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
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
    // Attempt proactive token refresh on initial load (silent refresh at startup)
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
    <ErrorBoundary>
      <Routes>
        <Route
          path="/login"
          element={
            authStatus === 'authenticated' ? <Navigate to="/" replace /> : <AdminLoginPage />
          }
        />

        <Route
          path="/change-password"
          element={
            authStatus === 'unauthenticated' ? (
              <Navigate to="/login" replace />
            ) : (
              <ChangePasswordPage />
            )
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
          <Route path="/branches" element={<BranchesPage />} />
          <Route path="/clusters" element={<ClustersPage />} />
          <Route path="/batch-groups" element={<BatchGroupsPage />} />
          <Route path="/batches" element={<BatchesPage />} />
          <Route path="/batches/:batchId/sections" element={<BatchSectionsPage />} />
          <Route path="/subjects" element={<SubjectsPage />} />
          <Route path="/group-subjects" element={<Navigate to="/batch-groups?tab=curriculum" replace />} />
          <Route path="/timetables" element={<TimetablesPage />} />
          <Route path="/timetables/:id/edit" element={<TimetableEditorPage />} />
          <Route path="/day-overview" element={<DayOverviewPage />} />
          <Route path="/teacher-week" element={<TeacherWeekPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/teachers" element={<TeachersPage />} />
          <Route path="/students" element={<StudentsPage />} />
          <Route path="/imports" element={<ImportWizardPage />} />
          <Route path="/timetable-imports" element={<TimetableImportWizardPage />} />
          <Route path="/quizzes" element={<AdminQuizzesPage />} />
          <Route path="/audit" element={<AuditLogsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ErrorBoundary>
  );
};

export default App;
