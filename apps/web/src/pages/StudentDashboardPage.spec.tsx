import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { StudentDashboardPage } from './StudentDashboardPage';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { Role, SlotKind, LectureStatus } from '@xconnect/contracts';

function formatIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const todayDate = formatIsoDate(new Date());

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
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const mockTimetableData = {
  weekStart: todayDate,
  lectures: [
    {
      lectureId: 'lec-1',
      date: todayDate,
      periodNumber: 1,
      startsAt: new Date(Date.now() - 30 * 60000).toISOString(),
      endsAt: new Date(Date.now() + 30 * 60000).toISOString(),
      subjectCode: 'CS301',
      subjectName: 'Operating Systems',
      teacherName: 'Dr. Alan Turing',
      room: 'LH-101',
      roomLabel: 'Lecture Hall 101',
      kind: SlotKind.LECTURE,
      subGroup: null,
      status: LectureStatus.SCHEDULED,
      attendanceStatus: 'PRESENT',
    },
  ],
};

const mockAttendanceSummary = {
  studentId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
  overallPercentage: 85,
  belowMinimum: false,
  minimumRequired: 75,
  subjects: [
    {
      subjectCode: 'CS301',
      subjectName: 'Operating Systems',
      present: 17,
      absent: 3,
      exempt: 0,
      leave: 0,
      totalCounted: 20,
      percentage: 85,
      belowMinimum: false,
    },
    {
      subjectCode: 'CS302',
      subjectName: 'Computer Networks',
      present: 14,
      absent: 6,
      exempt: 0,
      leave: 0,
      totalCounted: 20,
      percentage: 70,
      belowMinimum: true,
    },
  ],
};

function renderStudentDashboard(initialState?: any) {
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
        ...initialState,
      },
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/student']}>
        <Routes>
          <Route path="/student" element={<StudentDashboardPage />} />
          <Route path="/student/quizzes" element={<div>Quizzes Page</div>} />
          <Route path="/student/timetable" element={<div>Timetable Page</div>} />
          <Route path="/student/attendance" element={<div>Attendance Page</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('StudentDashboardPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders student dashboard with today schedule and attendance percentage summary', async () => {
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
      if (url.includes('/me/timetable')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockTimetableData), {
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
      if (url.includes('/student/quizzes')) {
        // No urgent quiz within 30 mins
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: 'quiz-far',
                title: 'Later Tomorrow Quiz',
                batchCode: 'CS-2024-A',
                startsAt: new Date(Date.now() + 24 * 3600000).toISOString(),
                durationMinutes: 45,
                derivedState: 'SCHEDULED',
                attemptStatus: 'NOT_STARTED',
              },
            ]),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    renderStudentDashboard();

    // Verify navbar & dashboard header
    expect(screen.getByText(/Student Portal/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText(/Academic Dashboard/i).length).toBeGreaterThan(0);
    });

    // Verify NO quiz banner is shown when quiz is not within 30 mins
    expect(screen.queryByText(/QUIZ IS LIVE NOW/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/STARTS IN/i)).not.toBeInTheDocument();

    // Verify Today's Schedule section
    expect(screen.getByText(/Today's Class Schedule/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText(/Operating Systems/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/Dr. Alan Turing/i)).toBeInTheDocument();
    });

    // Verify Total Attendance section with percentages
    expect(screen.getByText(/TOTAL ATTENDANCE/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText('85%').length).toBeGreaterThan(0);
      expect(screen.getAllByText('70%').length).toBeGreaterThan(0);
    });
  });

  it('renders top urgent quiz banner when a quiz is live right now', async () => {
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
      if (url.includes('/me/timetable')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockTimetableData), {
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
      if (url.includes('/student/quizzes')) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: 'quiz-urgent-live',
                title: 'Data Structures Pop Quiz',
                subjectCode: 'CS201',
                subjectName: 'Data Structures',
                batchCode: 'CSE-2026',
                startsAt: new Date(Date.now() - 5 * 60000).toISOString(),
                durationMinutes: 30,
                derivedState: 'LIVE',
                attemptStatus: 'NOT_STARTED',
                questionCount: 10,
              },
            ]),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    renderStudentDashboard();

    await waitFor(() => {
      expect(screen.getByText(/QUIZ IS LIVE NOW/i)).toBeInTheDocument();
      expect(screen.getByText('Data Structures Pop Quiz')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /start live quiz now/i }),
      ).toBeInTheDocument();
    });
  });
});
