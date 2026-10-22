import { createBrowserRouter, Navigate } from 'react-router-dom';
import { App } from './App';
import { HealthPage } from './pages/HealthPage';
import { LoginPage } from './pages/LoginPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { StudentDashboardPage } from './pages/StudentDashboardPage';
import { StudentAttendancePage } from './pages/StudentAttendancePage';
import { StudentTimetablePage } from './pages/StudentTimetablePage';
import { TeacherDashboardPage } from './pages/TeacherDashboardPage';
import { AttendanceMarkingPage } from './pages/AttendanceMarkingPage';
import { TeacherReportsPage } from './pages/TeacherReportsPage';
import { TeacherTimetablePage } from './pages/TeacherTimetablePage';
import { RootRedirect } from './pages/RootRedirect';
import { ProtectedRoute, PublicAuthRoute } from './components/ProtectedRoute';
import { Role } from '@xconnect/contracts';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      {
        index: true,
        element: <RootRedirect />,
      },
      {
        path: 'login',
        element: (
          <PublicAuthRoute>
            <LoginPage />
          </PublicAuthRoute>
        ),
      },
      {
        path: 'forgot-password',
        element: (
          <PublicAuthRoute>
            <ForgotPasswordPage />
          </PublicAuthRoute>
        ),
      },
      {
        path: 'reset-password',
        element: (
          <PublicAuthRoute>
            <ResetPasswordPage />
          </PublicAuthRoute>
        ),
      },
      {
        path: 'change-password',
        element: (
          <ProtectedRoute>
            <ChangePasswordPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'student',
        element: (
          <ProtectedRoute allowedRoles={[Role.STUDENT]}>
            <StudentDashboardPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'student/attendance',
        element: (
          <ProtectedRoute allowedRoles={[Role.STUDENT]}>
            <StudentAttendancePage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'student/timetable',
        element: (
          <ProtectedRoute allowedRoles={[Role.STUDENT]}>
            <StudentTimetablePage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'teacher',
        element: (
          <ProtectedRoute allowedRoles={[Role.TEACHER]}>
            <TeacherDashboardPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'teacher/attendance/:lectureId',
        element: (
          <ProtectedRoute allowedRoles={[Role.TEACHER]}>
            <AttendanceMarkingPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'teacher/reports',
        element: (
          <ProtectedRoute allowedRoles={[Role.TEACHER]}>
            <TeacherReportsPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'teacher/timetable',
        element: (
          <ProtectedRoute allowedRoles={[Role.TEACHER]}>
            <TeacherTimetablePage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'status',
        element: <HealthPage />,
      },
      {
        path: '*',
        element: <Navigate to="/" replace />,
      },
    ],
  },
]);
