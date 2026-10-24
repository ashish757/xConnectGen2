import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import * as apiSlice from '../api/apiSlice';
import { BatchSectionsPage } from './BatchSectionsPage';

vi.mock('../api/apiSlice', () => ({
  useGetBatchesQuery: vi.fn(),
  useGetStudentsQuery: vi.fn(),
  useGetBatchPartitionsQuery: vi.fn(),
  useGetBatchSectionsQuery: vi.fn(),
  useSetBatchSectionsMutation: vi.fn(),
}));

function renderWithProviders(ui: React.ReactElement, initialPath = '/batches/batch-1/sections') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/batches/:batchId/sections" element={ui} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('BatchSectionsPage', () => {
  const mockSetBatchSections = vi.fn().mockReturnValue({
    unwrap: vi.fn().mockResolvedValue({ success: true, assignedCount: 2, unassignedCount: 0 }),
  });

  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(apiSlice.useGetBatchesQuery).mockReturnValue({
      data: {
        items: [
          {
            id: 'batch-1',
            code: 'CSE14',
            name: 'Computer Science 2026 Batch 14',
            year: 2,
          },
        ],
      },
      isLoading: false,
    } as any);

    vi.mocked(apiSlice.useGetStudentsQuery).mockReturnValue({
      data: {
        items: [
          { id: 'st-1', name: 'Alice Smith', admissionNumber: '21BCSE101', collegeEmail: 'alice@college.edu' },
          { id: 'st-2', name: 'Bob Jones', admissionNumber: '21BCSE102', collegeEmail: 'bob@college.edu' },
        ],
      },
      isLoading: false,
    } as any);

    vi.mocked(apiSlice.useGetBatchPartitionsQuery).mockReturnValue({
      data: {
        partitions: [
          {
            partition: 'LAB',
            codes: ['G1', 'G2'],
            studentCounts: { G1: 1, G2: 1 },
          },
        ],
      },
      isLoading: false,
      refetch: vi.fn(),
    } as any);

    vi.mocked(apiSlice.useGetBatchSectionsQuery).mockReturnValue({
      data: {
        batchId: 'batch-1',
        partition: 'LAB',
        sections: [
          {
            code: 'G1',
            studentCount: 1,
            students: [{ id: 'st-1', name: 'Alice Smith', admissionNumber: '21BCSE101' }],
          },
          {
            code: 'G2',
            studentCount: 1,
            students: [{ id: 'st-2', name: 'Bob Jones', admissionNumber: '21BCSE102' }],
          },
        ],
        unassignedStudents: [],
      },
      isLoading: false,
      refetch: vi.fn(),
    } as any);

    vi.mocked(apiSlice.useSetBatchSectionsMutation).mockReturnValue([
      mockSetBatchSections,
      { isLoading: false },
    ] as any);
  });

  it('renders batch header and students with section assignments', () => {
    renderWithProviders(<BatchSectionsPage />);

    expect(screen.getByText('Batch Sections Management')).toBeInTheDocument();
    expect(screen.getByText('CSE14')).toBeInTheDocument();
    expect(screen.getByText('Alice Smith')).toBeInTheDocument();
    expect(screen.getByText('Bob Jones')).toBeInTheDocument();
    expect(screen.getByText('21BCSE101')).toBeInTheDocument();
    expect(screen.getByText('21BCSE102')).toBeInTheDocument();
  });

  it('allows opening fill from list modal and previewing assignments', async () => {
    renderWithProviders(<BatchSectionsPage />);

    const fillBtn = screen.getByRole('button', { name: /Fill from List/i });
    fireEvent.click(fillBtn);

    expect(screen.getByText(/Bulk Assign from List \(LAB\)/i)).toBeInTheDocument();

    const textarea = screen.getByPlaceholderText(/21BCSE101 G1/i);
    fireEvent.change(textarea, { target: { value: '21BCSE101 G2\n21BCSE102 G1' } });

    const parseBtn = screen.getByRole('button', { name: /Parse & Preview/i });
    fireEvent.click(parseBtn);

    expect(screen.getByText(/✓ Matched: 2/i)).toBeInTheDocument();

    const applyBtn = screen.getByRole('button', { name: /Apply to Roster \(2\)/i });
    fireEvent.click(applyBtn);

    // Save button should now be enabled because assignments changed
    const saveBtn = screen.getByRole('button', { name: /Save Changes/i });
    expect(saveBtn).not.toBeDisabled();
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mockSetBatchSections).toHaveBeenCalledWith({
        batchId: 'batch-1',
        partition: 'LAB',
        assignments: [
          { studentId: 'st-1', code: 'G2' },
          { studentId: 'st-2', code: 'G1' },
        ],
      });
    });
  });
});
