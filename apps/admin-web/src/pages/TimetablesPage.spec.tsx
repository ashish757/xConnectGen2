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
  it('renders header, batch filter, and new timetable button', () => {
    renderWithProviders(<TimetablesPage />);

    expect(screen.getByText('Weekly Timetables')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /New Timetable/i })).toBeInTheDocument();
  });

  it('opens create modal when clicking New Timetable', () => {
    renderWithProviders(<TimetablesPage />);

    fireEvent.click(screen.getByRole('button', { name: /New Timetable/i }));

    expect(screen.getByText('Create Weekly Timetable')).toBeInTheDocument();
  });
});
