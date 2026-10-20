import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../store/authSlice';
import { ProtectedRoute, PublicAuthRoute } from './ProtectedRoute';
import { Role } from '@xconnect/contracts';

function renderWithAuth(
  initialEntries: string[],
  authState: {
    status: 'unknown' | 'authenticated' | 'unauthenticated';
    accessToken?: string | null;
    user?: any;
  },
) {
  const store = configureStore({
    reducer: {
      auth: authReducer,
    },
    preloadedState: {
      auth: {
        status: authState.status,
        accessToken: authState.accessToken || null,
        accessExpiresAt: null,
        user: authState.user || null,
      },
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={initialEntries}>
        <Routes>
          <Route
            path="/login"
            element={
              <PublicAuthRoute>
                <div>Login Screen</div>
              </PublicAuthRoute>
            }
          />
          <Route
            path="/change-password"
            element={
              <ProtectedRoute>
                <div>Change Password Screen</div>
              </ProtectedRoute>
            }
          />
          <Route
            path="/student"
            element={
              <ProtectedRoute allowedRoles={[Role.STUDENT]}>
                <div>Student Dashboard Content</div>
              </ProtectedRoute>
            }
          />
          <Route
            path="/teacher"
            element={
              <ProtectedRoute allowedRoles={[Role.TEACHER]}>
                <div>Teacher Dashboard Content</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('ProtectedRoute', () => {
  it('waits for unknown state and shows loading indicator without flashing login', () => {
    renderWithAuth(['/student'], { status: 'unknown' });

    expect(screen.getByText('Checking session...')).toBeInTheDocument();
    expect(screen.queryByText('Login Screen')).not.toBeInTheDocument();
    expect(screen.queryByText('Student Dashboard Content')).not.toBeInTheDocument();
  });

  it('redirects unauthenticated users to /login', () => {
    renderWithAuth(['/student'], { status: 'unauthenticated' });

    expect(screen.getByText('Login Screen')).toBeInTheDocument();
    expect(screen.queryByText('Student Dashboard Content')).not.toBeInTheDocument();
  });

  it('gates user to /change-password when mustResetPassword is true', () => {
    renderWithAuth(['/student'], {
      status: 'authenticated',
      user: { userId: 'u1', role: Role.STUDENT, mustResetPassword: true },
    });

    // Attempting /student redirects to /change-password
    expect(screen.getByText('Change Password Screen')).toBeInTheDocument();
    expect(screen.queryByText('Student Dashboard Content')).not.toBeInTheDocument();
  });

  it('allows access to /change-password when mustResetPassword is true', () => {
    renderWithAuth(['/change-password'], {
      status: 'authenticated',
      user: { userId: 'u1', role: Role.STUDENT, mustResetPassword: true },
    });

    expect(screen.getByText('Change Password Screen')).toBeInTheDocument();
  });

  it('enforces role: redirects teacher accessing /student to /teacher', () => {
    renderWithAuth(['/student'], {
      status: 'authenticated',
      user: { userId: 'u1', role: Role.TEACHER, mustResetPassword: false },
    });

    expect(screen.getByText('Teacher Dashboard Content')).toBeInTheDocument();
    expect(screen.queryByText('Student Dashboard Content')).not.toBeInTheDocument();
  });

  it('enforces role: redirects student accessing /teacher to /student', () => {
    renderWithAuth(['/teacher'], {
      status: 'authenticated',
      user: { userId: 'u1', role: Role.STUDENT, mustResetPassword: false },
    });

    expect(screen.getByText('Student Dashboard Content')).toBeInTheDocument();
    expect(screen.queryByText('Teacher Dashboard Content')).not.toBeInTheDocument();
  });

  it('allows student to access /student dashboard', () => {
    renderWithAuth(['/student'], {
      status: 'authenticated',
      user: { userId: 'u1', role: Role.STUDENT, mustResetPassword: false },
    });

    expect(screen.getByText('Student Dashboard Content')).toBeInTheDocument();
  });

  it('allows teacher to access /teacher dashboard', () => {
    renderWithAuth(['/teacher'], {
      status: 'authenticated',
      user: { userId: 'u1', role: Role.TEACHER, mustResetPassword: false },
    });

    expect(screen.getByText('Teacher Dashboard Content')).toBeInTheDocument();
  });
});
