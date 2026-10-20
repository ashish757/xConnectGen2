import { describe, it, expect } from 'vitest';
import authReducer, {
  setCredentials,
  clearCredentials,
  setUnauthenticated,
  type AuthState,
} from './authSlice';
import { Role } from '@xconnect/contracts';

describe('authSlice', () => {
  const initialState: AuthState = {
    status: 'unknown',
    accessToken: null,
    accessExpiresAt: null,
    user: null,
  };

  it('should return the initial state', () => {
    expect(authReducer(undefined, { type: 'unknown' })).toEqual(initialState);
  });

  it('should handle setCredentials', () => {
    const payload = {
      accessToken: 'test-access-token',
      accessExpiresAt: '2026-10-20T12:00:00.000Z',
      user: {
        userId: 'user-uuid-1',
        role: Role.STUDENT,
        mustResetPassword: true,
      },
    };

    const nextState = authReducer(initialState, setCredentials(payload));
    expect(nextState.status).toBe('authenticated');
    expect(nextState.accessToken).toBe('test-access-token');
    expect(nextState.accessExpiresAt).toBe('2026-10-20T12:00:00.000Z');
    expect(nextState.user).toEqual(payload.user);
  });

  it('should handle clearCredentials', () => {
    const authenticatedState: AuthState = {
      status: 'authenticated',
      accessToken: 'test-token',
      accessExpiresAt: '2026-10-20T12:00:00.000Z',
      user: {
        userId: 'user-uuid-1',
        role: Role.TEACHER,
        mustResetPassword: false,
      },
    };

    const nextState = authReducer(authenticatedState, clearCredentials());
    expect(nextState.status).toBe('unauthenticated');
    expect(nextState.accessToken).toBeNull();
    expect(nextState.accessExpiresAt).toBeNull();
    expect(nextState.user).toBeNull();
  });

  it('should handle setUnauthenticated from unknown status', () => {
    const nextState = authReducer(initialState, setUnauthenticated());
    expect(nextState.status).toBe('unauthenticated');
    expect(nextState.accessToken).toBeNull();
    expect(nextState.user).toBeNull();
  });
});
