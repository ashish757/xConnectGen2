export interface RefreshResponse<TUser = any> {
  accessToken: string;
  accessExpiresAt: string;
  user: TUser;
}

export interface SessionManagerOptions<TUser = any> {
  getBaseUrl: () => string;
  clientHeader: 'xconnect-web' | 'xconnect-admin' | string;
  onAuthSuccess?: (data: RefreshResponse<TUser>) => void;
  onAuthFailure?: () => void;
}

export interface SessionManager<TUser = any> {
  getBaseUrl: () => string;
  getAccessToken: () => string | null;
  setAccessToken: (token: string | null) => void;
  clearAccessToken: () => void;
  cancelProactiveRefresh: () => void;
  scheduleProactiveRefresh: (accessExpiresAt: string) => void;
  performTokenRefresh: () => Promise<RefreshResponse<TUser> | null>;
  performLogout: () => Promise<void>;
  isRefreshing: () => boolean;
}

export function createSessionManager<TUser = any>(
  options: SessionManagerOptions<TUser>,
): SessionManager<TUser> {
  let inMemoryAccessToken: string | null = null;
  let refreshPromise: Promise<RefreshResponse<TUser> | null> | null = null;
  let proactiveTimer: ReturnType<typeof setTimeout> | null = null;

  const getBaseUrl = options.getBaseUrl;

  const getAccessToken = () => inMemoryAccessToken;
  const setAccessToken = (token: string | null) => {
    inMemoryAccessToken = token;
  };
  const clearAccessToken = () => {
    inMemoryAccessToken = null;
  };

  const cancelProactiveRefresh = () => {
    if (proactiveTimer) {
      clearTimeout(proactiveTimer);
      proactiveTimer = null;
    }
  };

  const scheduleProactiveRefresh = (accessExpiresAt: string) => {
    cancelProactiveRefresh();

    const expiresAtMs = new Date(accessExpiresAt).getTime();
    const nowMs = Date.now();
    const delayMs = Math.max(0, expiresAtMs - nowMs - 30_000);

    proactiveTimer = setTimeout(() => {
      performTokenRefresh();
    }, delayMs);
  };

  const performTokenRefresh = async (): Promise<RefreshResponse<TUser> | null> => {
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
            'X-Requested-With': options.clientHeader,
          },
        });

        if (!response.ok) {
          cancelProactiveRefresh();
          clearAccessToken();
          options.onAuthFailure?.();
          return null;
        }

        const data: RefreshResponse<TUser> = await response.json();
        setAccessToken(data.accessToken);
        options.onAuthSuccess?.(data);
        scheduleProactiveRefresh(data.accessExpiresAt);
        return data;
      } catch {
        cancelProactiveRefresh();
        clearAccessToken();
        options.onAuthFailure?.();
        return null;
      } finally {
        refreshPromise = null;
      }
    })();

    return refreshPromise;
  };

  const performLogout = async (): Promise<void> => {
    cancelProactiveRefresh();
    clearAccessToken();
    try {
      await fetch(`${getBaseUrl()}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': options.clientHeader,
        },
      });
    } catch {
      // Ignore network error on logout; state is cleared anyway
    } finally {
      options.onAuthFailure?.();
    }
  };

  return {
    getBaseUrl,
    getAccessToken,
    setAccessToken,
    clearAccessToken,
    cancelProactiveRefresh,
    scheduleProactiveRefresh,
    performTokenRefresh,
    performLogout,
    isRefreshing: () => refreshPromise !== null,
  };
}
