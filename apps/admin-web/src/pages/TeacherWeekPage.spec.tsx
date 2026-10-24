import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TeacherWeekPage } from './TeacherWeekPage';
import * as apiSlice from '../api/apiSlice';

vi.mock('../api/apiSlice', () => ({
  useGetTeacherOptionsQuery: vi.fn(),
  useGetLecturesQuery: vi.fn(),
  useOverrideChangeTeacherMutation: vi.fn(() => [vi.fn(), { isLoading: false }]),
  useOverrideChangeSubjectMutation: vi.fn(() => [vi.fn(), { isLoading: false }]),
  useOverrideSwapLecturesMutation: vi.fn(() => [vi.fn(), { isLoading: false }]),
  useOverrideMoveLectureMutation: vi.fn(() => [vi.fn(), { isLoading: false }]),
  useOverrideCancelLectureMutation: vi.fn(() => [vi.fn(), { isLoading: false }]),
  useOverrideAddExtraLectureMutation: vi.fn(() => [vi.fn(), { isLoading: false }]),
  useOverrideRevertDayMutation: vi.fn(() => [vi.fn(), { isLoading: false }]),
  useGetSubjectsQuery: vi.fn(() => ({ data: { items: [] } })),
}));

describe('TeacherWeekPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders prompt when no teacher is selected initially', () => {
    vi.mocked(apiSlice.useGetTeacherOptionsQuery).mockReturnValue({
      data: [
        {
          id: 'teacher-1',
          name: 'Dr. Jane Smith',
          department: { id: 'd-1', code: 'CSE' },
          status: 'ACTIVE',
        },
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as any);

    vi.mocked(apiSlice.useGetLecturesQuery).mockReturnValue({
      data: undefined,
      isLoading: false,
      refetch: vi.fn(),
    } as any);

    render(
      <MemoryRouter>
        <TeacherWeekPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Teacher Weekly View')).toBeInTheDocument();
    expect(
      screen.getByText(/Please select a faculty member above to view their weekly schedule/i),
    ).toBeInTheDocument();
  });

  it('renders No lectures this week when teacher is chosen with empty lectures', () => {
    vi.mocked(apiSlice.useGetTeacherOptionsQuery).mockReturnValue({
      data: [
        {
          id: 'teacher-1',
          name: 'Dr. Jane Smith',
          department: { id: 'd-1', code: 'CSE' },
          status: 'ACTIVE',
        },
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as any);

    vi.mocked(apiSlice.useGetLecturesQuery).mockReturnValue({
      data: { items: [], total: 0 },
      isLoading: false,
      refetch: vi.fn(),
    } as any);

    render(
      <MemoryRouter>
        <TeacherWeekPage />
      </MemoryRouter>,
    );

    // Open TeacherSelect and select Dr. Jane Smith
    const selectTrigger = screen.getByRole('button', { name: /Search & select faculty member/i });
    fireEvent.click(selectTrigger);

    const option = screen.getByRole('option', { name: /Dr. Jane Smith/i });
    fireEvent.click(option);

    expect(screen.getByText('No lectures this week')).toBeInTheDocument();
    expect(
      screen.getByText(/has no scheduled lectures between/i),
    ).toBeInTheDocument();
  });

  it('renders lecture grid when teacher is chosen with scheduled lectures', () => {
    const now = new Date();
    const day = now.getDay();
    const diff = now.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(now.getFullYear(), now.getMonth(), diff);
    const y = monday.getFullYear();
    const m = String(monday.getMonth() + 1).padStart(2, '0');
    const d = String(monday.getDate()).padStart(2, '0');
    const mondayStr = `${y}-${m}-${d}`;

    vi.mocked(apiSlice.useGetTeacherOptionsQuery).mockReturnValue({
      data: [
        {
          id: 'teacher-1',
          name: 'Dr. Jane Smith',
          department: { id: 'd-1', code: 'CSE' },
          status: 'ACTIVE',
        },
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as any);

    vi.mocked(apiSlice.useGetLecturesQuery).mockReturnValue({
      data: {
        items: [
          {
            id: 'lec-1',
            lectureDate: mondayStr,
            periodNumber: 1,
            subjectCode: 'CS101',
            subjectName: 'Computer Programming',
            batchCode: 'CSE11',
            room: 'Lab 2',
            status: 'SCHEDULED',
          },
        ],
        total: 1,
      },
      isLoading: false,
      refetch: vi.fn(),
    } as any);

    render(
      <MemoryRouter>
        <TeacherWeekPage />
      </MemoryRouter>,
    );

    // Open TeacherSelect and select Dr. Jane Smith
    const selectTrigger = screen.getByRole('button', { name: /Search & select faculty member/i });
    fireEvent.click(selectTrigger);

    const option = screen.getByRole('option', { name: /Dr. Jane Smith/i });
    fireEvent.click(option);

    expect(screen.getByText('CS101')).toBeInTheDocument();
    expect(screen.getByText('CSE11')).toBeInTheDocument();
  });
});
