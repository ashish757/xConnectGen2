import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { ResetPasswordPage } from './ResetPasswordPage';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';

function renderResetPasswordPage(statePayload?: { identifier?: string; confirmation?: string }) {
  const store = configureStore({
    reducer: {
      [apiSlice.reducerPath]: apiSlice.reducer,
      auth: authReducer,
    },
    middleware: (gdm) => gdm().concat(apiSlice.middleware),
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[{ pathname: '/reset-password', state: statePayload }]}>
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/forgot-password" element={<div>Redirected to Forgot Password</div>} />
          <Route path="/login" element={<div>Redirected to Login</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('ResetPasswordPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('redirects to /forgot-password if identifier is missing from router state', () => {
    renderResetPasswordPage(undefined);

    expect(screen.getByText('Redirected to Forgot Password')).toBeInTheDocument();
  });

  it('renders otp, new password, confirmation fields and confirmation alert', () => {
    renderResetPasswordPage({
      identifier: 'ADM001',
      confirmation: 'If the account exists, a code has been sent to the registered college email',
    });

    expect(screen.getByLabelText(/6-digit code/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^new password$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/confirm new password/i)).toBeInTheDocument();
    expect(
      screen.getByText('If the account exists, a code has been sent to the registered college email'),
    ).toBeInTheDocument();
  });

  it('validates 6-digit code format and password confirmation', async () => {
    const user = userEvent.setup();
    renderResetPasswordPage({ identifier: 'ADM001' });

    // Invalid code (< 6 digits)
    await user.type(screen.getByLabelText(/6-digit code/i), '123');
    await user.type(screen.getByLabelText(/^new password$/i), 'NewPass123!');
    await user.type(screen.getByLabelText(/confirm new password/i), 'DifferentPass!');
    await user.click(screen.getByRole('button', { name: /reset password/i }));

    expect(await screen.findByText('Code must be exactly 6 digits')).toBeInTheDocument();
    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();
  });

  it('shows generic failure message ("The code is invalid or has expired") on any 400 error', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 'INVALID_OR_EXPIRED_CODE',
          message: 'Invalid OTP',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderResetPasswordPage({ identifier: 'ADM001' });

    await user.type(screen.getByLabelText(/6-digit code/i), '123456');
    await user.type(screen.getByLabelText(/^new password$/i), 'NewPass123!');
    await user.type(screen.getByLabelText(/confirm new password/i), 'NewPass123!');
    await user.click(screen.getByRole('button', { name: /reset password/i }));

    expect(
      await screen.findByText('The code is invalid or has expired'),
    ).toBeInTheDocument();
  });

  it('success path navigates to /login with notice', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(null, { status: 204 }),
    );

    renderResetPasswordPage({ identifier: 'ADM001' });

    await user.type(screen.getByLabelText(/6-digit code/i), '654321');
    await user.type(screen.getByLabelText(/^new password$/i), 'ValidPass123!');
    await user.type(screen.getByLabelText(/confirm new password/i), 'ValidPass123!');
    await user.click(screen.getByRole('button', { name: /reset password/i }));

    expect(await screen.findByText('Redirected to Login')).toBeInTheDocument();
  });
});
