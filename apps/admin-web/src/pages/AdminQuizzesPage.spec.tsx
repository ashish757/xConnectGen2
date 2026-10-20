import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { AdminQuizzesPage } from './AdminQuizzesPage';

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

describe('AdminQuizzesPage', () => {
  it('renders header, description, and filter controls', () => {
    renderWithProviders(<AdminQuizzesPage />);

    expect(screen.getByText('Academic Quizzes & Examination Results')).toBeInTheDocument();
    expect(
      screen.getByText(/Super Admin oversight of quizzes/i),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(/Search quizzes by title or batch code/i),
    ).toBeInTheDocument();
  });
});
