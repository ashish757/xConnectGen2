import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { ChangePasswordPage } from './ChangePasswordPage';
import authReducer, { setCredentials } from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { Role } from '@xconnect/contracts';

function renderChangePasswordPage() {
  const store = configureStore({
    reducer: {
      [apiSlice.reducerPath]: apiSlice.reducer,
      auth: authReducer,
    },
    middleware: (gdm) => gdm().concat(apiSlice.middleware),
  });

  store.dispatch(
    setCredentials({
      accessToken: 'valid-token',
      accessExpiresAt: '2026-10-20T12:15:00Z',
      user: {
        userId: 'u1',
        role: Role.STUDENT,
        mustResetPassword: true,
      },
    }),
  );

  return {
    store,
    ...render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/change-password']}>
          <Routes>
            <Route path="/change-password" element={<ChangePasswordPage />} />
            <Route path="/login" element={<div>Login Screen Reached</div>} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    ),
  };
}

describe('ChangePasswordPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('validates minimum 8 characters, confirmation matching, and difference from current password', async () => {
    const user = userEvent.setup();
    renderChangePasswordPage();

    // 1. Same new password as current password
    await user.type(screen.getByLabelText(/current password/i), 'CurrentPass123!');
    await user.type(screen.getByLabelText(/^new password$/i), 'CurrentPass123!');
    await user.type(screen.getByLabelText(/confirm new password/i), 'CurrentPass123!');
    await user.click(screen.getByRole('button', { name: /change password/i }));

    expect(
      await screen.findByText('New password must be different from current password'),
    ).toBeInTheDocument();

    // 2. Too short (< 8 chars)
    await user.clear(screen.getByLabelText(/^new password$/i));
    await user.type(screen.getByLabelText(/^new password$/i), 'short');
    await user.clear(screen.getByLabelText(/confirm new password/i));
    await user.type(screen.getByLabelText(/confirm new password/i), 'short');
    await user.click(screen.getByRole('button', { name: /change password/i }));

    expect(
      await screen.findByText('New password must be at least 8 characters'),
    ).toBeInTheDocument();

    // 3. Confirmation does not match
    await user.clear(screen.getByLabelText(/^new password$/i));
    await user.type(screen.getByLabelText(/^new password$/i), 'BrandNewPass123!');
    await user.clear(screen.getByLabelText(/confirm new password/i));
    await user.type(screen.getByLabelText(/confirm new password/i), 'DifferentPass123!');
    await user.click(screen.getByRole('button', { name: /change password/i }));

    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();
  });

  it('shows server validation error message from response body', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 'VALIDATION_FAILED',
          message: 'Password must contain at least one special character',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderChangePasswordPage();

    await user.type(screen.getByLabelText(/current password/i), 'OldPass1234');
    await user.type(screen.getByLabelText(/^new password$/i), 'NewPassword123');
    await user.type(screen.getByLabelText(/confirm new password/i), 'NewPassword123');
    await user.click(screen.getByRole('button', { name: /change password/i }));

    expect(
      await screen.findByText('Password must contain at least one special character'),
    ).toBeInTheDocument();
  });

  it('success path revokes sessions, clears local session, and redirects to /login with notice', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(null, { status: 204 }),
    );

    const { store } = renderChangePasswordPage();

    await user.type(screen.getByLabelText(/current password/i), 'OldPass123!');
    await user.type(screen.getByLabelText(/^new password$/i), 'NewSecurePass456!');
    await user.type(screen.getByLabelText(/confirm new password/i), 'NewSecurePass456!');
    await user.click(screen.getByRole('button', { name: /change password/i }));

    await waitFor(() => {
      expect(screen.getByText('Login Screen Reached')).toBeInTheDocument();
    });

    const [req] = fetchSpy.mock.calls[0];
    const url = req instanceof Request ? req.url : req;
    const method = req instanceof Request ? req.method : (fetchSpy.mock.calls[0][1]?.method);
    expect(url).toContain('/auth/change-password');
    expect(method).toBe('POST');

    // Local Redux state was cleared
    expect(store.getState().auth.status).toBe('unauthenticated');
    expect(store.getState().auth.accessToken).toBeNull();
  });
});
