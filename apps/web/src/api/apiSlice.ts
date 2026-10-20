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
import {
  type CatalogBatchItem,
  type PaginatedQuizzesResponse,
  type PaginatedResult,
  type KeyCorrectionResult,
  type QuizDerivedState,
  type QuizDetailResponse,
  QuizStatus,
  type QuizSummary,
  Role,
  type StudentQuizDetail,
  type StudentQuizResult,
  type StudentQuizScoreCard,
  type StudentQuizSummary,
  SubGroup,
  type TeacherQuizResults,
} from '@xconnect/contracts';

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

export interface CreateQuizRequest {
  title: string;
  batchId: string;
  subGroup?: SubGroup | null;
  startsAt: string;
  durationMinutes: number;
}

export interface UpdateQuizRequest {
  id: string;
  title?: string;
  batchId?: string;
  subGroup?: SubGroup | null;
  startsAt?: string;
  durationMinutes?: number;
}

export interface ListQuizzesParams {
  status?: QuizStatus;
  derivedState?: QuizDerivedState;
  page?: number;
  pageSize?: number;
}

export interface ReplaceQuestionsRequest {
  id: string;
  questions: Array<{
    text: string;
    options: Array<{
      text: string;
      isCorrect: boolean;
    }>;
  }>;
}

export interface CancelQuizRequest {
  id: string;
  reason?: string;
}

export interface ListCatalogBatchesParams {
  year?: number;
  departmentId?: string;
  clusterId?: string;
  page?: number;
  pageSize?: number;
}

export const apiSlice = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  tagTypes: ['Quiz', 'Catalog', 'Health', 'Auth', 'StudentQuiz', 'QuizResults'],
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

    // Catalog endpoints
    listCatalogBatches: builder.query<
      PaginatedResult<CatalogBatchItem>,
      ListCatalogBatchesParams | void
    >({
      query: (params) => ({
        url: '/catalog/batches',
        params: params || undefined,
      }),
      providesTags: ['Catalog'],
    }),

    // Quiz endpoints
    listQuizzes: builder.query<PaginatedQuizzesResponse, ListQuizzesParams | void>({
      query: (params) => ({
        url: '/quizzes',
        params: params || undefined,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.items.map(({ id }) => ({ type: 'Quiz' as const, id })),
              { type: 'Quiz', id: 'LIST' },
            ]
          : [{ type: 'Quiz', id: 'LIST' }],
    }),
    getQuiz: builder.query<QuizDetailResponse, string>({
      query: (id) => `/quizzes/${id}`,
      providesTags: (_result, _err, id) => [{ type: 'Quiz', id }],
    }),
    createQuizDraft: builder.mutation<QuizSummary, CreateQuizRequest>({
      query: (body) => ({
        url: '/quizzes',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'Quiz', id: 'LIST' }],
    }),
    updateQuiz: builder.mutation<QuizSummary, UpdateQuizRequest>({
      query: ({ id, ...body }) => ({
        url: `/quizzes/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: (_res, _err, { id }) => [
        { type: 'Quiz', id },
        { type: 'Quiz', id: 'LIST' },
      ],
    }),
    deleteQuiz: builder.mutation<{ success: boolean; id: string }, string>({
      query: (id) => ({
        url: `/quizzes/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'Quiz', id: 'LIST' }],
    }),
    replaceQuestions: builder.mutation<
      QuizDetailResponse,
      ReplaceQuestionsRequest
    >({
      query: ({ id, questions }) => ({
        url: `/quizzes/${id}/questions`,
        method: 'PUT',
        body: { questions },
      }),
      invalidatesTags: (_res, _err, { id }) => [
        { type: 'Quiz', id },
        { type: 'Quiz', id: 'LIST' },
      ],
    }),
    publishQuiz: builder.mutation<QuizSummary, string>({
      query: (id) => ({
        url: `/quizzes/${id}/publish`,
        method: 'POST',
      }),
      invalidatesTags: (_res, _err, id) => [
        { type: 'Quiz', id },
        { type: 'Quiz', id: 'LIST' },
      ],
    }),
    cancelQuiz: builder.mutation<QuizSummary, CancelQuizRequest>({
      query: ({ id, reason }) => ({
        url: `/quizzes/${id}/cancel`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: (_res, _err, { id }) => [
        { type: 'Quiz', id },
        { type: 'Quiz', id: 'LIST' },
      ],
    }),

    // Student Quiz Endpoints
    listStudentQuizzes: builder.query<StudentQuizSummary[], void>({
      query: () => '/student/quizzes',
      providesTags: ['StudentQuiz'],
    }),
    getStudentQuiz: builder.query<StudentQuizDetail, string>({
      query: (id) => `/student/quizzes/${id}`,
      providesTags: (_res, _err, id) => [{ type: 'StudentQuiz', id }],
    }),
    startStudentQuiz: builder.mutation<StudentQuizDetail, string>({
      query: (id) => ({
        url: `/student/quizzes/${id}/start`,
        method: 'POST',
      }),
      invalidatesTags: (_res, _err, id) => [
        { type: 'StudentQuiz', id },
        'StudentQuiz',
      ],
    }),
    submitStudentQuiz: builder.mutation<
      StudentQuizResult,
      {
        id: string;
        answers: Array<{ questionId: string; selectedOptionId: string }>;
      }
    >({
      query: ({ id, answers }) => ({
        url: `/student/quizzes/${id}/submit`,
        method: 'POST',
        body: { answers },
      }),
      invalidatesTags: (_res, _err, { id }) => [
        { type: 'StudentQuiz', id },
        'StudentQuiz',
      ],
    }),
    saveStudentAnswer: builder.mutation<
      { success: boolean; savedAt: string },
      { quizId: string; questionId: string; selectedOptionId: string }
    >({
      query: ({ quizId, questionId, selectedOptionId }) => ({
        url: `/student/quizzes/${quizId}/answers`,
        method: 'POST',
        body: { questionId, selectedOptionId },
      }),
    }),
    getStudentQuizResult: builder.query<StudentQuizScoreCard, string>({
      query: (id) => `/student/quizzes/${id}/result`,
      providesTags: (_res, _err, id) => [{ type: 'StudentQuiz', id }],
    }),

    // Teacher Results & Key Correction
    getTeacherQuizResults: builder.query<TeacherQuizResults, string>({
      query: (id) => `/quizzes/${id}/results`,
      providesTags: (_res, _err, id) => [{ type: 'QuizResults', id }],
    }),
    correctKey: builder.mutation<
      KeyCorrectionResult,
      { quizId: string; questionId: string; newOptionId: string }
    >({
      query: ({ quizId, questionId, newOptionId }) => ({
        url: `/quizzes/${quizId}/questions/${questionId}/key`,
        method: 'POST',
        body: { newOptionId },
      }),
      invalidatesTags: (_res, _err, { quizId }) => [
        { type: 'QuizResults', id: quizId },
        { type: 'Quiz', id: quizId },
      ],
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
  useListCatalogBatchesQuery,
  useListQuizzesQuery,
  useGetQuizQuery,
  useCreateQuizDraftMutation,
  useUpdateQuizMutation,
  useDeleteQuizMutation,
  useReplaceQuestionsMutation,
  usePublishQuizMutation,
  useCancelQuizMutation,
  useListStudentQuizzesQuery,
  useGetStudentQuizQuery,
  useStartStudentQuizMutation,
  useSubmitStudentQuizMutation,
  useSaveStudentAnswerMutation,
  useGetStudentQuizResultQuery,
  useGetTeacherQuizResultsQuery,
  useCorrectKeyMutation,
} = apiSlice;
