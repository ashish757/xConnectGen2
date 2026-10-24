import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { SubjectsPage } from './SubjectsPage';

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

describe('SubjectsPage', () => {
  it('renders header, add subject button, and search input', () => {
    renderWithProviders(<SubjectsPage />);

    expect(screen.getByText('Academic Subjects')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /New Subject/i })).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(/Search code or subject title/i),
    ).toBeInTheDocument();
  });

  it('opens create modal when clicking New Subject', () => {
    renderWithProviders(<SubjectsPage />);

    fireEvent.click(screen.getByRole('button', { name: /New Subject/i }));

    expect(screen.getByText('Create New Subject')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/CS101/i)).toBeInTheDocument();
    expect(screen.getByText('Batch Group Assignment')).toBeInTheDocument();
    expect(screen.getByText('All Batch Groups (Shared/Core)')).toBeInTheDocument();
    expect(screen.getByText('Exclusive to Specific Group(s)')).toBeInTheDocument();
  });
});

