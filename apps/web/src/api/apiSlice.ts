import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import type { RootState } from '../store/store';
import { clearCredentials, setCredentials } from '../store/authSlice';
import { performTokenRefresh } from './sessionManager';
import { navigateToLogin } from './navigationHelper';
import { Role } from '@xconnect/contracts';

export interface ServiceHealth {
  service?: string;
  status: string;
  timestamp?: string;
}

export interface HealthApiResponse {
  status: string;
  services: {
    'auth-service'?: ServiceHealth;
    'user-service'?: ServiceHealth;
    'quiz-service'?: ServiceHealth;
    [key: string]: ServiceHealth | undefined;
  };
}

export interface LoginRequest {
  identifier: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  accessExpiresAt: string;
  user: {
    userId: string;
    role: Role;
    mustResetPassword: boolean;
  };
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface ForgotPasswordRequest {
  identifier: string;
}

export interface ForgotPasswordResponse {
  message: string;
}

export interface ResetPasswordRequest {
  identifier: string;
  otp: string;
  newPassword: string;
}

const rawBaseQuery = fetchBaseQuery({
  baseUrl: import.meta.env.VITE_API_URL || 'http://localhost:3000',
  credentials: 'include',
  prepareHeaders: (headers, { getState }) => {
    const token = (getState() as RootState)?.auth?.accessToken;
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    headers.set('X-Requested-With', 'xconnect-web');
    return headers;
  },
});

export const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const url = typeof args === 'string' ? args : args.url;
  const isAuthRequest = url.startsWith('/auth/') || url === '/auth';

  // Proactive refresh: if non-auth request and token expires within 30 seconds
  if (!isAuthRequest) {
    const state = api.getState() as RootState;
    if (state?.auth?.status === 'authenticated' && state?.auth?.accessExpiresAt) {
      const expiresAtMs = new Date(state.auth.accessExpiresAt).getTime();
      if (expiresAtMs - Date.now() <= 30_000) {
        await performTokenRefresh(api.dispatch);
      }
    }
  }

  let result = await rawBaseQuery(args, api, extraOptions);

  // Treat 503 Service Unavailable from the gateway as successful data for health
  if (result.error && result.error.status === 503 && result.error.data) {
    return { data: result.error.data };
  }

  // Handle 401 Unauthorized for non-auth requests
  if (result.error && result.error.status === 401 && !isAuthRequest) {
    // Concurrent 401s must share a single in-flight refresh request (single-flight),
    // because the backend treats a reused refresh token as theft and revokes the session.
    const refreshResult = await performTokenRefresh(api.dispatch);
    if (refreshResult) {
      // Retry the original request once
      result = await rawBaseQuery(args, api, extraOptions);
    } else {
      // If the refresh fails, clear the session and send the user to /login
      api.dispatch(clearCredentials());
      api.dispatch(apiSlice.util.resetApiState());
      navigateToLogin();
    }
  }

  return result;
};

export const apiSlice = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  endpoints: (builder) => ({
    getHealth: builder.query<HealthApiResponse, void>({
      query: () => '/health',
    }),
    login: builder.mutation<LoginResponse, LoginRequest>({
      query: (body) => ({
        url: '/auth/login',
        method: 'POST',
        body,
      }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(setCredentials(data));
        } catch {
          // Handled in component
        }
      },
    }),
    changePassword: builder.mutation<void, ChangePasswordRequest>({
      query: (body) => ({
        url: '/auth/change-password',
        method: 'POST',
        body,
      }),
    }),
    forgotPassword: builder.mutation<ForgotPasswordResponse, ForgotPasswordRequest>({
      query: (body) => ({
        url: '/auth/forgot-password',
        method: 'POST',
        body,
      }),
    }),
    resetPassword: builder.mutation<void, ResetPasswordRequest>({
      query: (body) => ({
        url: '/auth/reset-password',
        method: 'POST',
        body,
      }),
    }),
    getMe: builder.query<{ userId: string; role: Role; scope: string }, void>({
      query: () => '/auth/me',
    }),
  }),
});

export const {
  useGetHealthQuery,
  useLoginMutation,
  useChangePasswordMutation,
  useForgotPasswordMutation,
  useResetPasswordMutation,
  useGetMeQuery,
} = apiSlice;
