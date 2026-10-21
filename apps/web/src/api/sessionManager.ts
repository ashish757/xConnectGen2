import type { AppDispatch } from '../store/store';
import {
  clearCredentials,
  setCredentials,
  type AuthUser,
} from '../store/authSlice';
import { apiSlice } from './apiSlice';
import {
  createSessionManager,
  type RefreshResponse as BaseRefreshResponse,
} from '@xconnect/api-client';

export type RefreshResponse = BaseRefreshResponse<AuthUser>;

export function getBaseUrl(): string {
  return import.meta.env.VITE_API_URL || 'http://localhost:3000';
}

let currentDispatch: AppDispatch | null = null;

const manager = createSessionManager<AuthUser>({
  getBaseUrl,
  clientHeader: 'xconnect-web',
  onAuthSuccess: (data) => {
    if (currentDispatch) {
      currentDispatch(setCredentials(data));
    }
  },
  onAuthFailure: () => {
    if (currentDispatch) {
      currentDispatch(clearCredentials());
      currentDispatch(apiSlice.util.resetApiState());
    }
  },
});

export function cancelProactiveRefresh(): void {
  manager.cancelProactiveRefresh();
}

export function scheduleProactiveRefresh(
  accessExpiresAt: string,
  dispatch: AppDispatch,
): void {
  currentDispatch = dispatch;
  manager.scheduleProactiveRefresh(accessExpiresAt);
}

export async function performTokenRefresh(
  dispatch: AppDispatch,
): Promise<RefreshResponse | null> {
  currentDispatch = dispatch;
  return manager.performTokenRefresh();
}

export async function performLogout(dispatch: AppDispatch): Promise<void> {
  currentDispatch = dispatch;
  await manager.performLogout();
}
