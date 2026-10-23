import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { GroupSubjectsPage } from './GroupSubjectsPage';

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

describe('GroupSubjectsPage', () => {
  it('renders header, disabled swap button when no groups, and search input', () => {
    renderWithProviders(<GroupSubjectsPage />);

    expect(screen.getByText('Group Subject Lists')).toBeInTheDocument();
    const swapButton = screen.getByRole('button', { name: /Swap Group Subjects/i });
    expect(swapButton).toBeInTheDocument();
    expect(swapButton).toBeDisabled();
    expect(
      screen.getByPlaceholderText(/Search group name or branch/i),
    ).toBeInTheDocument();
  });

  it('renders loading state initially', () => {
    renderWithProviders(<GroupSubjectsPage />);

    expect(screen.getByText('Loading group subject lists...')).toBeInTheDocument();
  });
});
