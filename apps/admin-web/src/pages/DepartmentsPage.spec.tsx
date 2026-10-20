import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { DepartmentsPage } from './DepartmentsPage';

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

describe('DepartmentsPage', () => {
  it('renders header, add department button, and search input', () => {
    renderWithProviders(<DepartmentsPage />);

    expect(screen.getByText('Academic Departments')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Department/i })).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(/Search by department name or code/i),
    ).toBeInTheDocument();
  });

  it('opens create modal when clicking Add Department', () => {
    renderWithProviders(<DepartmentsPage />);

    fireEvent.click(screen.getByRole('button', { name: /Add Department/i }));

    expect(screen.getByText('Add New Department')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Computer Science and Engineering/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/CSE/i)).toBeInTheDocument();
  });
});
