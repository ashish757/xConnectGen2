import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { StudentProfilePage } from './StudentProfilePage';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { Role } from '@xconnect/contracts';

const mockStudentProfile = {
  id: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
  admissionNumber: '22BCS101',
  name: 'Alex Johnson',
  phone: '9876543210',
  collegeEmail: 'alex@college.edu',
  batchId: 'batch-1',
  batch: {
    id: 'batch-1',
    code: 'CSE-2026',
    year: 2026,
  },
  subGroup: 'G1',
  status: 'ACTIVE',
  provisioningStatus: 'PROVISIONED',
  createdAt: '2025-01-15T00:00:00.000Z',
  updatedAt: '2026-10-24T00:00:00.000Z',
};

const mockAttendanceSummary = {
  studentId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
  overallPercentage: 88,
  belowMinimum: false,
  minimumRequired: 75,
  subjects: [
    {
      subjectCode: 'CS301',
      subjectName: 'Operating Systems',
      present: 18,
      absent: 2,
      exempt: 0,
      leave: 0,
      totalCounted: 20,
      percentage: 90,
      belowMinimum: false,
    },
  ],
};

function renderStudentProfile() {
  const store = configureStore({
    reducer: {
      [apiSlice.reducerPath]: apiSlice.reducer,
      auth: authReducer,
    },
    middleware: (gdm) => gdm().concat(apiSlice.middleware) as any,
    preloadedState: {
      auth: {
        status: 'authenticated' as const,
        accessToken: 'mock.student.token',
        accessExpiresAt: new Date(Date.now() + 900000).toISOString(),
        user: {
          userId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
          role: Role.STUDENT,
          mustResetPassword: false,
        },
      },
    },
  });

  store.dispatch(apiSlice.util.resetApiState());

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/student/profile']}>
        <Routes>
          <Route path="/student/profile" element={<StudentProfilePage />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('StudentProfilePage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/student/profile')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockStudentProfile), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/me/attendance/summary')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockAttendanceSummary), {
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

  it('renders student profile hero, credentials and academic info', async () => {
    renderStudentProfile();

    expect(screen.getAllByText('Student Profile').length).toBeGreaterThan(0);

    await waitFor(() => {
      expect(screen.getAllByText('Alex Johnson').length).toBeGreaterThan(0);
      expect(screen.getAllByText('22BCS101').length).toBeGreaterThan(0);
      expect(screen.getAllByText(/CSE-2026/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/alex@college.edu/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/88%/i).length).toBeGreaterThan(0);
    });
  });
});
