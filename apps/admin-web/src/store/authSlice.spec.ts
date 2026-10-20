import { describe, it, expect } from 'vitest';
import authReducer, {
  setCredentials,
  clearCredentials,
  setUnauthenticated,
  type AuthState,
} from './authSlice';
import { Role } from '@xconnect/contracts';

describe('Admin AuthSlice', () => {
  const initial: AuthState = {
    status: 'unknown',
    accessToken: null,
    accessExpiresAt: null,
    user: null,
  };

  it('should initialize with status unknown and null credentials', () => {
    expect(authReducer(undefined, { type: '@@INIT' })).toEqual(initial);
  });

  it('should set authenticated credentials', () => {
    const next = authReducer(
      initial,
      setCredentials({
        accessToken: 'admin-jwt-token',
        accessExpiresAt: '2026-10-21T12:00:00Z',
        user: {
          userId: 'admin-123',
          role: Role.SUPER_ADMIN,
          mustResetPassword: false,
        },
      }),
    );

    expect(next.status).toBe('authenticated');
    expect(next.accessToken).toBe('admin-jwt-token');
    expect(next.user?.role).toBe(Role.SUPER_ADMIN);
  });

  it('should clear credentials on clearCredentials', () => {
    const authenticatedState: AuthState = {
      status: 'authenticated',
      accessToken: 'token',
      accessExpiresAt: '2026-10-21T12:00:00Z',
      user: {
        userId: 'admin-123',
        role: Role.SUPER_ADMIN,
        mustResetPassword: false,
      },
    };

    const next = authReducer(authenticatedState, clearCredentials());
    expect(next.status).toBe('unauthenticated');
    expect(next.accessToken).toBeNull();
    expect(next.user).toBeNull();
  });

  it('should set status to unauthenticated', () => {
    const next = authReducer(initial, setUnauthenticated());
    expect(next.status).toBe('unauthenticated');
  });
});
