import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { LoginPage } from './LoginPage';
import authReducer from '../store/authSlice';
import { apiSlice } from '../api/apiSlice';
import { Role } from '@xconnect/contracts';

function renderLoginPage(initialState?: any, locationState?: any) {
  const store = configureStore({
    reducer: {
      [apiSlice.reducerPath]: apiSlice.reducer,
      auth: authReducer,
    },
    middleware: (gdm) => gdm().concat(apiSlice.middleware),
    preloadedState: {
      auth: {
        status: 'unauthenticated',
        accessToken: null,
        accessExpiresAt: null,
        user: null,
        ...initialState,
      },
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[{ pathname: '/login', state: locationState }]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/change-password" element={<div>Change Password Screen</div>} />
          <Route path="/student" element={<div>Student Dashboard Screen</div>} />
          <Route path="/teacher" element={<div>Teacher Dashboard Screen</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('LoginPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders identifier, password fields, student hint, and forgot password link', () => {
    renderLoginPage();

    expect(screen.getByLabelText(/admission number or email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /forgot password\?/i })).toBeInTheDocument();
    expect(
      screen.getByText(/first-time students use their 10-digit phone number/i),
    ).toBeInTheDocument();
  });

  it('toggles password visibility with show/hide toggle button', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    const passwordInput = screen.getByLabelText(/^password$/i);
    expect(passwordInput).toHaveAttribute('type', 'password');

    const toggleButton = screen.getByRole('button', { name: /show password/i });
    await user.click(toggleButton);

    expect(passwordInput).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: /hide password/i })).toBeInTheDocument();
  });

  it('shows client-side validation errors when submitting empty form', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    const submitBtn = screen.getByRole('button', { name: /sign in/i });
    await user.click(submitBtn);

    expect(
      await screen.findByText(/please enter your admission number or email/i),
    ).toBeInTheDocument();
    expect(await screen.findByText(/please enter your password/i)).toBeInTheDocument();
  });

  it('displays notice message if passed via router state', () => {
    renderLoginPage(undefined, { notice: 'Password reset. Please log in with your new password.' });

    expect(
      screen.getByText('Password reset. Please log in with your new password.'),
    ).toBeInTheDocument();
  });

  it('shows generic 401 error message ("Incorrect admission number, email or password")', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 'AUTHENTICATION_FAILED',
          message: 'Authentication failed',
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderLoginPage();

    await user.type(screen.getByLabelText(/admission number or email/i), 'ADM001');
    await user.type(screen.getByLabelText(/^password$/i), 'WrongPass123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(
      await screen.findByText('Incorrect admission number, email or password'),
    ).toBeInTheDocument();
    // Verify it never reveals which field was wrong
    expect(screen.queryByText(/password is incorrect/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/user not found/i)).not.toBeInTheDocument();
  });

  it('shows generic 429 error message ("Too many attempts. Please wait a minute and try again.")', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Rate limit exceeded' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    renderLoginPage();

    await user.type(screen.getByLabelText(/admission number or email/i), 'ADM001');
    await user.type(screen.getByLabelText(/^password$/i), 'Pass123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(
      await screen.findByText('Too many attempts. Please wait a minute and try again.'),
    ).toBeInTheDocument();
  });

  it('redirects to /change-password if mustResetPassword is true', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          accessToken: 'access-jwt-token',
          accessExpiresAt: '2026-10-20T12:15:00Z',
          user: {
            userId: 'u1',
            role: Role.STUDENT,
            mustResetPassword: true,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderLoginPage();

    await user.type(screen.getByLabelText(/admission number or email/i), 'ADM001');
    await user.type(screen.getByLabelText(/^password$/i), 'TempPhone123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Change Password Screen')).toBeInTheDocument();
  });

  it('redirects to /student if role is STUDENT and mustResetPassword is false', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          accessToken: 'access-jwt-token',
          accessExpiresAt: '2026-10-20T12:15:00Z',
          user: {
            userId: 'u1',
            role: Role.STUDENT,
            mustResetPassword: false,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderLoginPage();

    await user.type(screen.getByLabelText(/admission number or email/i), 'ADM001');
    await user.type(screen.getByLabelText(/^password$/i), 'Secret123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Student Dashboard Screen')).toBeInTheDocument();
  });

  it('asserts that NOTHING is written to localStorage or sessionStorage during login', async () => {
    const user = userEvent.setup();
    const localSetSpy = vi.spyOn(Storage.prototype, 'setItem');
    const localGetSpy = vi.spyOn(Storage.prototype, 'getItem');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          accessToken: 'secret-token-value',
          accessExpiresAt: '2026-10-20T12:15:00Z',
          user: {
            userId: 'u1',
            role: Role.TEACHER,
            mustResetPassword: false,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderLoginPage();

    await user.type(screen.getByLabelText(/admission number or email/i), 'teacher@college.edu');
    await user.type(screen.getByLabelText(/^password$/i), 'Secret123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText('Teacher Dashboard Screen')).toBeInTheDocument();
    });

    // Zero calls to localStorage or sessionStorage
    expect(localSetSpy).not.toHaveBeenCalled();
    expect(localGetSpy).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});
