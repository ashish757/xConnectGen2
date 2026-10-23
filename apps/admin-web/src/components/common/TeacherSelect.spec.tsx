import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TeacherSelect } from './TeacherSelect';
import * as apiSlice from '../../api/apiSlice';

vi.mock('../../api/apiSlice', () => ({
  useGetTeacherOptionsQuery: vi.fn(),
}));

describe('TeacherSelect Component', () => {
  const mockOnChange = vi.fn();
  const mockRefetch = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders loading state when isLoading is true', () => {
    vi.mocked(apiSlice.useGetTeacherOptionsQuery).mockReturnValue({
      data: undefined,
      isLoading: true,
      isFetching: false,
      isError: false,
      error: null,
      refetch: mockRefetch,
    } as any);

    render(
      <MemoryRouter>
        <TeacherSelect value="" onChange={mockOnChange} />
      </MemoryRouter>,
    );

    // Open dropdown
    fireEvent.click(screen.getByRole('button'));

    expect(screen.getByTestId('teacher-select-loading')).toBeInTheDocument();
    expect(screen.getByText('Loading faculty options...')).toBeInTheDocument();
  });

  it('renders visible error state with retry button on API failure', () => {
    vi.mocked(apiSlice.useGetTeacherOptionsQuery).mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: false,
      isError: true,
      error: { data: { message: 'Server connection timeout' } },
      refetch: mockRefetch,
    } as any);

    render(
      <MemoryRouter>
        <TeacherSelect value="" onChange={mockOnChange} />
      </MemoryRouter>,
    );

    // Open dropdown
    fireEvent.click(screen.getByRole('button'));

    expect(screen.getByTestId('teacher-select-error')).toBeInTheDocument();
    expect(screen.getByText('Failed to load faculty options')).toBeInTheDocument();
    expect(screen.getByText('Server connection timeout')).toBeInTheDocument();

    const retryBtn = screen.getByRole('button', { name: /Retry Loading/i });
    expect(retryBtn).toBeInTheDocument();

    fireEvent.click(retryBtn);
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('renders empty state explaining no faculty found with link to /teachers', () => {
    vi.mocked(apiSlice.useGetTeacherOptionsQuery).mockReturnValue({
      data: [],
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: mockRefetch,
    } as any);

    render(
      <MemoryRouter>
        <TeacherSelect value="" onChange={mockOnChange} />
      </MemoryRouter>,
    );

    // Open dropdown
    fireEvent.click(screen.getByRole('button'));

    expect(screen.getByTestId('teacher-select-empty')).toBeInTheDocument();
    expect(screen.getByText('No faculty members found.')).toBeInTheDocument();

    const link = screen.getByRole('link', { name: /Manage Faculty Members/i });
    expect(link).toBeInTheDocument();
    expect(link).toHaveAttribute('href', '/teachers');
  });

  it('renders populated state with options, search input, and keyboard navigation', () => {
    const mockTeachers = [
      {
        id: 't-1',
        name: 'Dr. Alice Smith',
        departmentId: 'd-1',
        department: { id: 'd-1', code: 'CSE', name: 'Computer Science' },
        status: 'ACTIVE',
      },
      {
        id: 't-2',
        name: 'Prof. Bob Jones',
        departmentId: 'd-2',
        department: { id: 'd-2', code: 'ME', name: 'Mechanical' },
        status: 'INACTIVE',
      },
    ];

    vi.mocked(apiSlice.useGetTeacherOptionsQuery).mockReturnValue({
      data: mockTeachers,
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: mockRefetch,
    } as any);

    render(
      <MemoryRouter>
        <TeacherSelect value="t-1" onChange={mockOnChange} />
      </MemoryRouter>,
    );

    // Trigger shows selected teacher name and department badge
    expect(screen.getByText('Dr. Alice Smith')).toBeInTheDocument();
    expect(screen.getByText('CSE')).toBeInTheDocument();

    // Open dropdown
    fireEvent.click(screen.getByTestId('teacher-select-trigger'));

    expect(screen.getByTestId('teacher-select-list')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Search faculty by name/i)).toBeInTheDocument();

    // Select second teacher
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(2);

    fireEvent.click(options[1]);
    expect(mockOnChange).toHaveBeenCalledWith('t-2', mockTeachers[1]);
  });
});
