import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { AdminDashboardPage } from './AdminDashboardPage';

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
      <MemoryRouter>{ui}</MemoryRouter>
    </Provider>,
  );
}

describe('AdminDashboardPage', () => {
  it('renders dashboard title, quick action links, and metrics', () => {
    renderWithProviders(<AdminDashboardPage />);

    expect(screen.getByText('System Administration Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Launch Bulk Import')).toBeInTheDocument();
    expect(screen.getByText('Audit Trail')).toBeInTheDocument();
    expect(screen.getByText('Enrolled Students')).toBeInTheDocument();
    expect(screen.getByText('Faculty Members')).toBeInTheDocument();
    expect(screen.getByText('Academic Batches')).toBeInTheDocument();
    expect(screen.getByText('Departments')).toBeInTheDocument();
  });
});
