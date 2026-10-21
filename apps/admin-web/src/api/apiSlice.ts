import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import type { RootState } from '../store/store';
import { clearCredentials } from '../store/authSlice';
import { performTokenRefresh } from './sessionManager';
import { navigateToLogin } from './navigationHelper';
import {
  type DepartmentResponse,
  type ClusterResponse,
  type BatchResponse,
  type TeacherResponse,
  type CreateTeacherResponse,
  type ResetTeacherCredentialsResponse,
  type StudentResponse,
  type ImportJobResponse,
  type ImportRowResponse,
  type RetrieveImportCredentialsResponse,
  type AuditEntryItem,
  type ListAuditEntriesResponse,
  type PaginatedResult,
  type PaginatedQuizzesResponse,
  type QuizDetailResponse,
  type TeacherQuizResults,
  Role,
  type BatchStatus,
  type UserStatus,
  type SubGroup,
  type ImportJobType,
  type ImportJobStatus,
  type ImportRowStatus,
} from '@xconnect/contracts';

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

const rawBaseQuery = fetchBaseQuery({
  baseUrl:
    import.meta.env.VITE_ADMIN_GATEWAY_URL ||
    import.meta.env.VITE_API_URL ||
    'http://localhost:3100',
  credentials: 'include',
  prepareHeaders: (headers, { getState }) => {
    const token = (getState() as RootState)?.auth?.accessToken;
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    headers.set('X-Requested-With', 'xconnect-admin');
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

  if (result.error && result.error.status === 401 && !isAuthRequest) {
    const refreshResult = await performTokenRefresh(api.dispatch);
    if (refreshResult) {
      result = await rawBaseQuery(args, api, extraOptions);
    } else {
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
  tagTypes: [
    'AdminAuth',
    'Departments',
    'Clusters',
    'Batches',
    'Teachers',
    'Students',
    'Imports',
    'ImportRows',
    'Audit',
    'Quizzes',
  ],
  endpoints: (builder) => ({
    // Auth
    login: builder.mutation<LoginResponse, LoginRequest>({
      query: (credentials) => ({
        url: '/auth/login',
        method: 'POST',
        body: credentials,
      }),
      invalidatesTags: ['AdminAuth'],
    }),
    logout: builder.mutation<void, void>({
      query: () => ({
        url: '/auth/logout',
        method: 'POST',
      }),
      invalidatesTags: ['AdminAuth'],
    }),
    changePassword: builder.mutation<void, ChangePasswordRequest>({
      query: (body) => ({
        url: '/auth/change-password',
        method: 'POST',
        body,
      }),
    }),
    getMe: builder.query<{ userId: string; role: Role; scope: string }, void>({
      query: () => '/auth/me',
      providesTags: ['AdminAuth'],
    }),

    // Departments
    getDepartments: builder.query<
      PaginatedResult<DepartmentResponse>,
      { search?: string; page?: number; pageSize?: number } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.search) searchParams.append('search', params.search);
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/departments${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['Departments'],
    }),
    createDepartment: builder.mutation<
      DepartmentResponse,
      { name: string; code: string }
    >({
      query: (body) => ({
        url: '/admin/departments',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Departments'],
    }),
    updateDepartment: builder.mutation<
      DepartmentResponse,
      { id: string; name?: string; code?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/admin/departments/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Departments'],
    }),

    // Clusters
    getClusters: builder.query<
      PaginatedResult<ClusterResponse>,
      { year?: number; page?: number; pageSize?: number } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.year) searchParams.append('year', params.year.toString());
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/clusters${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['Clusters'],
    }),
    createCluster: builder.mutation<
      ClusterResponse,
      { year: number; name: string }
    >({
      query: (body) => ({
        url: '/admin/clusters',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Clusters'],
    }),
    updateCluster: builder.mutation<
      ClusterResponse,
      { id: string; year?: number; name?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/admin/clusters/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Clusters'],
    }),

    // Batches
    getBatches: builder.query<
      PaginatedResult<BatchResponse>,
      {
        year?: number;
        clusterId?: string;
        departmentId?: string;
        status?: BatchStatus;
        page?: number;
        pageSize?: number;
      } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.year) searchParams.append('year', params.year.toString());
        if (params?.clusterId) searchParams.append('clusterId', params.clusterId);
        if (params?.departmentId) searchParams.append('departmentId', params.departmentId);
        if (params?.status) searchParams.append('status', params.status);
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/batches${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['Batches'],
    }),
    createBatch: builder.mutation<
      BatchResponse,
      {
        code: string;
        year: number;
        clusterId: string;
        departmentId: string;
        batchGroup?: string | null;
        status?: BatchStatus;
      }
    >({
      query: (body) => ({
        url: '/admin/batches',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Batches'],
    }),
    updateBatch: builder.mutation<
      BatchResponse,
      {
        id: string;
        code?: string;
        year?: number;
        clusterId?: string;
        departmentId?: string;
        batchGroup?: string | null;
        status?: BatchStatus;
      }
    >({
      query: ({ id, ...body }) => ({
        url: `/admin/batches/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Batches'],
    }),
    setBatchStatus: builder.mutation<
      BatchResponse,
      { id: string; status: BatchStatus }
    >({
      query: ({ id, status }) => ({
        url: `/admin/batches/${id}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['Batches'],
    }),

    // Teachers
    getTeachers: builder.query<
      PaginatedResult<TeacherResponse>,
      {
        status?: UserStatus;
        provisioningStatus?: string;
        search?: string;
        page?: number;
        pageSize?: number;
      } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.status) searchParams.append('status', params.status);
        if (params?.provisioningStatus) searchParams.append('provisioningStatus', params.provisioningStatus);
        if (params?.search) searchParams.append('search', params.search);
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/teachers${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['Teachers'],
    }),
    createTeacher: builder.mutation<
      CreateTeacherResponse,
      {
        name: string;
        email: string;
        employeeId?: string | null;
        phone?: string | null;
        status?: UserStatus;
        temporaryPassword?: string;
      }
    >({
      query: (body) => ({
        url: '/admin/teachers',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Teachers'],
    }),
    updateTeacher: builder.mutation<
      TeacherResponse,
      {
        id: string;
        name?: string;
        email?: string;
        employeeId?: string | null;
        phone?: string | null;
        status?: UserStatus;
      }
    >({
      query: ({ id, ...body }) => ({
        url: `/admin/teachers/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Teachers'],
    }),
    setTeacherStatus: builder.mutation<
      TeacherResponse,
      { id: string; status: UserStatus }
    >({
      query: ({ id, status }) => ({
        url: `/admin/teachers/${id}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['Teachers'],
    }),
    provisionTeacher: builder.mutation<TeacherResponse, { id: string }>({
      query: ({ id }) => ({
        url: `/admin/teachers/${id}/provision`,
        method: 'POST',
      }),
      invalidatesTags: ['Teachers'],
    }),
    resetTeacherCredentials: builder.mutation<
      ResetTeacherCredentialsResponse,
      { id: string }
    >({
      query: ({ id }) => ({
        url: `/admin/teachers/${id}/reset-credentials`,
        method: 'POST',
      }),
      invalidatesTags: ['Teachers'],
    }),

    // Students
    getStudents: builder.query<
      PaginatedResult<StudentResponse>,
      {
        batchId?: string;
        subGroup?: SubGroup;
        status?: UserStatus;
        provisioningStatus?: string;
        search?: string;
        page?: number;
        pageSize?: number;
      } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.batchId) searchParams.append('batchId', params.batchId);
        if (params?.subGroup) searchParams.append('subGroup', params.subGroup);
        if (params?.status) searchParams.append('status', params.status);
        if (params?.provisioningStatus) searchParams.append('provisioningStatus', params.provisioningStatus);
        if (params?.search) searchParams.append('search', params.search);
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/students${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['Students'],
    }),
    createStudent: builder.mutation<
      StudentResponse,
      {
        admissionNumber: string;
        name: string;
        phone: string;
        collegeEmail: string;
        batchId: string;
        subGroup?: SubGroup | null;
        status?: UserStatus;
      }
    >({
      query: (body) => ({
        url: '/admin/students',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Students'],
    }),
    updateStudent: builder.mutation<
      StudentResponse,
      {
        id: string;
        admissionNumber?: string;
        name?: string;
        phone?: string;
        collegeEmail?: string;
        batchId?: string;
        subGroup?: SubGroup | null;
        status?: UserStatus;
      }
    >({
      query: ({ id, ...body }) => ({
        url: `/admin/students/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Students'],
    }),
    setStudentStatus: builder.mutation<
      StudentResponse,
      { id: string; status: UserStatus }
    >({
      query: ({ id, status }) => ({
        url: `/admin/students/${id}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['Students'],
    }),
    provisionStudent: builder.mutation<StudentResponse, { id: string }>({
      query: ({ id }) => ({
        url: `/admin/students/${id}/provision`,
        method: 'POST',
      }),
      invalidatesTags: ['Students'],
    }),
    resetStudentCredentials: builder.mutation<
      StudentResponse,
      { id: string }
    >({
      query: ({ id }) => ({
        url: `/admin/students/${id}/reset-credentials`,
        method: 'POST',
      }),
      invalidatesTags: ['Students'],
    }),

    // Bulk Imports
    stageImport: builder.mutation<
      ImportJobResponse,
      { type: 'students' | 'teachers'; file: File }
    >({
      query: ({ type, file }) => {
        const formData = new FormData();
        formData.append('file', file);
        return {
          url: `/admin/imports/${type}`,
          method: 'POST',
          body: formData,
        };
      },
      invalidatesTags: ['Imports'],
    }),
    getImportJobs: builder.query<
      PaginatedResult<ImportJobResponse>,
      { type?: ImportJobType; status?: ImportJobStatus; page?: number; pageSize?: number } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.type) searchParams.append('type', params.type);
        if (params?.status) searchParams.append('status', params.status);
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/imports${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['Imports'],
    }),
    getImportJob: builder.query<ImportJobResponse, string>({
      query: (id) => `/admin/imports/${id}`,
      providesTags: (_res, _err, id) => [{ type: 'Imports', id }],
    }),
    getImportRows: builder.query<
      PaginatedResult<ImportRowResponse>,
      { jobId: string; status?: ImportRowStatus; page?: number; pageSize?: number }
    >({
      query: ({ jobId, status, page, pageSize }) => {
        const searchParams = new URLSearchParams();
        if (status) searchParams.append('status', status);
        if (page) searchParams.append('page', page.toString());
        if (pageSize) searchParams.append('pageSize', pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/imports/${jobId}/rows${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['ImportRows'],
    }),
    updateImportRow: builder.mutation<
      ImportRowResponse,
      { jobId: string; rowId: string; fields: Record<string, unknown> }
    >({
      query: ({ jobId, rowId, fields }) => ({
        url: `/admin/imports/${jobId}/rows/${rowId}`,
        method: 'PATCH',
        body: { fields },
      }),
      invalidatesTags: ['ImportRows', 'Imports'],
    }),
    removeImportRow: builder.mutation<
      ImportRowResponse,
      { jobId: string; rowId: string }
    >({
      query: ({ jobId, rowId }) => ({
        url: `/admin/imports/${jobId}/rows/${rowId}/remove`,
        method: 'POST',
      }),
      invalidatesTags: ['ImportRows', 'Imports'],
    }),
    commitImport: builder.mutation<
      ImportJobResponse,
      { jobId: string; skipErrorRows?: boolean }
    >({
      query: ({ jobId, skipErrorRows }) => ({
        url: `/admin/imports/${jobId}/commit`,
        method: 'POST',
        body: { skipErrorRows: Boolean(skipErrorRows) },
      }),
      invalidatesTags: ['Imports', 'ImportRows', 'Students', 'Teachers'],
    }),
    cancelImport: builder.mutation<ImportJobResponse, { jobId: string }>({
      query: ({ jobId }) => ({
        url: `/admin/imports/${jobId}/cancel`,
        method: 'POST',
      }),
      invalidatesTags: ['Imports', 'ImportRows'],
    }),
    retrieveImportCredentials: builder.mutation<
      RetrieveImportCredentialsResponse,
      { jobId: string }
    >({
      query: ({ jobId }) => ({
        url: `/admin/imports/${jobId}/credentials/retrieve`,
        method: 'POST',
      }),
      invalidatesTags: ['Imports'],
    }),

    // Audit Logs
    getAuditLogs: builder.query<
      ListAuditEntriesResponse,
      {
        actorId?: string;
        entityType?: string;
        entityId?: string;
        action?: string;
        from?: string;
        to?: string;
        page?: number;
        pageSize?: number;
      } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.actorId) searchParams.append('actorId', params.actorId);
        if (params?.entityType) searchParams.append('entityType', params.entityType);
        if (params?.entityId) searchParams.append('entityId', params.entityId);
        if (params?.action) searchParams.append('action', params.action);
        if (params?.from) searchParams.append('from', params.from);
        if (params?.to) searchParams.append('to', params.to);
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/audit${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['Audit'],
    }),
    getAuditEntry: builder.query<AuditEntryItem, string>({
      query: (id) => `/admin/audit/${id}`,
      providesTags: ['Audit'],
    }),

    // Academic Audit Logs
    getAcademicAuditLogs: builder.query<
      ListAuditEntriesResponse,
      {
        actorId?: string;
        entityType?: string;
        entityId?: string;
        action?: string;
        from?: string;
        to?: string;
        page?: number;
        pageSize?: number;
      } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.actorId) searchParams.append('actorId', params.actorId);
        if (params?.entityType) searchParams.append('entityType', params.entityType);
        if (params?.entityId) searchParams.append('entityId', params.entityId);
        if (params?.action) searchParams.append('action', params.action);
        if (params?.from) searchParams.append('from', params.from);
        if (params?.to) searchParams.append('to', params.to);
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/academic-audit${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['Audit'],
    }),
    getAcademicAuditEntry: builder.query<AuditEntryItem, string>({
      query: (id) => `/admin/academic-audit/${id}`,
      providesTags: ['Audit'],
    }),

    // Quizzes (Super Admin Read-Only Oversight)
    getAdminQuizzes: builder.query<
      PaginatedQuizzesResponse,
      {
        page?: number;
        pageSize?: number;
        status?: string;
      } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        if (params?.status) searchParams.append('status', params.status);
        const qs = searchParams.toString();
        return `/admin/quizzes${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['Quizzes'],
    }),
    getAdminQuiz: builder.query<QuizDetailResponse, string>({
      query: (id) => `/admin/quizzes/${id}`,
      providesTags: (_result, _error, id) => [{ type: 'Quizzes', id }],
    }),
    getAdminQuizResults: builder.query<TeacherQuizResults, string>({
      query: (id) => `/admin/quizzes/${id}/results`,
      providesTags: (_result, _error, id) => [{ type: 'Quizzes', id: `${id}-results` }],
    }),
  }),
});

export const {
  useLoginMutation,
  useLogoutMutation,
  useChangePasswordMutation,
  useGetMeQuery,
  useGetDepartmentsQuery,
  useCreateDepartmentMutation,
  useUpdateDepartmentMutation,
  useGetClustersQuery,
  useCreateClusterMutation,
  useUpdateClusterMutation,
  useGetBatchesQuery,
  useCreateBatchMutation,
  useUpdateBatchMutation,
  useSetBatchStatusMutation,
  useGetTeachersQuery,
  useCreateTeacherMutation,
  useUpdateTeacherMutation,
  useSetTeacherStatusMutation,
  useProvisionTeacherMutation,
  useResetTeacherCredentialsMutation,
  useGetStudentsQuery,
  useCreateStudentMutation,
  useUpdateStudentMutation,
  useSetStudentStatusMutation,
  useProvisionStudentMutation,
  useResetStudentCredentialsMutation,
  useStageImportMutation,
  useGetImportJobsQuery,
  useGetImportJobQuery,
  useGetImportRowsQuery,
  useUpdateImportRowMutation,
  useRemoveImportRowMutation,
  useCommitImportMutation,
  useCancelImportMutation,
  useRetrieveImportCredentialsMutation,
  useGetAuditLogsQuery,
  useGetAuditEntryQuery,
  useGetAcademicAuditLogsQuery,
  useGetAcademicAuditEntryQuery,
  useGetAdminQuizzesQuery,
  useGetAdminQuizQuery,
  useGetAdminQuizResultsQuery,
} = apiSlice;

