import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { BellSchedulesPage } from './BellSchedulesPage';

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
      {ui}
    </Provider>,
  );
}

describe('BellSchedulesPage', () => {
  it('renders title, controls, and save schedule button', () => {
    renderWithProviders(<BellSchedulesPage />);

    expect(screen.getByText('Bell Schedules')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reset Defaults/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Schedule/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Period/i })).toBeInTheDocument();
  });
});
