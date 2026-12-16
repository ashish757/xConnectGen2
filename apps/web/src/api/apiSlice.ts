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
  AttendanceRecordStatus,
  AttendanceState,
  type TeacherResponse,
  type TeacherLectureItem,
  type LectureRosterResponse,
  type AttendanceSessionResponse,
  type ReportPerLectureResponse,
  type ReportBatchSubjectResponse,
  type ReportShortageResponse,
  type ReportUnmarkedLecturesResponse,
  type ReportLateMarkedLecturesResponse,
  type StudentAttendanceSummaryResponse,
  type StudentAttendanceCalendarResponse,
  type StudentAttendanceListResponse,
  type StudentTimetableWeekResponse,
  type StudentAttendanceSummarySubjectItem,
  type StudentAttendanceCalendarDayItem,
  type StudentAttendanceListItem,
  type StudentTimetableWeekLectureItem,
  type StudentResponse,
  type BankQuestionDetail,
  type PaginatedBankQuestionsResponse,
  type CatalogSubjectItem,
} from '@xconnect/contracts';

export {
  AttendanceRecordStatus,
  AttendanceState,
  type StudentAttendanceSummarySubjectItem,
  type StudentAttendanceCalendarDayItem,
  type StudentAttendanceListItem,
  type StudentTimetableWeekLectureItem,
};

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
  batchId?: string;
  subGroup?: SubGroup | null;
  startsAt?: string;
  durationMinutes?: number;
  lectureId?: string | null;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  showImmediateResult?: boolean;
}

export interface UpdateQuizRequest {
  id: string;
  title?: string;
  batchId?: string;
  subGroup?: SubGroup | null;
  startsAt?: string;
  durationMinutes?: number;
  lectureId?: string | null;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  showImmediateResult?: boolean;
}

export interface ScheduleQuizRequest {
  id: string;
  startsAt: string;
  durationMinutes: number;
}

export interface TeacherLecturesRangeParams {
  fromDate: string;
  toDate: string;
}

export interface MarkAttendanceRequest {
  lectureId: string;
  records: Array<{
    studentId: string;
    status: AttendanceRecordStatus;
  }>;
}

export interface EditAttendanceRequest {
  lectureId: string;
  expectedVersion: number;
  changes: Array<{
    studentId: string;
    status: AttendanceRecordStatus;
    reason?: string;
  }>;
  reason?: string;
}

export interface TeacherReportFilterParams {
  startDate?: string;
  endDate?: string;
  batchId?: string;
  subjectCode?: string;
  page?: number;
  pageSize?: number;
}

export interface StudentAttendanceSummaryParams {
  startDate?: string;
  endDate?: string;
  semester?: string;
}

export interface StudentAttendanceCalendarParams {
  month: string;
}

export interface StudentAttendanceRecordsParams {
  startDate?: string;
  endDate?: string;
  subjectCode?: string;
  page?: number;
  pageSize?: number;
}

export interface StudentTimetableParams {
  weekStart?: string;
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
  branchId?: string;
  clusterId?: string;
  page?: number;
  pageSize?: number;
}

