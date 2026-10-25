import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { TeacherProfilePage } from './TeacherProfilePage';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { Role } from '@xconnect/contracts';

const mockTeacherProfile = {
  id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
  name: 'Dr. Anshika Agarwal',
  email: 'anshika.aa@college.edu',
  shortCode: 'AA',
  employeeId: 'EMP-1029',
  phone: '+91 9876543210',
  departmentId: 'dept-1',
  department: {
    id: 'dept-1',
    code: 'CSE',
    name: 'Computer Science & Engineering',
  },
  status: 'ACTIVE',
  provisioningStatus: 'COMPLETED',
  createdAt: '2025-01-15T00:00:00.000Z',
  updatedAt: '2026-10-24T00:00:00.000Z',
};

function renderTeacherProfile() {
  const store = configureStore({
    reducer: {
      [apiSlice.reducerPath]: apiSlice.reducer,
      auth: authReducer,
    },
    middleware: (gdm) => gdm().concat(apiSlice.middleware) as any,
    preloadedState: {
      auth: {
        status: 'authenticated' as const,
        accessToken: 'mock.token',
        accessExpiresAt: new Date(Date.now() + 900000).toISOString(),
        user: {
          userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          role: Role.TEACHER,
          mustResetPassword: false,
        },
      },
    },
  });

  store.dispatch(apiSlice.util.resetApiState());

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/teacher/profile']}>
        <Routes>
          <Route path="/teacher/profile" element={<TeacherProfilePage />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('TeacherProfilePage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : (input as Request).url;

      if (url.includes('/teacher/profile')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockTeacherProfile), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }

      if (url.includes('/teacher/lectures/today')) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }

      if (url.includes('/teacher/lectures')) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }

      return Promise.resolve(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });
  });

  it('renders faculty profile information with name, code, department and email', async () => {
    renderTeacherProfile();

    await waitFor(() => {
      expect(screen.getByText('Faculty Profile')).toBeInTheDocument();
      expect(screen.getAllByText('Dr. Anshika Agarwal').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('AA').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Computer Science & Engineering/).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('anshika.aa@college.edu')).toBeInTheDocument();
      expect(screen.getByText('EMP-1029')).toBeInTheDocument();
      expect(screen.getByText('Active Faculty')).toBeInTheDocument();
    });
  });
});
