import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { StudentTimetablePage } from './StudentTimetablePage';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import {
  Role,
  LectureStatus,
  SlotKind,
  SubGroup,
  AttendanceRecordStatus,
  type StudentTimetableWeekResponse,
} from '@xconnect/contracts';

// Mock week data with normal lecture, lab, and cancelled lecture with holiday reason
const mockTimetableData: StudentTimetableWeekResponse = {
  weekStart: '2026-10-19',
  lectures: [
    {
      lectureId: 'lec-101',
      date: '2026-10-19', // Monday
      periodNumber: 1,
      startsAt: '2026-10-19T09:00:00.000Z',
      endsAt: '2026-10-19T10:00:00.000Z',
      subjectCode: 'CS101',
      subjectName: 'Operating Systems',
      teacherName: 'Dr. Alan Turing',
      kind: SlotKind.LECTURE,
      subGroup: null,
      status: LectureStatus.SCHEDULED,
      attendanceStatus: AttendanceRecordStatus.PRESENT,
    },
    {
      lectureId: 'lec-102',
      date: '2026-10-19', // Monday
      periodNumber: 2,
      startsAt: '2026-10-19T10:15:00.000Z',
      endsAt: '2026-10-19T12:15:00.000Z',
      subjectCode: 'CS102L',
      subjectName: 'OS Kernel Laboratory',
      teacherName: 'Dr. Dennis Ritchie',
      kind: SlotKind.LAB,
      subGroup: SubGroup.G1,
      status: LectureStatus.SCHEDULED,
      attendanceStatus: null,
    },
    {
      lectureId: 'lec-103',
      date: '2026-10-20', // Tuesday
      periodNumber: 3,
      startsAt: '2026-10-20T11:00:00.000Z',
      endsAt: '2026-10-20T12:00:00.000Z',
      subjectCode: 'CS103',
      subjectName: 'Computer Networks',
      teacherName: 'Dr. Claude Shannon',
      kind: SlotKind.LECTURE,
      subGroup: null,
      status: LectureStatus.CANCELLED,
      cancelReason: 'National Holiday: Diwali Observance',
      attendanceStatus: null,
    },
  ],
};

function renderStudentTimetablePage() {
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
      <MemoryRouter initialEntries={['/student/timetable']}>
        <Routes>
          <Route path="/student/timetable" element={<StudentTimetablePage />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('StudentTimetablePage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-19T10:00:00.000Z'));
    vi.restoreAllMocks();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : (input as Request).url;

      if (url.includes('/me/timetable')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockTimetableData), {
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

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders timetable schedule with teacher names, time ranges, and slot kinds', async () => {
    const user = userEvent.setup();
    renderStudentTimetablePage();

    expect(screen.getByText('Weekly Class Schedule')).toBeInTheDocument();

    // Toggle view all days
    const viewAllBtn = await screen.findByText('View all days');
    await user.click(viewAllBtn);

    await waitFor(() => {
      expect(screen.getByText('Operating Systems')).toBeInTheDocument();
      expect(screen.getByText('OS Kernel Laboratory')).toBeInTheDocument();
      // Verifies teacher names are displayed per user requirement
      expect(screen.getByText(/Dr. Alan Turing/i)).toBeInTheDocument();
      expect(screen.getByText(/Dr. Dennis Ritchie/i)).toBeInTheDocument();
    });

    // Check Slot Kind badge
    expect(screen.getByText(/LAB \(G1\)/i)).toBeInTheDocument();
    // Check marked attendance
    expect(screen.getByText('Marked Present')).toBeInTheDocument();
  });

  it('displays cancelled lecture with cancellation and holiday reason', async () => {
    const user = userEvent.setup();
    renderStudentTimetablePage();

    const viewAllBtn = await screen.findByText('View all days');
    await user.click(viewAllBtn);

    await waitFor(() => {
      expect(screen.getByText('Computer Networks')).toBeInTheDocument();
      expect(screen.getByText('Cancelled')).toBeInTheDocument();
      expect(
        screen.getByText(/National Holiday: Diwali Observance/i),
      ).toBeInTheDocument();
    });
  });

  it('supports narrow screen day selection jumping', async () => {
    const user = userEvent.setup();
    renderStudentTimetablePage();

    await waitFor(() => {
      expect(screen.getByText('Select Day')).toBeInTheDocument();
    });

    // Click Tuesday button in the day selector
    const tueBtn = screen.getByRole('button', { name: /Tue/i });
    await user.click(tueBtn);

    await waitFor(() => {
      expect(screen.getByText('Tuesday')).toBeInTheDocument();
      expect(screen.getByText('Computer Networks')).toBeInTheDocument();
    });
  });
});
