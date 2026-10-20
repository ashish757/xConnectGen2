import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { Role } from '@xconnect/contracts';

export type AuthStatus = 'unknown' | 'authenticated' | 'unauthenticated';

export interface AuthUser {
  userId: string;
  role: Role;
  mustResetPassword: boolean;
}

export interface AuthState {
  status: AuthStatus;
  accessToken: string | null;
  accessExpiresAt: string | null;
  user: AuthUser | null;
}

const initialState: AuthState = {
  status: 'unknown',
  accessToken: null,
  accessExpiresAt: null,
  user: null,
};

export const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials(
      state,
      action: PayloadAction<{
        accessToken: string;
        accessExpiresAt: string;
        user: AuthUser;
      }>,
    ) {
      state.status = 'authenticated';
      state.accessToken = action.payload.accessToken;
      state.accessExpiresAt = action.payload.accessExpiresAt;
      state.user = action.payload.user;
    },
    clearCredentials(state) {
      state.status = 'unauthenticated';
      state.accessToken = null;
      state.accessExpiresAt = null;
      state.user = null;
    },
    setUnauthenticated(state) {
      state.status = 'unauthenticated';
      state.accessToken = null;
      state.accessExpiresAt = null;
      state.user = null;
    },
  },
});

export const { setCredentials, clearCredentials, setUnauthenticated } =
  authSlice.actions;

export default authSlice.reducer;
