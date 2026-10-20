import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  performTokenRefresh,
  performLogout,
  scheduleProactiveRefresh,
  cancelProactiveRefresh,
} from './sessionManager';
import { Role } from '@xconnect/contracts';
import { store } from '../store/store';

describe('sessionManager', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    cancelProactiveRefresh();
    // Reset store
    store.dispatch({ type: 'auth/clearCredentials' });
  });

  afterEach(() => {
    cancelProactiveRefresh();
    vi.restoreAllMocks();
  });

  it('performs startup refresh successfully and updates Redux auth state', async () => {
    const mockData = {
      accessToken: 'refreshed-token-123',
      accessExpiresAt: '2026-10-20T12:15:00.000Z',
      user: {
        userId: 'user-uuid-1',
        role: Role.STUDENT,
        mustResetPassword: false,
      },
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(mockData), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await performTokenRefresh(store.dispatch);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toContain('/auth/refresh');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    expect((init?.headers as Record<string, string>)['X-Requested-With']).toBe('xconnect-web');

    expect(result).toEqual(mockData);
    const state = store.getState().auth;
    expect(state.status).toBe('authenticated');
    expect(state.accessToken).toBe('refreshed-token-123');
    expect(state.user).toEqual(mockData.user);
  });

  it('handles startup refresh failure by setting unauthenticated state and resetting cache', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'No session' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await performTokenRefresh(store.dispatch);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result).toBeNull();
    const state = store.getState().auth;
    expect(state.status).toBe('unauthenticated');
    expect(state.accessToken).toBeNull();
    expect(state.user).toBeNull();
  });

  it('single-flight: simultaneous refresh calls trigger exactly one network call', async () => {
    const mockData = {
      accessToken: 'single-flight-token',
      accessExpiresAt: '2026-10-20T12:15:00.000Z',
      user: {
        userId: 'user-uuid-2',
        role: Role.TEACHER,
        mustResetPassword: false,
      },
    };

    let resolveFetch: (value: Response) => void;
    const fetchPromise = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockReturnValue(fetchPromise);

    // Call performTokenRefresh concurrently twice
    const promise1 = performTokenRefresh(store.dispatch);
    const promise2 = performTokenRefresh(store.dispatch);

    // Verify only ONE fetch call was initiated
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Now resolve the in-flight network call
    resolveFetch!(
      new Response(JSON.stringify(mockData), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const [res1, res2] = await Promise.all([promise1, promise2]);

    expect(res1).toEqual(mockData);
    expect(res2).toEqual(mockData);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('performLogout calls /auth/logout and clears session state', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(null, { status: 204 }),
    );

    await performLogout(store.dispatch);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toContain('/auth/logout');
    expect(init?.credentials).toBe('include');
    expect((init?.headers as Record<string, string>)['X-Requested-With']).toBe('xconnect-web');

    const state = store.getState().auth;
    expect(state.status).toBe('unauthenticated');
    expect(state.accessToken).toBeNull();
  });

  it('schedules proactive refresh 30 seconds before accessExpiresAt', () => {
    vi.useFakeTimers();
    const futureDate = new Date(Date.now() + 60_000).toISOString(); // 60 seconds from now
    const refreshSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          accessToken: 'proactive-token',
          accessExpiresAt: new Date(Date.now() + 120_000).toISOString(),
          user: { userId: 'u1', role: Role.STUDENT, mustResetPassword: false },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    scheduleProactiveRefresh(futureDate, store.dispatch);

    // Advance timer by 29 seconds (should not fire yet: 60s - 30s = 30s)
    vi.advanceTimersByTime(29_000);
    expect(refreshSpy).not.toHaveBeenCalled();

    // Advance 2 more seconds (total 31s, past the 30s delay)
    vi.advanceTimersByTime(2_000);
    expect(refreshSpy).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
  });
});
