import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { ForgotPasswordPage } from './ForgotPasswordPage';
import { ResetPasswordPage } from './ResetPasswordPage';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';

function renderForgotPasswordFlow() {
  const store = configureStore({
    reducer: {
      [apiSlice.reducerPath]: apiSlice.reducer,
      auth: authReducer,
    },
    middleware: (gdm) => gdm().concat(apiSlice.middleware),
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/forgot-password']}>
        <Routes>
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('ForgotPasswordPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders single identifier input and back to login link', () => {
    renderForgotPasswordFlow();

    expect(screen.getByLabelText(/admission number or email/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /send reset code/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to sign in/i })).toBeInTheDocument();
  });

  it('on submit always moves to /reset-password with identifier in router state only', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: 'If the account exists, a code has been sent to the registered email',
        }),
        { status: 202, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderForgotPasswordFlow();

    await user.type(screen.getByLabelText(/admission number or email/i), 'ADM001');
    await user.click(screen.getByRole('button', { name: /send reset code/i }));

    const [req] = fetchSpy.mock.calls[0];
    const url = req instanceof Request ? req.url : req;
    const method = req instanceof Request ? req.method : (fetchSpy.mock.calls[0][1]?.method);
    expect(url).toContain('/auth/forgot-password');
    expect(method).toBe('POST');

    // Moves to /reset-password and displays confirmation
    expect(await screen.findByRole('heading', { name: /reset password/i })).toBeInTheDocument();
    expect(
      screen.getByText('If the account exists, a code has been sent to the registered college email'),
    ).toBeInTheDocument();

    // Verify identifier is NOT in localStorage or sessionStorage
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('displays rate limit message on 429', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Rate limit exceeded' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    renderForgotPasswordFlow();

    await user.type(screen.getByLabelText(/admission number or email/i), 'ADM001');
    await user.click(screen.getByRole('button', { name: /send reset code/i }));

    expect(
      await screen.findByText('Too many attempts. Please wait a minute and try again.'),
    ).toBeInTheDocument();
  });
});
