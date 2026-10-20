import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { baseQueryWithReauth, apiSlice } from './apiSlice';
import { setCredentials } from '../store/authSlice';
import { Role } from '@xconnect/contracts';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../store/authSlice';
import * as navigationHelper from './navigationHelper';

describe('baseQueryWithReauth', () => {
  let testStore: ReturnType<typeof createTestStore>;

  function createTestStore() {
    return configureStore({
      reducer: {
        [apiSlice.reducerPath]: apiSlice.reducer,
        auth: authReducer,
      },
      middleware: (gdm) => gdm().concat(apiSlice.middleware),
    });
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    testStore = createTestStore();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('attaches Authorization Bearer header when token exists in state', async () => {
    testStore.dispatch(
      setCredentials({
        accessToken: 'initial-test-token',
        accessExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
        user: { userId: 'u1', role: Role.STUDENT, mustResetPassword: false },
      }),
    );

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const api = {
      dispatch: testStore.dispatch,
      getState: testStore.getState,
      extra: undefined,
      endpoint: 'getHealth',
      type: 'query' as const,
    };

    await baseQueryWithReauth('/health', api as any, {});

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [req, init] = fetchSpy.mock.calls[0];
    const headers = req instanceof Request ? req.headers : (init?.headers as Headers);
    expect(headers.get('Authorization')).toBe('Bearer initial-test-token');
    expect(headers.get('X-Requested-With')).toBe('xconnect-web');
  });

  it('retries request once on 401 from a non-auth endpoint when refresh succeeds', async () => {
    testStore.dispatch(
      setCredentials({
        accessToken: 'expired-token',
        accessExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
        user: { userId: 'u1', role: Role.STUDENT, mustResetPassword: false },
      }),
    );

    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    // 1. First call to /quizzes returns 401
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'TOKEN_EXPIRED' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    // 2. Refresh call to /auth/refresh returns new token
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          accessToken: 'fresh-new-token',
          accessExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
          user: { userId: 'u1', role: Role.STUDENT, mustResetPassword: false },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    // 3. Retry of /quizzes returns 200
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ data: 'quiz-list' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const api = {
      dispatch: testStore.dispatch,
      getState: testStore.getState,
      extra: undefined,
      endpoint: 'getQuizzes',
      type: 'query' as const,
    };

    const result = await baseQueryWithReauth('/quizzes', api as any, {});

    expect(result.data).toEqual({ data: 'quiz-list' });
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    // Check that retried request used new token
    const [retryReq, retryInit] = fetchSpy.mock.calls[2];
    const retryHeaders = retryReq instanceof Request ? retryReq.headers : (retryInit?.headers as Headers);
    expect(retryHeaders.get('Authorization')).toBe('Bearer fresh-new-token');
  });

  it('single-flight: two simultaneous 401 responses trigger exactly one refresh call and both retried requests succeed', async () => {
    testStore.dispatch(
      setCredentials({
        accessToken: 'expired-token',
        accessExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
        user: { userId: 'u1', role: Role.STUDENT, mustResetPassword: false },
      }),
    );

    let refreshResolve: (res: Response) => void;
    const refreshPromise = new Promise<Response>((resolve) => {
      refreshResolve = resolve;
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    fetchSpy.mockImplementation(async (input: RequestInfo | URL) => {
      const urlStr = input instanceof Request ? input.url : input.toString();
      if (urlStr.includes('/auth/refresh')) {
        return refreshPromise;
      }
      if (urlStr.includes('/quiz/1')) {
        // Return 401 on first call, 200 on retry
        if (testStore.getState().auth.accessToken === 'refreshed-token-single') {
          return new Response(JSON.stringify({ id: '1', title: 'Quiz 1' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ message: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.includes('/quiz/2')) {
        // Return 401 on first call, 200 on retry
        if (testStore.getState().auth.accessToken === 'refreshed-token-single') {
          return new Response(JSON.stringify({ id: '2', title: 'Quiz 2' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ message: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const api = {
      dispatch: testStore.dispatch,
      getState: testStore.getState,
      extra: undefined,
      endpoint: 'test',
      type: 'query' as const,
    };

    // Trigger two requests simultaneously that return 401
    const p1 = baseQueryWithReauth('/quiz/1', api as any, {});
    const p2 = baseQueryWithReauth('/quiz/2', api as any, {});

    // Resolve the refresh call
    refreshResolve!(
      new Response(
        JSON.stringify({
          accessToken: 'refreshed-token-single',
          accessExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
          user: { userId: 'u1', role: Role.STUDENT, mustResetPassword: false },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const [r1, r2] = await Promise.all([p1, p2]);

    expect(r1.data).toEqual({ id: '1', title: 'Quiz 1' });
    expect(r2.data).toEqual({ id: '2', title: 'Quiz 2' });

    // Verify /auth/refresh was only called ONCE
    const refreshCalls = fetchSpy.mock.calls.filter(([req]) => {
      const url = req instanceof Request ? req.url : req.toString();
      return url.includes('/auth/refresh');
    });
    expect(refreshCalls).toHaveLength(1);
  });

  it('clears session and redirects to /login if refresh fails after 401', async () => {
    const navigateSpy = vi.spyOn(navigationHelper, 'navigateToLogin');

    testStore.dispatch(
      setCredentials({
        accessToken: 'expired-token',
        accessExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
        user: { userId: 'u1', role: Role.STUDENT, mustResetPassword: false },
      }),
    );

    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    // 1. Request returns 401
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Invalid token' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    // 2. Refresh returns 401 (session revoked)
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Refresh token revoked' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const api = {
      dispatch: testStore.dispatch,
      getState: testStore.getState,
      extra: undefined,
      endpoint: 'getQuizzes',
      type: 'query' as const,
    };

    const result = await baseQueryWithReauth('/quizzes', api as any, {});

    expect(result.error?.status).toBe(401);
    expect(testStore.getState().auth.status).toBe('unauthenticated');
    expect(testStore.getState().auth.accessToken).toBeNull();
    expect(navigateSpy).toHaveBeenCalledTimes(1);
  });

  it('does NOT attempt token refresh on 401 from an auth endpoint like /auth/login', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ code: 'AUTHENTICATION_FAILED', message: 'Authentication failed' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const api = {
      dispatch: testStore.dispatch,
      getState: testStore.getState,
      extra: undefined,
      endpoint: 'login',
      type: 'mutation' as const,
    };

    const result = await baseQueryWithReauth(
      { url: '/auth/login', method: 'POST', body: { identifier: 'adm1', password: 'wrong' } },
      api as any,
      {},
    );

    expect(result.error?.status).toBe(401);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const refreshCalls = fetchSpy.mock.calls.filter(([req]) => {
      const url = req instanceof Request ? req.url : req.toString();
      return url.includes('/auth/refresh');
    });
    expect(refreshCalls).toHaveLength(0);
  });
});
