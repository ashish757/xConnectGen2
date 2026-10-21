import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { TeacherReportsPage } from './TeacherReportsPage';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { Role } from '@xconnect/contracts';

const mockLecturesReport = {
  total: 1,
  page: 1,
  pageSize: 50,
  items: [
    {
      lectureId: 'lec-1',
      lectureDate: '2026-10-22',
      periodNumber: 1,
      batchId: 'batch-1',
      batchCode: 'CS-2024-A',
      subGroupKey: 'G1',
      subjectCode: 'CS301',
      subjectName: 'Operating Systems',
      teacherId: 'teacher-1',
      teacherName: 'Prof. Davis',
      totalStudents: 30,
      present: 27,
      absent: 2,
      exempt: 0,
      leave: 1,
      percentage: 90,
    },
  ],
};

const mockShortageReport = {
  total: 1,
  page: 1,
  pageSize: 50,
  minimumPercentage: 75,
  items: [
    {
      studentId: 'st-1',
      admissionNumber: 'ADM-101',
      studentName: 'Daniel Vance',
      batchId: 'batch-1',
      batchCode: 'CS-2024-A',
      subjectCode: 'CS301',
      subjectName: 'Operating Systems',
      teacherId: 'teacher-1',
      teacherName: 'Prof. Davis',
      present: 5,
      absent: 5,
      exempt: 0,
      leave: 0,
      totalCounted: 10,
      percentage: 50,
      belowMinimum: true,
    },
  ],
};

function renderTeacherReports(initialState?: any) {
  const store = configureStore({
    reducer: {
      [apiSlice.reducerPath]: apiSlice.reducer,
      auth: authReducer,
    },
    middleware: (gdm) => gdm().concat(apiSlice.middleware),
    preloadedState: {
      auth: {
        status: 'authenticated',
        accessToken: 'mock.token',
        accessExpiresAt: new Date(Date.now() + 900000).toISOString(),
        user: {
          userId: 'teacher-1',
          role: Role.TEACHER,
          mustResetPassword: false,
        },
        ...initialState,
      },
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/teacher/reports']}>
        <Routes>
          <Route path="/teacher/reports" element={<TeacherReportsPage />} />
          <Route path="/teacher" element={<div>Teacher Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('TeacherReportsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/teacher/reports/lectures')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockLecturesReport), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/teacher/reports/shortage')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockShortageReport), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/catalog/batches')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [
                {
                  id: 'batch-1',
                  code: 'CS-2024-A',
                  year: 2024,
                  batchGroup: 'A',
                  department: { code: 'CSE', name: 'Computer Science' },
                },
              ],
            }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ total: 0, items: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });
  });

  it('renders report tabs and Per-Lecture records', async () => {
    renderTeacherReports();

    expect(screen.getByText(/faculty attendance reports/i)).toBeInTheDocument();
    expect(screen.getByText(/per-lecture summaries/i)).toBeInTheDocument();
    expect(screen.getByText(/attendance shortage/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Operating Systems')).toBeInTheDocument();
      expect(screen.getByText('CS301')).toBeInTheDocument();
      expect(screen.getByText('90%')).toBeInTheDocument();
    });
  });

  it('switches to Attendance Shortage tab and displays deficit cases', async () => {
    const user = userEvent.setup();
    renderTeacherReports();

    const shortageTab = screen.getByRole('button', { name: /attendance shortage/i });
    await user.click(shortageTab);

    await waitFor(() => {
      expect(screen.getByText('Daniel Vance')).toBeInTheDocument();
      expect(screen.getByText('ADM-101')).toBeInTheDocument();
      expect(screen.getByText('50%')).toBeInTheDocument();
      expect(screen.getByText(/< 75% mandatory/i)).toBeInTheDocument();
    });
  });
});
