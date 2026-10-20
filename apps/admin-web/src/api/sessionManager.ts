import type { AppDispatch } from '../store/store';
import {
  clearCredentials,
  setCredentials,
  type AuthUser,
} from '../store/authSlice';

export interface RefreshResponse {
  accessToken: string;
  accessExpiresAt: string;
  user: AuthUser;
}

let refreshPromise: Promise<RefreshResponse | null> | null = null;
let proactiveTimer: ReturnType<typeof setTimeout> | null = null;

export function getBaseUrl(): string {
  return import.meta.env.VITE_API_URL || 'http://localhost:3100';
}

export function cancelProactiveRefresh(): void {
  if (proactiveTimer) {
    clearTimeout(proactiveTimer);
    proactiveTimer = null;
  }
}

export function scheduleProactiveRefresh(
  accessExpiresAt: string,
  dispatch: AppDispatch,
): void {
  cancelProactiveRefresh();

  const expiresAtMs = new Date(accessExpiresAt).getTime();
  const nowMs = Date.now();
  const delayMs = Math.max(0, expiresAtMs - nowMs - 30_000);

  proactiveTimer = setTimeout(() => {
    performTokenRefresh(dispatch);
  }, delayMs);
}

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
        return null;
      }

      const data: RefreshResponse = await response.json();
      dispatch(setCredentials(data));
      scheduleProactiveRefresh(data.accessExpiresAt, dispatch);
      return data;
    } catch {
      cancelProactiveRefresh();
      dispatch(clearCredentials());
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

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
  }
}
