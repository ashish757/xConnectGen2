import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../../store/authSlice';
import { apiSlice } from '../../api/apiSlice';
import { TimetableWeeklyGrid } from './TimetableWeeklyGrid';
import {
  TimetableStatus,
  type TimetableResponse,
} from '@xconnect/contracts';

function renderWithProviders(ui: React.ReactElement) {
  const store = configureStore({
    reducer: {
      auth: authReducer,
      [apiSlice.reducerPath]: apiSlice.reducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(apiSlice.middleware),
  });

  return render(
    <Provider store={store}>
      <MemoryRouter>
        {ui}
      </MemoryRouter>
    </Provider>,
  );
}

const mockTimetable: TimetableResponse = {
  id: 'tt-123',
  name: 'CSE Section A Weekly Schedule',
  batchId: 'batch-1',
  batchCode: 'CSE-A-2024',
  batchGroupId: 'group-1',
  batchGroupName: 'Group 1',
  lunchAfterPeriod: 4,
  effectiveFrom: '2026-08-01',
  status: TimetableStatus.ACTIVE,
  slots: [],
  createdAt: '2026-10-24T00:00:00Z',
  updatedAt: '2026-10-24T00:00:00Z',
};

describe('TimetableWeeklyGrid', () => {
  it('renders period headers, day timings trigger, and lunch after period selector', () => {
    renderWithProviders(
      <TimetableWeeklyGrid
        timetable={mockTimetable}
      />,
    );

    expect(screen.getByText('CSE-A-2024')).toBeInTheDocument();
    expect(screen.getByText('Day Timings')).toBeInTheDocument();
    expect(screen.getByText(/Lunch after/i)).toBeInTheDocument();
    expect(screen.getByText('ACTIVE')).toBeInTheDocument();

    // Check weekday row headers
    expect(screen.getByText('Monday')).toBeInTheDocument();
    expect(screen.getByText('Friday')).toBeInTheDocument();

    // Check periods (P1 to P8)
    expect(screen.getByText('P1')).toBeInTheDocument();
    expect(screen.getByText('P4')).toBeInTheDocument();
    expect(screen.getByText('P5')).toBeInTheDocument();
  });

  it('renders multi-period duration badge and section badges for slots', () => {
    const timetableWithSlots: TimetableResponse = {
      ...mockTimetable,
      slots: [
        {
          id: 'slot-lab-1',
          timetableId: 'tt-123',
          dayOfWeek: 1,
          periodNumber: 1,
          durationPeriods: 2,
          kind: 'LAB' as any,
          subGroupKey: 'LAB:G1',
          sectionPartition: 'LAB',
          sectionCode: 'G1',
          subjectId: 'sub-lab-1',
          subjectCode: '25CS305',
          subjectName: 'DBMS Lab',
          teacherId: 'tch-1',
          teacherName: 'Prof. Smith',
          room: 'KC-204',
          roomLabel: 'KC-204',
          createdAt: '2026-10-24T00:00:00Z',
          updatedAt: '2026-10-24T00:00:00Z',
        },
      ],
    };

    renderWithProviders(<TimetableWeeklyGrid timetable={timetableWithSlots} />);

    // Subject code and name
    expect(screen.getByText('25CS305')).toBeInTheDocument();
    expect(screen.getByText('DBMS Lab')).toBeInTheDocument();

    // Section badge
    expect(screen.getByText('G1')).toBeInTheDocument();

    // Duration badge for 2-period block
    expect(screen.getByText('P1-P2 (2 periods)')).toBeInTheDocument();

    // Room
    expect(screen.getByText('KC-204')).toBeInTheDocument();
  });
});
