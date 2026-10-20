import type { AppDispatch } from '../store/store';
import {
  clearCredentials,
  setCredentials,
  type AuthUser,
} from '../store/authSlice';
import { apiSlice } from './apiSlice';

export interface RefreshResponse {
  accessToken: string;
  accessExpiresAt: string;
  user: AuthUser;
}

/**
 * Single-flight token refresh promise.
 *
 * Concurrent 401s must share a single in-flight refresh request (single-flight),
 * because the backend treats a reused refresh token as theft and revokes the session family.
 */
let refreshPromise: Promise<RefreshResponse | null> | null = null;
let proactiveTimer: ReturnType<typeof setTimeout> | null = null;

export function getBaseUrl(): string {
  return import.meta.env.VITE_API_URL || 'http://localhost:3000';
}

/**
 * Cancels any pending proactive token refresh timer.
 */
export function cancelProactiveRefresh(): void {
  if (proactiveTimer) {
    clearTimeout(proactiveTimer);
    proactiveTimer = null;
  }
}

/**
 * Schedules a proactive token refresh shortly before the access token expires (30 seconds before).
 * Uses the same single-flight performTokenRefresh function.
 */
export function scheduleProactiveRefresh(
  accessExpiresAt: string,
  dispatch: AppDispatch,
): void {
  cancelProactiveRefresh();

  const expiresAtMs = new Date(accessExpiresAt).getTime();
  const nowMs = Date.now();
  // Refresh 30 seconds before expiration, or immediately if already within window
  const delayMs = Math.max(0, expiresAtMs - nowMs - 30_000);

  proactiveTimer = setTimeout(() => {
    performTokenRefresh(dispatch);
  }, delayMs);
}

/**
 * Performs a single-flight token refresh request to POST /auth/refresh.
 *
 * Concurrent 401s must share a single in-flight refresh request (single-flight),
 * because the backend treats a reused refresh token as theft and revokes the session.
 */
export async function performTokenRefresh(
  dispatch: AppDispatch,
): Promise<RefreshResponse | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const response = await fetch(`${getBaseUrl()}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'xconnect-web',
        },
      });

      if (!response.ok) {
        cancelProactiveRefresh();
        dispatch(clearCredentials());
        dispatch(apiSlice.util.resetApiState());
        return null;
      }

      const data: RefreshResponse = await response.json();
      dispatch(setCredentials(data));
      scheduleProactiveRefresh(data.accessExpiresAt, dispatch);
      return data;
    } catch {
      cancelProactiveRefresh();
      dispatch(clearCredentials());
      dispatch(apiSlice.util.resetApiState());
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/**
 * Logs out the user:
 * Calls POST /auth/logout with credentials and X-Requested-With header,
 * cancels proactive refresh, resets RTK Query cache, and clears Redux auth state.
 */
export async function performLogout(dispatch: AppDispatch): Promise<void> {
  cancelProactiveRefresh();
  try {
    await fetch(`${getBaseUrl()}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'xconnect-web',
      },
    });
  } catch {
    // Ignore network error on logout; state is cleared anyway
  } finally {
    dispatch(clearCredentials());
    dispatch(apiSlice.util.resetApiState());
  }
}
