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
  type DepartmentStatus,
  type BranchResponse,
  type BranchStatus,
  type ClusterResponse,
  type ClusterStatus,
  type BatchResponse,
  type BatchGroupResponse,
  type BatchGroupStatus,
  type TeacherResponse,
  type CreateTeacherResponse,
  type ResetTeacherCredentialsResponse,
  type StudentResponse,
  type ImportJobResponse,
  type ImportJobSummary,
  type ImportPreviewResponse,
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
  type ImportPlannedAction,
  type ImportRowStatus,
  type SubjectResponse,
  SubjectType,
  type ListSubjectsResponse,
  type DaySettingsResponse,
  type GroupSubjectItem,
  type GroupSubjectsGroupView,
  type InvalidSlotsReportResponse,
  type TimetableResponse,
  type TimetableSlotResponse,
  type TimetableStatus,
  type ApplyTimetableFromResponse,
  type LectureResponse,
  type ListLecturesResponse,
  type GenerateLecturesResponse,
  type OverrideRevertDayResponse,
  type CalendarDayResponse,
  type ListCalendarDaysResponse,
  type CalendarDayType,
  type CalendarDayScopeKind,
  BatchGroup,
  SlotKind,
  type TeacherOption,
  type GetBatchPartitionsResponse,
  type ListBatchSectionsResponse,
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
    'Branches',
    'Clusters',
    'Batches',
    'BatchGroups',
    'Teachers',
    'Students',
    'Imports',
    'ImportRows',
    'Audit',
    'Quizzes',
    'Subjects',
    'DaySettings',
    'GroupSubjects',
    'Timetables',
    'Lectures',
    'CalendarDays',
    'AcademicImports',
    'AcademicImportRows',
    'AcademicAudit',
    'Sections',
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
      { search?: string; status?: DepartmentStatus; page?: number; pageSize?: number } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.search) searchParams.append('search', params.search);
        if (params?.status) searchParams.append('status', params.status);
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
    setDepartmentStatus: builder.mutation<
      DepartmentResponse,
      { id: string; status: DepartmentStatus }
    >({
      query: ({ id, status }) => ({
        url: `/admin/departments/${id}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['Departments', 'Branches'],
    }),

    // Branches
    getBranches: builder.query<
      PaginatedResult<BranchResponse>,
      { homeDepartmentId?: string; search?: string; status?: BranchStatus; includeInactive?: boolean; page?: number; pageSize?: number } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.homeDepartmentId) searchParams.append('homeDepartmentId', params.homeDepartmentId);
        if (params?.search) searchParams.append('search', params.search);
        if (params?.status) searchParams.append('status', params.status);
        if (params?.includeInactive !== undefined) searchParams.append('includeInactive', params.includeInactive.toString());
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/branches${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['Branches'],
    }),
    createBranch: builder.mutation<
      BranchResponse,
      { code: string; name: string; homeDepartmentId?: string }
    >({
      query: (body) => ({
        url: '/admin/branches',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Branches'],
    }),
    updateBranch: builder.mutation<
      BranchResponse,
      { id: string; name?: string; code?: string; homeDepartmentId?: string | null }
    >({
      query: ({ id, ...body }) => ({
        url: `/admin/branches/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Branches'],
    }),
    setBranchStatus: builder.mutation<
      BranchResponse,
      { id: string; status: BranchStatus }
    >({
      query: ({ id, status }) => ({
        url: `/admin/branches/${id}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['Branches', 'Batches'],
    }),

    // Batch Groups
    getBatchGroups: builder.query<
      PaginatedResult<BatchGroupResponse>,
      { search?: string; branchId?: string; status?: BatchGroupStatus; includeInactive?: boolean; page?: number; pageSize?: number } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.search) searchParams.append('search', params.search);
        if (params?.branchId) searchParams.append('branchId', params.branchId);
        if (params?.status) searchParams.append('status', params.status);
        if (params?.includeInactive !== undefined) searchParams.append('includeInactive', params.includeInactive.toString());
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/batch-groups${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['BatchGroups'],
    }),
    createBatchGroup: builder.mutation<
      BatchGroupResponse,
      { name: string; branchId?: string }
    >({
      query: (body) => ({
        url: '/admin/batch-groups',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['BatchGroups'],
    }),
    updateBatchGroup: builder.mutation<
      BatchGroupResponse,
      { id: string; name?: string; branchId?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/admin/batch-groups/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['BatchGroups'],
    }),
    setBatchGroupStatus: builder.mutation<
      BatchGroupResponse,
      { id: string; status: BatchGroupStatus }
    >({
      query: ({ id, status }) => ({
        url: `/admin/batch-groups/${id}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['BatchGroups', 'Batches'],
    }),

    // Clusters
    getClusters: builder.query<
      PaginatedResult<ClusterResponse>,
      { year?: number; status?: ClusterStatus; page?: number; pageSize?: number } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.year) searchParams.append('year', params.year.toString());
        if (params?.status) searchParams.append('status', params.status);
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
    setClusterStatus: builder.mutation<
      ClusterResponse,
      { id: string; status: ClusterStatus }
    >({
      query: ({ id, status }) => ({
        url: `/admin/clusters/${id}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['Clusters', 'Batches'],
    }),

    // Batches
    getBatches: builder.query<
      PaginatedResult<BatchResponse>,
      {
        year?: number;
        clusterId?: string;
        departmentId?: string;
        branchId?: string;
        batchGroupId?: string;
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
        if (params?.branchId) searchParams.append('branchId', params.branchId);
        if (params?.batchGroupId) searchParams.append('batchGroupId', params.batchGroupId);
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
        year?: number;
        clusterId: string;
        departmentId?: string;
        branchId?: string;
        batchGroupId?: string | null;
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
        branchId?: string;
        batchGroupId?: string | null;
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

    // Sections
    getBatchPartitions: builder.query<GetBatchPartitionsResponse, string>({
      query: (batchId) => `/admin/batches/${batchId}/partitions`,
      providesTags: ['Sections'],
    }),
    getBatchSections: builder.query<
      ListBatchSectionsResponse,
      { batchId: string; partition: string }
    >({
      query: ({ batchId, partition }) =>
        `/admin/batches/${batchId}/sections?partition=${encodeURIComponent(partition)}`,
      providesTags: ['Sections'],
    }),
    setBatchSections: builder.mutation<
      { success: boolean; assignedCount: number; unassignedCount: number },
      {
        batchId: string;
        partition: string;
        assignments: Array<{ studentId: string; code: string | null }>;
      }
    >({
      query: ({ batchId, ...body }) => ({
        url: `/admin/batches/${batchId}/sections`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Sections', 'Students'],
    }),

    // Teachers
    getTeachers: builder.query<
      PaginatedResult<TeacherResponse>,
      {
        status?: UserStatus;
        provisioningStatus?: string;
        departmentId?: string;
        missingDepartment?: boolean;
        search?: string;
        page?: number;
        pageSize?: number;
      } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.status) searchParams.append('status', params.status);
        if (params?.provisioningStatus) searchParams.append('provisioningStatus', params.provisioningStatus);
        if (params?.departmentId) searchParams.append('departmentId', params.departmentId);
        if (params?.missingDepartment !== undefined) searchParams.append('missingDepartment', params.missingDepartment.toString());
        if (params?.search) searchParams.append('search', params.search);
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/teachers${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['Teachers'],
    }),
    getTeacherOptions: builder.query<
      TeacherOption[],
      {
        search?: string;
        departmentId?: string;
        includeInactive?: boolean;
        limit?: number;
      } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.search) searchParams.append('search', params.search);
        if (params?.departmentId) searchParams.append('departmentId', params.departmentId);
        if (params?.includeInactive) searchParams.append('includeInactive', 'true');
        if (params?.limit) searchParams.append('limit', params.limit.toString());
        const qs = searchParams.toString();
        return `/admin/teachers/options${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['Teachers'],
    }),
    createTeacher: builder.mutation<
      CreateTeacherResponse,
      {
        name: string;
        email: string;
        departmentId: string;
        employeeId?: string | null;
        phone?: string | null;
        shortCode?: string | null;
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
        departmentId?: string;
        employeeId?: string | null;
        phone?: string | null;
        shortCode?: string | null;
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
    previewImport: builder.mutation<
      ImportPreviewResponse,
      { type: 'students' | 'teachers'; file: File; sheetName?: string }
    >({
      query: ({ type, file, sheetName }) => {
        const formData = new FormData();
        formData.append('file', file);
        if (sheetName) formData.append('sheetName', sheetName);
        return {
          url: `/admin/imports/${type}/preview`,
          method: 'POST',
          body: formData,
        };
      },
    }),
    stageImport: builder.mutation<
      ImportJobResponse,
      {
        type: 'students' | 'teachers';
        file: File;
        sheetName?: string;
        columnMapping?: Record<string, string>;
      }
    >({
      query: ({ type, file, sheetName, columnMapping }) => {
        const formData = new FormData();
        formData.append('file', file);
        if (sheetName) formData.append('sheetName', sheetName);
        if (columnMapping) formData.append('columnMapping', JSON.stringify(columnMapping));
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
    getImportSummary: builder.query<ImportJobSummary, string>({
      query: (jobId) => `/admin/imports/${jobId}/summary`,
      providesTags: (_res, _err, jobId) => [
        { type: 'Imports', id: jobId },
        'ImportRows',
      ],
    }),
    getImportRows: builder.query<
      PaginatedResult<ImportRowResponse>,
      {
        jobId: string;
        status?: ImportRowStatus;
        plannedAction?: ImportPlannedAction;
        errorCode?: string;
        errorField?: string;
        search?: string;
        sortBy?: 'rowNumber' | 'status' | 'plannedAction';
        sortOrder?: 'asc' | 'desc';
        page?: number;
        pageSize?: number;
      }
    >({
      query: ({
        jobId,
        status,
        plannedAction,
        errorCode,
        errorField,
        search,
        sortBy,
        sortOrder,
        page,
        pageSize,
      }) => {
        const searchParams = new URLSearchParams();
        if (status) searchParams.append('status', status);
        if (plannedAction) searchParams.append('plannedAction', plannedAction);
        if (errorCode) searchParams.append('errorCode', errorCode);
        if (errorField) searchParams.append('errorField', errorField);
        if (search && search.trim()) searchParams.append('search', search.trim());
        if (sortBy) searchParams.append('sortBy', sortBy);
        if (sortOrder) searchParams.append('sortOrder', sortOrder);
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
    removeImportErrorRows: builder.mutation<
      { removedCount: number; job: ImportJobResponse },
      { jobId: string }
    >({
      query: ({ jobId }) => ({
        url: `/admin/imports/${jobId}/rows/remove-errors`,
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

    // --- Subjects ---
    getSubjects: builder.query<
      ListSubjectsResponse,
      { search?: string; active?: boolean; departmentId?: string; groupId?: string; missingDepartment?: boolean; page?: number; pageSize?: number } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.search) searchParams.append('search', params.search);
        if (params?.active !== undefined) searchParams.append('active', String(params.active));
        if (params?.departmentId) searchParams.append('departmentId', params.departmentId);
        if (params?.groupId) searchParams.append('groupId', params.groupId);
        if (params?.missingDepartment !== undefined) searchParams.append('missingDepartment', String(params.missingDepartment));
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/subjects${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['Subjects'],
    }),
    getSubject: builder.query<SubjectResponse, string>({
      query: (id) => `/admin/subjects/${id}`,
      providesTags: (_res, _err, id) => [{ type: 'Subjects', id }],
    }),
    createSubject: builder.mutation<SubjectResponse, { code: string; name: string; shortName?: string | null; type?: SubjectType; departmentId: string }>({
      query: (body) => ({
        url: '/admin/subjects',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Subjects'],
    }),
    updateSubject: builder.mutation<SubjectResponse, { id: string; name?: string; shortName?: string | null; type?: SubjectType; departmentId?: string; active?: boolean }>({
      query: ({ id, ...body }) => ({
        url: `/admin/subjects/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Subjects'],
    }),
    setSubjectActive: builder.mutation<SubjectResponse, { id: string; active: boolean }>({
      query: ({ id, active }) => ({
        url: `/admin/subjects/${id}/active`,
        method: 'PATCH',
        body: { active },
      }),
      invalidatesTags: ['Subjects'],
    }),
    setSubjectStatus: builder.mutation<SubjectResponse, { id: string; status: string }>({
      query: ({ id, status }) => ({
        url: `/admin/subjects/${id}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['Subjects'],
    }),

    // --- Day Settings ---
    getDaySettings: builder.query<DaySettingsResponse, void>({
      query: () => '/admin/day-settings',
      providesTags: ['DaySettings'],
    }),
    updateDaySettings: builder.mutation<
      DaySettingsResponse,
      {
        firstLectureStart?: string;
        lectureMinutes?: number;
        breakAfterPeriod?: number;
        breakMinutes?: number;
        lunchMinutes?: number;
        lecturesPerDay?: number;
        shortBreaks?: import('@xconnect/contracts').ShortBreakConfig[];
        applyFrom?: string;
      }
    >({
      query: (body) => ({
        url: '/admin/day-settings',
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['DaySettings', 'Timetables', 'Lectures'],
    }),

    // --- Group Subjects ---
    getGroupSubjects: builder.query<GroupSubjectsGroupView[], void>({
      query: () => '/admin/group-subjects',
      providesTags: ['GroupSubjects'],
    }),
    getGroupSubject: builder.query<GroupSubjectItem[], string>({
      query: (batchGroupId) => `/admin/group-subjects/${batchGroupId}`,
      providesTags: (_res, _err, id) => [{ type: 'GroupSubjects', id }],
    }),
    setGroupSubjects: builder.mutation<
      GroupSubjectItem[],
      { batchGroupId: string; subjectIds: string[] }
    >({
      query: ({ batchGroupId, subjectIds }) => ({
        url: `/admin/group-subjects/${batchGroupId}`,
        method: 'PUT',
        body: { subjectIds },
      }),
      invalidatesTags: ['GroupSubjects', 'Subjects', 'Timetables'],
    }),
    addGroupSubject: builder.mutation<
      GroupSubjectItem,
      { batchGroupId: string; subjectId: string }
    >({
      query: (body) => ({
        url: '/admin/group-subjects/add',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['GroupSubjects', 'Subjects', 'Timetables'],
    }),
    swapGroupSubjects: builder.mutation<
      { success: boolean; countA: number; countB: number },
      { group1Id: string; group2Id: string }
    >({
      query: (body) => ({
        url: '/admin/group-subjects/swap',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['GroupSubjects', 'Subjects', 'Timetables'],
    }),
    getInvalidSlotsReport: builder.query<InvalidSlotsReportResponse, void>({
      query: () => '/admin/group-subjects/report-invalid-slots',
      providesTags: ['GroupSubjects', 'Timetables'],
    }),

    // --- Timetables & Slots ---
    getTimetablesNeedingReview: builder.query<PaginatedResult<TimetableResponse>, void>({
      query: () => '/admin/timetables/needing-review',
      providesTags: ['Timetables'],
    }),
    getTimetables: builder.query<
      PaginatedResult<TimetableResponse>,
      { batchId?: string; status?: TimetableStatus; page?: number; pageSize?: number } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.batchId) searchParams.append('batchId', params.batchId);
        if (params?.status) searchParams.append('status', params.status);
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/timetables${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['Timetables'],
    }),
    getTimetable: builder.query<TimetableResponse, string>({
      query: (id) => `/admin/timetables/${id}`,
      providesTags: (_res, _err, id) => [{ type: 'Timetables', id }],
    }),
    createTimetable: builder.mutation<
      TimetableResponse,
      { batchId: string; name: string; effectiveFrom: string; effectiveTo?: string | null; lunchAfterPeriod?: number }
    >({
      query: (body) => ({
        url: '/admin/timetables',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Timetables'],
    }),
    updateTimetable: builder.mutation<
      TimetableResponse,
      { id: string; name?: string; effectiveFrom?: string; effectiveTo?: string | null; lunchAfterPeriod?: number; applyFrom?: string; applyFromDate?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/admin/timetables/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Timetables', 'Lectures'],
    }),
    setTimetableStatus: builder.mutation<
      TimetableResponse,
      { id: string; status: TimetableStatus }
    >({
      query: ({ id, status }) => ({
        url: `/admin/timetables/${id}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['Timetables', 'Lectures'],
    }),
    applyTimetableFrom: builder.mutation<
      ApplyTimetableFromResponse,
      { id: string; fromDate: string }
    >({
      query: ({ id, fromDate }) => ({
        url: `/admin/timetables/${id}/apply-from`,
        method: 'POST',
        body: { fromDate },
      }),
      invalidatesTags: ['Timetables', 'Lectures'],
    }),
    deleteTimetable: builder.mutation<
      { success: boolean; message: string },
      string
    >({
      query: (id) => ({
        url: `/admin/timetables/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Timetables', 'Lectures'],
    }),
    addSlot: builder.mutation<
      TimetableSlotResponse,
      {
        timetableId: string;
        dayOfWeek: number;
        periodNumber: number;
        durationPeriods?: number;
        kind: SlotKind;
        subGroup?: SubGroup | null;
        sectionPartition?: string | null;
        sectionCode?: string | null;
        subjectId: string;
        teacherId: string;
        room?: string | null;
        roomLabel?: string | null;
      }
    >({
      query: ({ timetableId, ...body }) => ({
        url: `/admin/timetables/${timetableId}/slots`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Timetables'],
    }),
    updateSlot: builder.mutation<
      TimetableSlotResponse,
      {
        timetableId: string;
        slotId: string;
        dayOfWeek?: number;
        periodNumber?: number;
        durationPeriods?: number;
        kind?: SlotKind;
        subGroup?: SubGroup | null;
        sectionPartition?: string | null;
        sectionCode?: string | null;
        subjectId?: string;
        teacherId?: string;
        room?: string | null;
        roomLabel?: string | null;
      }
    >({
      query: ({ timetableId, slotId, ...body }) => ({
        url: `/admin/timetables/${timetableId}/slots/${slotId}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Timetables'],
    }),
    removeSlot: builder.mutation<
      { success: boolean; message: string },
      { timetableId: string; slotId: string }
    >({
      query: ({ timetableId, slotId }) => ({
        url: `/admin/timetables/${timetableId}/slots/${slotId}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Timetables'],
    }),
    replaceAllSlots: builder.mutation<
      TimetableResponse,
      { timetableId: string; slots: any[] }
    >({
      query: ({ timetableId, slots }) => ({
        url: `/admin/timetables/${timetableId}/slots/replace-all`,
        method: 'PUT',
        body: { slots },
      }),
      invalidatesTags: ['Timetables'],
    }),

    // --- Lectures & Overrides ---
    getLectures: builder.query<
      ListLecturesResponse,
      {
        date?: string;
        fromDate?: string;
        toDate?: string;
        batchId?: string;
        teacherId?: string;
        status?: string;
        page?: number;
        pageSize?: number;
      } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.date) searchParams.append('date', params.date);
        if (params?.fromDate) searchParams.append('fromDate', params.fromDate);
        if (params?.toDate) searchParams.append('toDate', params.toDate);
        if (params?.batchId) searchParams.append('batchId', params.batchId);
        if (params?.teacherId) searchParams.append('teacherId', params.teacherId);
        if (params?.status) searchParams.append('status', params.status);
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/lectures${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['Lectures'],
    }),
    getLecture: builder.query<LectureResponse, string>({
      query: (id) => `/admin/lectures/${id}`,
      providesTags: (_res, _err, id) => [{ type: 'Lectures', id }],
    }),
    generateLecturesRange: builder.mutation<
      GenerateLecturesResponse,
      { batchId?: string; fromDate: string; toDate: string }
    >({
      query: (body) => ({
        url: '/admin/lectures/generate-range',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Lectures'],
    }),
    overrideChangeTeacher: builder.mutation<
      LectureResponse,
      { lectureId: string; teacherId: string; reason: string }
    >({
      query: ({ lectureId, ...body }) => ({
        url: `/admin/lectures/${lectureId}/override/change-teacher`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Lectures', 'AcademicAudit'],
    }),
    overrideChangeSubject: builder.mutation<
      LectureResponse,
      { lectureId: string; subjectId: string; reason: string }
    >({
      query: ({ lectureId, ...body }) => ({
        url: `/admin/lectures/${lectureId}/override/change-subject`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Lectures', 'AcademicAudit'],
    }),
    overrideSwapLectures: builder.mutation<
      { lecture1: LectureResponse; lecture2: LectureResponse },
      { lectureId: string; targetLectureId: string; reason: string }
    >({
      query: ({ lectureId, targetLectureId, reason }) => ({
        url: `/admin/lectures/${lectureId}/override/swap`,
        method: 'POST',
        body: { targetLectureId, reason },
      }),
      invalidatesTags: ['Lectures', 'AcademicAudit'],
    }),
    overrideMoveLecture: builder.mutation<
      LectureResponse,
      { lectureId: string; targetPeriodNumber: number; reason: string }
    >({
      query: ({ lectureId, ...body }) => ({
        url: `/admin/lectures/${lectureId}/override/move`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Lectures', 'AcademicAudit'],
    }),
    overrideCancelLecture: builder.mutation<
      LectureResponse,
      { lectureId: string; reason: string }
    >({
      query: ({ lectureId, ...body }) => ({
        url: `/admin/lectures/${lectureId}/override/cancel`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Lectures', 'AcademicAudit'],
    }),
    overrideChangeRoom: builder.mutation<
      LectureResponse,
      { lectureId: string; roomLabel?: string; reason?: string }
    >({
      query: ({ lectureId, ...body }) => ({
        url: `/admin/lectures/${lectureId}/override/change-room`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Lectures', 'AcademicAudit'],
    }),
    overrideAddExtraLecture: builder.mutation<
      LectureResponse,
      {
        batchId: string;
        date: string;
        periodNumber: number;
        durationPeriods?: number;
        kind: SlotKind;
        subGroup?: SubGroup | null;
        subjectId: string;
        teacherId: string;
        room?: string | null;
        reason: string;
      }
    >({
      query: (body) => ({
        url: '/admin/lectures/override/extra',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Lectures', 'AcademicAudit'],
    }),
    overrideRevertDay: builder.mutation<
      OverrideRevertDayResponse,
      { batchId: string; date: string; reason: string }
    >({
      query: (body) => ({
        url: '/admin/lectures/override/revert',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Lectures', 'AcademicAudit'],
    }),

    // --- Calendar Days ---
    getCalendarDays: builder.query<
      ListCalendarDaysResponse,
      { fromDate?: string; toDate?: string; scopeKind?: string; dayKind?: string; page?: number; pageSize?: number } | void
    >({
      query: (params) => {
        const searchParams = new URLSearchParams();
        if (params?.fromDate) searchParams.append('fromDate', params.fromDate);
        if (params?.toDate) searchParams.append('toDate', params.toDate);
        if (params?.scopeKind) searchParams.append('scopeKind', params.scopeKind);
        if (params?.dayKind) searchParams.append('dayKind', params.dayKind);
        if (params?.page) searchParams.append('page', params.page.toString());
        if (params?.pageSize) searchParams.append('pageSize', params.pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/calendar${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['CalendarDays'],
    }),
    getCalendarDay: builder.query<CalendarDayResponse, string>({
      query: (id) => `/admin/calendar/${id}`,
      providesTags: (_res, _err, id) => [{ type: 'CalendarDays', id }],
    }),
    createCalendarDay: builder.mutation<
      CalendarDayResponse,
      {
        date: string;
        scopeKind: CalendarDayScopeKind;
        type: CalendarDayType;
        reason?: string;
        batchGroup?: string | BatchGroup;
        batchIds?: string[];
        shortenedAfterPeriod?: number;
      }
    >({
      query: (body) => ({
        url: '/admin/calendar',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['CalendarDays', 'Lectures', 'AcademicAudit'],
    }),
    deleteCalendarDay: builder.mutation<{ success: boolean; message: string }, string>({
      query: (id) => ({
        url: `/admin/calendar/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['CalendarDays', 'Lectures', 'AcademicAudit'],
    }),

    // --- Academic Timetable Imports ---
    previewAcademicImport: builder.mutation<
      ImportPreviewResponse,
      { file: File; sheetName?: string }
    >({
      query: ({ file, sheetName }) => {
        const formData = new FormData();
        formData.append('file', file);
        if (sheetName) formData.append('sheetName', sheetName);
        return {
          url: '/admin/academic-imports/timetables/preview',
          method: 'POST',
          body: formData,
        };
      },
    }),
    uploadAcademicImport: builder.mutation<ImportJobResponse, FormData>({
      query: (formData) => ({
        url: '/admin/academic-imports/timetables',
        method: 'POST',
        body: formData,
      }),
      invalidatesTags: ['AcademicImports'],
    }),
    getAcademicImportJobs: builder.query<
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
        return `/admin/academic-imports${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['AcademicImports'],
    }),
    getAcademicImportJob: builder.query<ImportJobResponse, string>({
      query: (id) => `/admin/academic-imports/${id}`,
      providesTags: (_res, _err, id) => [{ type: 'AcademicImports', id }],
    }),
    getAcademicImportSummary: builder.query<ImportJobSummary, string>({
      query: (jobId) => `/admin/academic-imports/${jobId}/summary`,
      providesTags: (_res, _err, jobId) => [
        { type: 'AcademicImports', id: jobId },
        'AcademicImportRows',
      ],
    }),
    getAcademicImportRows: builder.query<
      PaginatedResult<ImportRowResponse>,
      {
        jobId: string;
        status?: ImportRowStatus;
        plannedAction?: ImportPlannedAction;
        errorCode?: string;
        errorField?: string;
        search?: string;
        sortBy?: 'rowNumber' | 'status' | 'plannedAction';
        sortOrder?: 'asc' | 'desc';
        page?: number;
        pageSize?: number;
      }
    >({
      query: ({
        jobId,
        status,
        plannedAction,
        errorCode,
        errorField,
        search,
        sortBy,
        sortOrder,
        page,
        pageSize,
      }) => {
        const searchParams = new URLSearchParams();
        if (status) searchParams.append('status', status);
        if (plannedAction) searchParams.append('plannedAction', plannedAction);
        if (errorCode) searchParams.append('errorCode', errorCode);
        if (errorField) searchParams.append('errorField', errorField);
        if (search && search.trim()) searchParams.append('search', search.trim());
        if (sortBy) searchParams.append('sortBy', sortBy);
        if (sortOrder) searchParams.append('sortOrder', sortOrder);
        if (page) searchParams.append('page', page.toString());
        if (pageSize) searchParams.append('pageSize', pageSize.toString());
        const qs = searchParams.toString();
        return `/admin/academic-imports/${jobId}/rows${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['AcademicImportRows'],
    }),
    updateAcademicImportRow: builder.mutation<
      ImportRowResponse,
      { jobId: string; rowId: string; fields: Record<string, any> }
    >({
      query: ({ jobId, rowId, fields }) => ({
        url: `/admin/academic-imports/${jobId}/rows/${rowId}`,
        method: 'PATCH',
        body: { fields },
      }),
      invalidatesTags: ['AcademicImportRows', 'AcademicImports'],
    }),
    removeAcademicImportRow: builder.mutation<
      { success: boolean; message: string },
      { jobId: string; rowId: string }
    >({
      query: ({ jobId, rowId }) => ({
        url: `/admin/academic-imports/${jobId}/rows/${rowId}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['AcademicImportRows', 'AcademicImports'],
    }),
    removeAcademicImportErrorRows: builder.mutation<
      { removedCount: number; job: ImportJobResponse },
      { jobId: string }
    >({
      query: ({ jobId }) => ({
        url: `/admin/academic-imports/${jobId}/rows/remove-errors`,
        method: 'POST',
      }),
      invalidatesTags: ['AcademicImportRows', 'AcademicImports'],
    }),
    commitAcademicImport: builder.mutation<ImportJobResponse, string>({
      query: (id) => ({
        url: `/admin/academic-imports/${id}/commit`,
        method: 'POST',
      }),
      invalidatesTags: ['AcademicImports', 'Timetables', 'Lectures', 'AcademicAudit'],
    }),
    cancelAcademicImport: builder.mutation<ImportJobResponse, string>({
      query: (id) => ({
        url: `/admin/academic-imports/${id}/cancel`,
        method: 'POST',
      }),
      invalidatesTags: ['AcademicImports'],
    }),
    revalidateAcademicImport: builder.mutation<ImportJobResponse, string>({
      query: (id) => ({
        url: `/admin/academic-imports/${id}/revalidate`,
        method: 'POST',
      }),
      invalidatesTags: ['AcademicImports', 'AcademicImportRows'],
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
  useSetDepartmentStatusMutation,
  useGetClustersQuery,
  useCreateClusterMutation,
  useUpdateClusterMutation,
  useSetClusterStatusMutation,
  // Branches
  useGetBranchesQuery,
  useCreateBranchMutation,
  useUpdateBranchMutation,
  useSetBranchStatusMutation,
  // Batch Groups
  useGetBatchGroupsQuery,
  useCreateBatchGroupMutation,
  useUpdateBatchGroupMutation,
  useSetBatchGroupStatusMutation,
  useGetBatchesQuery,
  useCreateBatchMutation,
  useUpdateBatchMutation,
  useSetBatchStatusMutation,
  useGetTeachersQuery,
  useGetTeacherOptionsQuery,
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
  usePreviewImportMutation,
  useStageImportMutation,
  useGetImportJobsQuery,
  useGetImportJobQuery,
  useGetImportSummaryQuery,
  useGetImportRowsQuery,
  useUpdateImportRowMutation,
  useRemoveImportRowMutation,
  useRemoveImportErrorRowsMutation,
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
  // Subjects
  useGetSubjectsQuery,
  useGetSubjectQuery,
  useCreateSubjectMutation,
  useUpdateSubjectMutation,
  useSetSubjectActiveMutation,
  useSetSubjectStatusMutation,
  // Day Settings
  useGetDaySettingsQuery,
  useUpdateDaySettingsMutation,
  // Group Subjects
  useGetGroupSubjectsQuery,
  useGetGroupSubjectQuery,
  useSetGroupSubjectsMutation,
  useAddGroupSubjectMutation,
  useSwapGroupSubjectsMutation,
  useGetInvalidSlotsReportQuery,
  // Timetables & Slots
  useGetTimetablesQuery,
  useGetTimetableQuery,
  useGetTimetablesNeedingReviewQuery,
  useCreateTimetableMutation,
  useUpdateTimetableMutation,
  useSetTimetableStatusMutation,
  useApplyTimetableFromMutation,
  useDeleteTimetableMutation,
  useAddSlotMutation,
  useUpdateSlotMutation,
  useRemoveSlotMutation,
  useReplaceAllSlotsMutation,
  // Lectures & Overrides
  useGetLecturesQuery,
  useGetLectureQuery,
  useGenerateLecturesRangeMutation,
  useOverrideChangeTeacherMutation,
  useOverrideChangeSubjectMutation,
  useOverrideSwapLecturesMutation,
  useOverrideMoveLectureMutation,
  useOverrideCancelLectureMutation,
  useOverrideChangeRoomMutation,
  useOverrideAddExtraLectureMutation,
  useOverrideRevertDayMutation,
  // Sections
  useGetBatchPartitionsQuery,
  useGetBatchSectionsQuery,
  useSetBatchSectionsMutation,
  // Calendar Days
  useGetCalendarDaysQuery,
  useGetCalendarDayQuery,
  useCreateCalendarDayMutation,
  useDeleteCalendarDayMutation,
  // Academic Imports
  usePreviewAcademicImportMutation,
  useUploadAcademicImportMutation,
  useGetAcademicImportJobsQuery,
  useGetAcademicImportJobQuery,
  useGetAcademicImportSummaryQuery,
  useGetAcademicImportRowsQuery,
  useUpdateAcademicImportRowMutation,
  useRemoveAcademicImportRowMutation,
  useRemoveAcademicImportErrorRowsMutation,
  useCommitAcademicImportMutation,
  useCancelAcademicImportMutation,
  useRevalidateAcademicImportMutation,
} = apiSlice;