export const apiSlice = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  tagTypes: [
    'Quiz',
    'Catalog',
    'Health',
    'Auth',
    'StudentQuiz',
    'QuizResults',
    'TeacherLectures',
    'TeacherRoster',
    'TeacherReports',
    'StudentAttendance',
    'StudentTimetable',
    'TeacherProfile',
    'StudentProfile',
    'BankQuestion',
    'BankSubject',
  ],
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
    scheduleQuiz: builder.mutation<QuizSummary, ScheduleQuizRequest>({
      query: ({ id, ...body }) => ({
        url: `/quizzes/${id}/schedule`,
        method: 'POST',
        body,
      }),
      invalidatesTags: (_res, _err, { id }) => [
        { type: 'Quiz', id },
        { type: 'Quiz', id: 'LIST' },
      ],
    }),
    unscheduleQuiz: builder.mutation<QuizSummary, string>({
      query: (id) => ({
        url: `/quizzes/${id}/unschedule`,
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

    // Quiz Questions from Bank & Reordering / Removal
    addQuestionsFromBankToQuiz: builder.mutation<
      QuizDetailResponse,
      { quizId: string; bankQuestionIds: string[] }
    >({
      query: ({ quizId, bankQuestionIds }) => ({
        url: `/quizzes/${quizId}/questions/from-bank`,
        method: 'POST',
        body: { bankQuestionIds },
      }),
      invalidatesTags: (_res, _err, { quizId }) => [
        { type: 'Quiz', id: quizId },
        { type: 'Quiz', id: 'LIST' },
      ],
    }),
    removeQuizQuestion: builder.mutation<
      QuizDetailResponse,
      { quizId: string; questionId: string }
    >({
      query: ({ quizId, questionId }) => ({
        url: `/quizzes/${quizId}/questions/${questionId}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_res, _err, { quizId }) => [
        { type: 'Quiz', id: quizId },
        { type: 'Quiz', id: 'LIST' },
      ],
    }),
    reorderQuizQuestions: builder.mutation<
      QuizDetailResponse,
      { quizId: string; questionIds: string[] }
    >({
      query: ({ quizId, questionIds }) => ({
        url: `/quizzes/${quizId}/questions/reorder`,
        method: 'POST',
        body: { questionIds },
      }),
      invalidatesTags: (_res, _err, { quizId }) => [
        { type: 'Quiz', id: quizId },
        { type: 'Quiz', id: 'LIST' },
      ],
    }),
    addDirectQuestionToQuiz: builder.mutation<
      QuizDetailResponse,
      {
        quizId: string;
        text: string;
        imageUrl?: string | null;
        options: Array<{ text: string; imageUrl?: string | null; isCorrect: boolean }>;
      }
    >({
      query: ({ quizId, ...body }) => ({
        url: `/quizzes/${quizId}/questions`,
        method: 'POST',
        body,
      }),
      invalidatesTags: (_res, _err, { quizId }) => [
        { type: 'Quiz', id: quizId },
        { type: 'Quiz', id: 'LIST' },
      ],
    }),
    updateDirectQuestionInQuiz: builder.mutation<
      QuizDetailResponse,
      {
        quizId: string;
        questionId: string;
        text?: string;
        imageUrl?: string | null;
        options?: Array<{ text: string; imageUrl?: string | null; isCorrect: boolean }>;
      }
    >({
      query: ({ quizId, questionId, ...body }) => ({
        url: `/quizzes/${quizId}/questions/${questionId}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: (_res, _err, { quizId }) => [
        { type: 'Quiz', id: quizId },
        { type: 'Quiz', id: 'LIST' },
      ],
    }),
    uploadQuizImage: builder.mutation<
      { url: string },
      FormData | { dataUrl?: string; image?: string; filename?: string }
    >({
      query: (body) => ({
        url: '/upload/image',
        method: 'POST',
        body,
      }),
    }),

    // Question Bank Endpoints
    listBankQuestions: builder.query<
      PaginatedBankQuestionsResponse,
      {
        subjectCode?: string;
        unit?: number;
        units?: number[];
        difficulty?: string;
        search?: string;
        onlyMine?: boolean;
        page?: number;
        pageSize?: number;
      } | void
    >({
      query: (params) => {
        const queryParams: Record<string, any> = {};
        if (params) {
          if (params.subjectCode) queryParams.subjectCode = params.subjectCode;
          if (params.unit) queryParams.unit = params.unit;
          if (params.units && params.units.length > 0) queryParams.units = params.units.join(',');
          if (params.difficulty) queryParams.difficulty = params.difficulty;
          if (params.search) queryParams.search = params.search;
          if (params.onlyMine !== undefined) queryParams.onlyMine = params.onlyMine;
          if (params.page) queryParams.page = params.page;
          if (params.pageSize) queryParams.pageSize = params.pageSize;
        }
        return {
          url: '/question-bank',
          params: queryParams,
        };
      },
      providesTags: (result) =>
        result
          ? [
              ...result.items.map(({ id }) => ({ type: 'BankQuestion' as const, id })),
              { type: 'BankQuestion', id: 'LIST' },
            ]
          : [{ type: 'BankQuestion', id: 'LIST' }],
    }),
    getBankQuestion: builder.query<BankQuestionDetail, string>({
      query: (id) => `/question-bank/${id}`,
      providesTags: (_res, _err, id) => [{ type: 'BankQuestion', id }],
    }),
    listBankSubjects: builder.query<CatalogSubjectItem[], void>({
      query: () => '/question-bank/subjects',
      transformResponse: (
        response: { items?: CatalogSubjectItem[] } | CatalogSubjectItem[] | null | undefined,
      ) => {
        if (!response) return [];
        if (Array.isArray(response)) return response;
        return response.items || [];
      },
      providesTags: ['BankSubject'],
    }),
    getBankDifficultyCounts: builder.query<
      { subjectCode: string; EASY: number; MEDIUM: number; HARD: number; total: number },
      string
    >({
      query: (subjectCode) => ({
        url: '/question-bank/counts',
        params: { subjectCode },
      }),
      providesTags: [{ type: 'BankQuestion', id: 'LIST' }],
    }),
    sampleBankQuestions: builder.mutation<
      BankQuestionDetail[],
      {
        subjectCode: string;
        easyCount: number;
        mediumCount: number;
        hardCount: number;
        excludeIds?: string[];
      }
    >({
      query: (body) => ({
        url: '/question-bank/sample',
        method: 'POST',
        body,
      }),
    }),
    createBankQuestion: builder.mutation<
      BankQuestionDetail,
      {
        text: string;
        imageUrl?: string | null;
        subjectCode: string;
        unit: number;
        difficulty: string;
        isPrivate?: boolean;
        options: { text: string; imageUrl?: string | null; isCorrect: boolean }[];
      }
    >({
      query: (body) => ({
        url: '/question-bank',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'BankQuestion', id: 'LIST' }],
    }),
    updateBankQuestion: builder.mutation<
      BankQuestionDetail,
      {
        id: string;
        text?: string;
        imageUrl?: string | null;
        subjectCode?: string;
        unit?: number;
        difficulty?: string;
        isPrivate?: boolean;
        options?: { text: string; imageUrl?: string | null; isCorrect: boolean }[];
      }
    >({
      query: ({ id, ...body }) => ({
        url: `/question-bank/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: (_res, _err, { id }) => [
        { type: 'BankQuestion', id },
        { type: 'BankQuestion', id: 'LIST' },
      ],
    }),
    deleteBankQuestion: builder.mutation<{ success: boolean; id: string }, string>({
      query: (id) => ({
        url: `/question-bank/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'BankQuestion', id: 'LIST' }],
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

    // Student Attendance & Timetable Endpoints
    getStudentAttendanceSummary: builder.query<
      StudentAttendanceSummaryResponse,
      StudentAttendanceSummaryParams | void
    >({
      query: (params) => ({
        url: '/me/attendance/summary',
        params: params || {},
      }),
      providesTags: ['StudentAttendance'],
    }),
    getStudentAttendanceCalendar: builder.query<
      StudentAttendanceCalendarResponse,
      StudentAttendanceCalendarParams
    >({
      query: ({ month }) => ({
        url: '/me/attendance/calendar',
        params: { month },
      }),
      providesTags: ['StudentAttendance'],
    }),
    getStudentAttendanceRecords: builder.query<
      StudentAttendanceListResponse,
      StudentAttendanceRecordsParams | void
    >({
      query: (params) => ({
        url: '/me/attendance/records',
        params: params || {},
      }),
      providesTags: ['StudentAttendance'],
    }),
    getStudentTimetable: builder.query<
      StudentTimetableWeekResponse,
      StudentTimetableParams | void
    >({
      query: (params) => ({
        url: '/me/timetable',
        params: params || {},
      }),
      providesTags: ['StudentTimetable'],
    }),

    // Teacher Results & Key Correction
    getTeacherQuizResults: builder.query<TeacherQuizResults, string>({
      query: (id) => `/quizzes/${id}/results`,
      providesTags: (_res, _err, id) => [{ type: 'QuizResults', id }],
    }),
    reschedulePastQuiz: builder.mutation<
      QuizSummary,
      {
        sourceQuizId: string;
        title?: string;
        startsAt: string;
        durationMinutes: number;
        lectureId?: string | null;
        eligibleStudentIds: string[];
      }
    >({
      query: ({ sourceQuizId, ...body }) => ({
        url: `/quizzes/${sourceQuizId}/reschedule`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Quiz'],
    }),
    updateQuizNormalization: builder.mutation<
      QuizSummary,
      { quizId: string; normalizedMaxMarks: number | null }
    >({
      query: ({ quizId, normalizedMaxMarks }) => ({
        url: `/quizzes/${quizId}/normalization`,
        method: 'PATCH',
        body: { normalizedMaxMarks },
      }),
      invalidatesTags: (_res, _err, { quizId }) => [
        { type: 'QuizResults', id: quizId },
        { type: 'Quiz', id: quizId },
      ],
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

    // Teacher Profile
    getTeacherProfile: builder.query<TeacherResponse, void>({
      query: () => '/teacher/profile',
      providesTags: ['TeacherProfile'],
    }),

    // Student Profile
    getStudentProfile: builder.query<StudentResponse, void>({
      query: () => '/student/profile',
      providesTags: ['StudentProfile'],
    }),

    // Teacher Lectures & Attendance
    getTeacherLecturesToday: builder.query<TeacherLectureItem[], void>({
      query: () => '/teacher/lectures/today',
      providesTags: ['TeacherLectures'],
    }),
    getTeacherLecturesPending: builder.query<TeacherLectureItem[], void>({
      query: () => '/teacher/lectures/pending',
      providesTags: ['TeacherLectures'],
    }),
    getTeacherLecturesRange: builder.query<
      TeacherLectureItem[],
      TeacherLecturesRangeParams
    >({
      query: (params) => ({
        url: '/teacher/lectures/range',
        params,
      }),
      providesTags: ['TeacherLectures'],
    }),
    getTeacherLectureRoster: builder.query<LectureRosterResponse, string>({
      query: (lectureId) => `/teacher/lectures/${lectureId}/roster`,
      providesTags: (_res, _err, id) => [{ type: 'TeacherRoster', id }],
    }),
    markTeacherAttendance: builder.mutation<
      AttendanceSessionResponse,
      MarkAttendanceRequest
    >({
      query: ({ lectureId, records }) => ({
        url: `/teacher/attendance/${lectureId}`,
        method: 'POST',
        body: { records },
      }),
      invalidatesTags: (_res, _err, { lectureId }) => [
        { type: 'TeacherRoster', id: lectureId },
        'TeacherLectures',
        'TeacherReports',
        'QuizResults',
      ],
    }),
    editTeacherAttendance: builder.mutation<
      AttendanceSessionResponse,
      EditAttendanceRequest
    >({
      query: ({ lectureId, expectedVersion, changes, reason }) => ({
        url: `/teacher/attendance/${lectureId}`,
        method: 'PUT',
        body: { expectedVersion, changes, reason },
      }),
      invalidatesTags: (_res, _err, { lectureId }) => [
        { type: 'TeacherRoster', id: lectureId },
        'TeacherLectures',
        'TeacherReports',
        'QuizResults',
      ],
    }),

    // Teacher Reports
    getTeacherReportLectures: builder.query<
      ReportPerLectureResponse,
      TeacherReportFilterParams | void
    >({
      query: (params) => ({
        url: '/teacher/reports/lectures',
        params: params || {},
      }),
      providesTags: ['TeacherReports'],
    }),
    getTeacherReportBatches: builder.query<
      ReportBatchSubjectResponse,
      TeacherReportFilterParams | void
    >({
      query: (params) => ({
        url: '/teacher/reports/batches',
        params: params || {},
      }),
      providesTags: ['TeacherReports'],
    }),
    getTeacherReportShortage: builder.query<
      ReportShortageResponse,
      TeacherReportFilterParams | void
    >({
      query: (params) => ({
        url: '/teacher/reports/shortage',
        params: params || {},
      }),
      providesTags: ['TeacherReports'],
    }),
    getTeacherReportUnmarked: builder.query<
      ReportUnmarkedLecturesResponse,
      TeacherReportFilterParams | void
    >({
      query: (params) => ({
        url: '/teacher/reports/unmarked',
        params: params || {},
      }),
      providesTags: ['TeacherReports'],
    }),
    getTeacherReportLateMarked: builder.query<
      ReportLateMarkedLecturesResponse,
      TeacherReportFilterParams | void
    >({
      query: (params) => ({
        url: '/teacher/reports/late-marked',
        params: params || {},
      }),
      providesTags: ['TeacherReports'],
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
  useScheduleQuizMutation,
  useUnscheduleQuizMutation,
  useCancelQuizMutation,
  useListStudentQuizzesQuery,
  useGetStudentQuizQuery,
  useStartStudentQuizMutation,
  useSubmitStudentQuizMutation,
  useSaveStudentAnswerMutation,
  useGetStudentQuizResultQuery,
  useGetTeacherQuizResultsQuery,
  useCorrectKeyMutation,
  useGetTeacherLecturesTodayQuery,
  useGetTeacherLecturesPendingQuery,
  useGetTeacherLecturesRangeQuery,
  useGetTeacherLectureRosterQuery,
  useMarkTeacherAttendanceMutation,
  useEditTeacherAttendanceMutation,
  useGetTeacherReportLecturesQuery,
  useGetTeacherReportBatchesQuery,
  useGetTeacherReportShortageQuery,
  useGetTeacherReportUnmarkedQuery,
  useGetTeacherReportLateMarkedQuery,
  useGetStudentAttendanceSummaryQuery,
  useGetStudentAttendanceCalendarQuery,
  useGetStudentAttendanceRecordsQuery,
  useGetStudentTimetableQuery,
  useGetTeacherProfileQuery,
  useGetStudentProfileQuery,
  useAddQuestionsFromBankToQuizMutation,
  useAddDirectQuestionToQuizMutation,
  useUpdateDirectQuestionInQuizMutation,
  useUploadQuizImageMutation,
  useRemoveQuizQuestionMutation,
  useReorderQuizQuestionsMutation,
  useListBankQuestionsQuery,
  useGetBankQuestionQuery,
  useListBankSubjectsQuery,
  useCreateBankQuestionMutation,
  useUpdateBankQuestionMutation,
  useDeleteBankQuestionMutation,
  useGetBankDifficultyCountsQuery,
  useSampleBankQuestionsMutation,
  useUpdateQuizNormalizationMutation,
  useReschedulePastQuizMutation,
} = apiSlice;
