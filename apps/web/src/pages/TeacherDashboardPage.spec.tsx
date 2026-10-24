import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { TeacherDashboardPage } from './TeacherDashboardPage';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { Role, AttendanceState, SlotKind, LectureStatus } from '@xconnect/contracts';

const mockTodayLectures = [
  {
    id: 'lec-1',
    batchId: 'batch-1',
    batchCode: 'CS-2024-A',
    batchGroup: 'A',
    subGroupKey: 'G1',
    subGroup: 'A1',
    lectureDate: '2026-10-24',
    periodNumber: 1,
    durationPeriods: 1,
    startsAt: new Date(Date.now() - 1000 * 60 * 60).toISOString(),
    endsAt: new Date(Date.now() - 1000 * 60 * 10).toISOString(),
    subjectId: 'sub-1',
    subjectCode: 'CS301',
    subjectName: 'Operating Systems',
    teacherId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    teacherName: 'Dr. Anshika Agarwal',
    room: '204',
    roomLabel: 'Lab 2',
    kind: SlotKind.LECTURE,
    status: LectureStatus.SCHEDULED,
    attendanceState: AttendanceState.UNMARKED,
  },
  {
    id: 'lec-2',
    batchId: 'batch-1',
    batchCode: 'CS-2024-A',
    batchGroup: 'A',
    subGroupKey: 'G1',
    subGroup: 'A1',
    lectureDate: '2026-10-24',
    periodNumber: 3,
    durationPeriods: 1,
    startsAt: new Date(Date.now() + 1000 * 60 * 60).toISOString(),
    endsAt: new Date(Date.now() + 1000 * 60 * 110).toISOString(),
    subjectId: 'sub-2',
    subjectCode: 'CS302',
    subjectName: 'Database Systems',
    teacherId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    teacherName: 'Dr. Anshika Agarwal',
    room: '301',
    roomLabel: 'Room 301',
    kind: SlotKind.LECTURE,
    status: LectureStatus.SCHEDULED,
    attendanceState: AttendanceState.UNMARKED,
  },
];

const mockTeacherProfile = {
  id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
  name: 'Dr. Anshika Agarwal',
  email: 'anshika.aa@college.edu',
  shortCode: 'AA',
  employeeId: 'EMP-001',
  department: {
    id: 'dept-1',
    code: 'CSE',
    name: 'Computer Science & Engineering',
  },
  status: 'ACTIVE',
};

function renderTeacherDashboard(initialState?: any) {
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
          userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          role: Role.TEACHER,
          mustResetPassword: false,
        },
        ...initialState,
      },
    },
  });

  store.dispatch(apiSlice.util.resetApiState());

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/teacher']}>
        <Routes>
          <Route path="/teacher" element={<TeacherDashboardPage />} />
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('TeacherDashboardPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/teacher/lectures/today')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockTodayLectures), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/teacher/lectures/pending')) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/teacher/profile')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockTeacherProfile), {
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

  it('renders persistent navbar with xConnect, Faculty Portal badge, teacher name, and no subtitle', async () => {
    renderTeacherDashboard();

    expect(screen.getByText('xConnect')).toBeInTheDocument();
    expect(screen.getByText('Faculty Portal')).toBeInTheDocument();
    // Subtitle must NOT be present
    expect(
      screen.queryByText(/Faculty Academic & Evaluation Hub/i),
    ).not.toBeInTheDocument();

    // Navigation links (desktop and mobile both present)
    expect(screen.getAllByRole('link', { name: /dashboard/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /quizzes/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /reports/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /timetable/i }).length).toBeGreaterThan(0);

    // Teacher's name in navbar
    await waitFor(() => {
      expect(screen.getByText('Dr. Anshika Agarwal')).toBeInTheDocument();
    });
  });

  it('renders current class hero, next period status, and period overview', async () => {
    renderTeacherDashboard();

    expect(screen.getByText(/Current Class Status/i)).toBeInTheDocument();
    expect(screen.getByText(/Next Period Status/i)).toBeInTheDocument();
    expect(screen.getByText(/Today's Periods Overview/i)).toBeInTheDocument();

    await waitFor(() => {
      // Operating Systems lecture is listed in timeline and today's classes
      expect(screen.getAllByText('CS301').length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Operating Systems/i).length).toBeGreaterThan(0);
      // Database Systems lecture is listed
      expect(screen.getAllByText('CS302').length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Database Systems/i).length).toBeGreaterThan(0);
    });

    // Quizzes section should NOT be present on the dashboard
    expect(screen.queryByText(/Quiz Authoring & Sessions/i)).not.toBeInTheDocument();
  });
});
