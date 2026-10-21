import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter } from 'react-router-dom';
import { ChangePasswordPage } from './ChangePasswordPage';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';

const createMockStore = () =>
  configureStore({
    reducer: {
      auth: authReducer,
      [apiSlice.reducerPath]: apiSlice.reducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(apiSlice.middleware),
  });

describe('ChangePasswordPage (Admin Web)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders all form fields correctly', () => {
    render(
      <Provider store={createMockStore()}>
        <MemoryRouter>
          <ChangePasswordPage />
        </MemoryRouter>
      </Provider>,
    );

    expect(screen.getByText('Change Password')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter current password')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('At least 8 characters')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Re-enter new password')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Update Password/i })).toBeInTheDocument();
  });

  it('shows error if password is less than 8 characters', async () => {
    render(
      <Provider store={createMockStore()}>
        <MemoryRouter>
          <ChangePasswordPage />
        </MemoryRouter>
      </Provider>,
    );

    fireEvent.change(screen.getByPlaceholderText('Enter current password'), {
      target: { value: 'oldPassword123!' },
    });
    fireEvent.change(screen.getByPlaceholderText('At least 8 characters'), {
      target: { value: 'short' },
    });
    fireEvent.change(screen.getByPlaceholderText('Re-enter new password'), {
      target: { value: 'short' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }));

    await waitFor(() => {
      expect(
        screen.getByText('New password must be at least 8 characters long.'),
      ).toBeInTheDocument();
    });
  });

  it('shows error if new password equals current password', async () => {
    render(
      <Provider store={createMockStore()}>
        <MemoryRouter>
          <ChangePasswordPage />
        </MemoryRouter>
      </Provider>,
    );

    fireEvent.change(screen.getByPlaceholderText('Enter current password'), {
      target: { value: 'samePassword123!' },
    });
    fireEvent.change(screen.getByPlaceholderText('At least 8 characters'), {
      target: { value: 'samePassword123!' },
    });
    fireEvent.change(screen.getByPlaceholderText('Re-enter new password'), {
      target: { value: 'samePassword123!' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }));

    await waitFor(() => {
      expect(
        screen.getByText('New password must be different from current password.'),
      ).toBeInTheDocument();
    });
  });

  it('shows error if passwords do not match', async () => {
    render(
      <Provider store={createMockStore()}>
        <MemoryRouter>
          <ChangePasswordPage />
        </MemoryRouter>
      </Provider>,
    );

    fireEvent.change(screen.getByPlaceholderText('Enter current password'), {
      target: { value: 'oldPassword123!' },
    });
    fireEvent.change(screen.getByPlaceholderText('At least 8 characters'), {
      target: { value: 'newPassword123!' },
    });
    fireEvent.change(screen.getByPlaceholderText('Re-enter new password'), {
      target: { value: 'differentPassword123!' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }));

    await waitFor(() => {
      expect(
        screen.getByText('New password and confirmation do not match.'),
      ).toBeInTheDocument();
    });
  });
});
