import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { BatchGroupsPage } from './BatchGroupsPage';

function renderWithProviders(ui: React.ReactElement, initialEntries = ['/batch-groups']) {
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
      <MemoryRouter initialEntries={initialEntries}>
        {ui}
      </MemoryRouter>
    </Provider>,
  );
}

describe('BatchGroupsPage', () => {
  it('renders page header and both tabs', () => {
    renderWithProviders(<BatchGroupsPage />);

    expect(screen.getByText('Batch Groups & Curriculum')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Batch Groups Directory/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Group Curriculum & Subjects/i })).toBeInTheDocument();
  });

  it('renders Add Batch Group button and search on directory tab', () => {
    renderWithProviders(<BatchGroupsPage />);

    expect(screen.getByRole('button', { name: /Add Batch Group/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Search batch groups by name/i)).toBeInTheDocument();
  });

  it('opens create modal with auto-include active subjects checkbox', () => {
    renderWithProviders(<BatchGroupsPage />);

    fireEvent.click(screen.getByRole('button', { name: /Add Batch Group/i }));

    expect(screen.getByText('Add Branch Subgroup')).toBeInTheDocument();
    expect(screen.getByText(/Include all active subjects/i)).toBeInTheDocument();
  });

  it('switches to curriculum tab and renders swap group subjects button', () => {
    renderWithProviders(<BatchGroupsPage />);

    fireEvent.click(screen.getByRole('button', { name: /Group Curriculum & Subjects/i }));

    expect(screen.getByRole('button', { name: /Swap Group Subjects/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Search group name or branch/i)).toBeInTheDocument();
  });
});
