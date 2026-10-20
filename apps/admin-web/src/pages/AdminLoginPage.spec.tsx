import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { AdminLoginPage } from './AdminLoginPage';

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

describe('AdminLoginPage', () => {
  it('renders admin login inputs and submit button', () => {
    renderWithProviders(<AdminLoginPage />);

    expect(screen.getByText('xConnect Governance')).toBeInTheDocument();
    expect(screen.getByLabelText(/Admin Identifier/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Password/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Sign In to Admin Portal/i }),
    ).toBeInTheDocument();
  });

  it('allows user to type credentials', () => {
    renderWithProviders(<AdminLoginPage />);

    const identifierInput = screen.getByLabelText(/Admin Identifier/i) as HTMLInputElement;
    const passwordInput = screen.getByLabelText(/Password/i) as HTMLInputElement;

    fireEvent.change(identifierInput, { target: { value: 'admin@college.edu' } });
    fireEvent.change(passwordInput, { target: { value: 'SecretAdmin123!' } });

    expect(identifierInput.value).toBe('admin@college.edu');
    expect(passwordInput.value).toBe('SecretAdmin123!');
  });
});
