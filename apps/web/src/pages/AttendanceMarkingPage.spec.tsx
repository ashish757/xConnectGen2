import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { AttendanceMarkingPage } from './AttendanceMarkingPage';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import {
  Role,
  AttendanceState,
  SlotKind,
  LectureStatus,
  BatchGroup,
} from '@xconnect/contracts';

const mockRosterResponse = {
  lecture: {
    id: 'lec-101',
    batchId: 'batch-1',
    batchCode: 'CS-2024-A',
    subGroupKey: 'G1',
    subGroup: null,
    lectureDate: '2026-10-22',
    periodNumber: 1,
    durationPeriods: 1,
    startsAt: '2026-10-22T09:00:00Z',
    endsAt: '2026-10-22T09:50:00Z',
    subjectId: 'sub-1',
    subjectCode: 'CS301',
    subjectName: 'Operating Systems',
    teacherId: 'teacher-1',
    teacherName: 'Prof. Davis',
    room: 'Lab 3B',
    kind: SlotKind.LAB,
    status: LectureStatus.SCHEDULED,
    attendanceState: AttendanceState.UNMARKED,
    batchGroup: BatchGroup.GROUP_1,
  },
  roster: [
    {
      id: 'student-1',
      name: 'Alice Smith',
      admissionNumber: 'ADM-001',
      subGroup: null,
      status: undefined,
    },
    {
      id: 'student-2',
      name: 'Bob Jones',
      admissionNumber: 'ADM-002',
      subGroup: null,
      status: undefined,
    },
    {
      id: 'student-3',
      name: 'Charlie Brown',
      admissionNumber: 'ADM-003',
      subGroup: null,
      status: undefined,
    },
  ],
  session: null,
};

function renderAttendanceMarking(lectureId = 'lec-101', initialState?: any) {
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
      <MemoryRouter initialEntries={[`/teacher/attendance/${lectureId}`]}>
        <Routes>
          <Route path="/teacher/attendance/:lectureId" element={<AttendanceMarkingPage />} />
          <Route path="/teacher" element={<div>Teacher Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('AttendanceMarkingPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/teacher/lectures/lec-101/roster')) {
        return Promise.resolve(
          new Response(JSON.stringify(mockRosterResponse), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/teacher/attendance/lec-101')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: 'session-101',
              lectureId: 'lec-101',
              version: 1,
              status: 'MARKED',
            }),
            {
              status: 201,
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
  });

  it('renders lecture details and student roster', async () => {
    renderAttendanceMarking();

    await waitFor(() => {
      expect(screen.getByText('Operating Systems')).toBeInTheDocument();
      expect(screen.getByText('CS301')).toBeInTheDocument();
      expect(screen.getByText('Alice Smith')).toBeInTheDocument();
      expect(screen.getByText('Bob Jones')).toBeInTheDocument();
      expect(screen.getByText('Charlie Brown')).toBeInTheDocument();
    });

    expect(screen.getByText('ADM-001')).toBeInTheDocument();
    expect(screen.getByText('ADM-002')).toBeInTheDocument();
    expect(screen.getByText('ADM-003')).toBeInTheDocument();
  });

  it('supports "Mark All Present" bulk action and updates counters', async () => {
    const user = userEvent.setup();
    renderAttendanceMarking();

    await waitFor(() => {
      expect(screen.getByText('Alice Smith')).toBeInTheDocument();
    });

    // Check initially all 3 are unmarked
    expect(screen.getByText('Unmarked')).toBeInTheDocument();

    // Click "Mark All Present"
    const markAllPresentBtn = screen.getByRole('button', { name: /mark all present/i });
    await user.click(markAllPresentBtn);

    // All should be marked Present (100% Present)
    await waitFor(() => {
      expect(screen.getByText(/100%/i)).toBeInTheDocument();
    });
  });

  it('marks a student via segmented buttons', async () => {
    const user = userEvent.setup();
    renderAttendanceMarking();

    await waitFor(() => {
      expect(screen.getByText('Alice Smith')).toBeInTheDocument();
    });

    // Click 'A' (Absent) for Alice Smith
    const absentBtns = screen.getAllByTitle(/absent/i);
    await user.click(absentBtns[0]);

    // Counters should reflect absent section
    await waitFor(() => {
      expect(screen.getByText('Absent')).toBeInTheDocument();
    });
  });

  it('completes marking and submits attendance session', async () => {
    const user = userEvent.setup();
    renderAttendanceMarking();

    await waitFor(() => {
      expect(screen.getByText('Alice Smith')).toBeInTheDocument();
    });

    // Mark all present
    const markAllPresentBtn = screen.getByRole('button', { name: /mark all present/i });
    await user.click(markAllPresentBtn);

    // Click Save Attendance
    const saveBtn = screen.getByRole('button', { name: /save attendance/i });
    await user.click(saveBtn);

    // Confirmation modal should appear
    await waitFor(() => {
      expect(screen.getByText(/confirm attendance submission/i)).toBeInTheDocument();
    });

    // Confirm save in modal
    const confirmBtn = screen.getByRole('button', { name: /confirm & submit/i });
    await user.click(confirmBtn);

    // Should display success message
    await waitFor(() => {
      expect(screen.getByText(/attendance marked and recorded successfully/i)).toBeInTheDocument();
    });
  });
});
