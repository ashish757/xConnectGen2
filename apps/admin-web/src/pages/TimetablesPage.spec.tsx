import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { TimetablesPage } from './TimetablesPage';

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

describe('TimetablesPage', () => {
  it('renders header, batch picker filters, and tab switchers', () => {
    renderWithProviders(<TimetablesPage />);

    expect(screen.getByText('Timetable Workspace')).toBeInTheDocument();
    expect(screen.getByText('Weekly Grid')).toBeInTheDocument();
    expect(screen.getByText('All Timetables')).toBeInTheDocument();
    expect(screen.getByText('Batch Picker')).toBeInTheDocument();
    expect(
      screen.getByText('Select a batch from the picker above to view its timetable.'),
    ).toBeInTheDocument();
  });

  it('switches to All Timetables view when clicking the tab', () => {
    renderWithProviders(<TimetablesPage />);

    fireEvent.click(screen.getByRole('button', { name: /All Timetables/i }));

    expect(screen.getByText('All Timetable Schedules')).toBeInTheDocument();
    expect(screen.getByText('Schedule Name')).toBeInTheDocument();
    expect(screen.getByText('Lunch After')).toBeInTheDocument();
  });
});
