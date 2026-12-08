import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { StudentAttendancePage } from './StudentAttendancePage';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import {
  Role,
  AttendanceRecordStatus,
  type StudentAttendanceSummaryResponse,
  type StudentAttendanceCalendarResponse,
  type StudentAttendanceListResponse,
} from '@xconnect/contracts';

const mockAttendanceSummary: StudentAttendanceSummaryResponse = {
  studentId: 'student-123',
  overallPercentage: 68,
  belowMinimum: true,
  minimumRequired: 75,
  subjects: [
    {
      subjectCode: 'CS101',
      subjectName: 'Introduction to Computer Science',
      present: 12,
      absent: 6,
      exempt: 1,
      leave: 1,
      totalCounted: 18,
      percentage: 66.7,
      belowMinimum: true,
    },
    {
      subjectCode: 'CS102',
      subjectName: 'Discrete Mathematics',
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

const today = new Date();
const currentMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
const sampleDate = `${currentMonth}-15`;

const mockCalendarData: StudentAttendanceCalendarResponse = {
  month: currentMonth,
  days: [
    {
      date: sampleDate,
      lectures: [
        {
          lectureId: 'lec-1',
          periodNumber: 1,
          subjectCode: 'CS101',
          subjectName: 'Introduction to Computer Science',
          status: AttendanceRecordStatus.PRESENT,
        },
        {
          lectureId: 'lec-2',
          periodNumber: 2,
          subjectCode: 'CS102',
          subjectName: 'Discrete Mathematics',
          status: AttendanceRecordStatus.ABSENT,
        },
      ],
    },
  ],
};

const mockRecordsData: StudentAttendanceListResponse = {
  total: 2,
  page: 1,
  pageSize: 20,
  items: [
    {
      lectureId: 'lec-1',
      date: sampleDate,
      periodNumber: 1,
      subjectCode: 'CS101',
      subjectName: 'Introduction to Computer Science',
      teacherName: 'Dr. Grace Hopper',
      status: AttendanceRecordStatus.PRESENT,
    },
    {
      lectureId: 'lec-2',
      date: sampleDate,
      periodNumber: 2,
      subjectCode: 'CS102',
      subjectName: 'Discrete Mathematics',
      teacherName: 'Prof. Donald Knuth',
      status: AttendanceRecordStatus.ABSENT,
    },
  ],
};

function renderStudentAttendancePage() {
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
          userId: 'student-123',
          role: Role.STUDENT,
          mustResetPassword: false,
        },
      },
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/student/attendance']}>
        <Routes>
          <Route path="/student/attendance" element={<StudentAttendancePage />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('StudentAttendancePage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : (input as Request).url;

      if (url.includes('/me/attendance/summary')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockAttendanceSummary), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }

      if (url.includes('/me/attendance/calendar')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockCalendarData), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }

      if (url.includes('/me/attendance/records')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockRecordsData), {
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

  it('renders overall percentage and policy minimum warning when below threshold', async () => {
    renderStudentAttendancePage();

    expect(screen.getByText('Attendance Tracker')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getAllByText('68%').length).toBeGreaterThan(0);
      expect(screen.getByText('Attendance Shortage Warning')).toBeInTheDocument();
      expect(
        screen.getByText(/BELOW POLICY MINIMUM \(75%\)/i),
      ).toBeInTheDocument();
    });

    // Check subjects
    expect(screen.getAllByText('CS101').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Introduction to Computer Science').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Discrete Mathematics').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Shortage').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Satisfied').length).toBeGreaterThan(0);
  });

  it('renders filters for semester and date range', async () => {
    const user = userEvent.setup();
    renderStudentAttendancePage();

    await waitFor(() => {
      expect(screen.getByLabelText(/semester/i)).toBeInTheDocument();
    });

    const semInput = screen.getByLabelText(/semester/i);
    await user.type(semInput, 'Sem 2');
    expect(semInput).toHaveValue('Sem 2');

    const fromDateInput = screen.getByLabelText(/from date/i);
    expect(fromDateInput).toBeInTheDocument();

    const last30DaysBtn = screen.getByRole('button', { name: /last 30 days/i });
    await user.click(last30DaysBtn);
    expect(fromDateInput).not.toHaveValue('');
  });

  it('renders month calendar view with color plus text status indicators', async () => {
    const user = userEvent.setup();
    renderStudentAttendancePage();

    const calendarTabBtn = screen.getByRole('button', { name: /calendar/i });
    await user.click(calendarTabBtn);

    await waitFor(() => {
      expect(screen.getByText('Present: 1')).toBeInTheDocument();
      expect(screen.getByText('Absent: 1')).toBeInTheDocument();
    });

    // Clicking day cell shows lecture breakdown
    const dayCellText = screen.getByText('Present: 1');
    await user.click(dayCellText);

    await waitFor(() => {
      expect(screen.getByText(/Lectures on/i)).toBeInTheDocument();
      expect(screen.getByText('Period 1')).toBeInTheDocument();
      expect(screen.getByText('Period 2')).toBeInTheDocument();
    });
  });

  it('renders records list view with date, period, subject, and teacher name', async () => {
    const user = userEvent.setup();
    renderStudentAttendancePage();

    const historyTabBtn = screen.getByRole('button', { name: /history/i });
    await user.click(historyTabBtn);

    await waitFor(() => {
      expect(screen.getByText(/Faculty: Dr. Grace Hopper/i)).toBeInTheDocument();
      expect(screen.getByText(/Faculty: Prof. Donald Knuth/i)).toBeInTheDocument();
      expect(screen.getByText('Period 1')).toBeInTheDocument();
      expect(screen.getByText('Period 2')).toBeInTheDocument();
    });
  });
});
