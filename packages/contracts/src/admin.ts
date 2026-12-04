import { ActorContext } from './auth';

// Message Patterns
export const USER_ADMIN_PATTERNS = {
  DEPARTMENT: {
    CREATE: 'user.admin.department.create',
    UPDATE: 'user.admin.department.update',
    GET: 'user.admin.department.get',
    LIST: 'user.admin.department.list',
    SET_STATUS: 'user.admin.department.set-status',
  },
  BRANCH: {
    CREATE: 'user.admin.branch.create',
    UPDATE: 'user.admin.branch.update',
    GET: 'user.admin.branch.get',
    LIST: 'user.admin.branch.list',
    SET_STATUS: 'user.admin.branch.set-status',
  },
  CLUSTER: {
    CREATE: 'user.admin.cluster.create',
    UPDATE: 'user.admin.cluster.update',
    GET: 'user.admin.cluster.get',
    LIST: 'user.admin.cluster.list',
    SET_STATUS: 'user.admin.cluster.set-status',
  },
  BATCH_GROUP: {
    CREATE: 'user.admin.batch-group.create',
    UPDATE: 'user.admin.batch-group.update',
    GET: 'user.admin.batch-group.get',
    LIST: 'user.admin.batch-group.list',
    SET_STATUS: 'user.admin.batch-group.set-status',
  },
  BATCH: {
    CREATE: 'user.admin.batch.create',
    UPDATE: 'user.admin.batch.update',
    GET: 'user.admin.batch.get',
    LIST: 'user.admin.batch.list',
    SET_STATUS: 'user.admin.batch.set-status',
    STRUCTURE_CHECK: 'user.admin.batch.structure-check',
  },
  STUDENT: {
    CREATE: 'user.admin.student.create',
    UPDATE: 'user.admin.student.update',
    GET: 'user.admin.student.get',
    LIST: 'user.admin.student.list',
    SET_STATUS: 'user.admin.student.set-status',
    PROVISION: 'user.admin.student.provision',
    RESET_CREDENTIALS: 'user.admin.student.reset-credentials',
  },
  TEACHER: {
    CREATE: 'user.admin.teacher.create',
    UPDATE: 'user.admin.teacher.update',
    GET: 'user.admin.teacher.get',
    LIST: 'user.admin.teacher.list',
    OPTIONS: 'user.admin.teacher.options',
    SET_STATUS: 'user.admin.teacher.set-status',
    PROVISION: 'user.admin.teacher.provision',
    RESET_CREDENTIALS: 'user.admin.teacher.reset-credentials',
  },
  IMPORT: {
    PREVIEW: 'user.admin.import.preview',
    STAGE: 'user.admin.import.stage',
    LIST_JOBS: 'user.admin.import.list-jobs',
    GET_JOB: 'user.admin.import.get-job',
    SUMMARY: 'user.admin.import.summary',
    LIST_ROWS: 'user.admin.import.list-rows',
    UPDATE_ROW: 'user.admin.import.update-row',
    REMOVE_ROW: 'user.admin.import.remove-row',
    REMOVE_ERROR_ROWS: 'user.admin.import.remove-error-rows',
    COMMIT: 'user.admin.import.commit',
    CANCEL: 'user.admin.import.cancel',
    RETRIEVE_CREDENTIALS: 'user.admin.import.retrieve-credentials',
  },
  LOOKUP: {
    BATCHES_BY_CODES: 'user.admin.lookup.batches-by-codes',
    TEACHERS_BY_EMAILS: 'user.admin.lookup.teachers-by-emails',
  },
  AUDIT: {
    LIST: 'user.admin.audit.list',
    GET: 'user.admin.audit.get',
  },
} as const;

export const USER_ADMIN_MESSAGES = USER_ADMIN_PATTERNS;

// Shared Enums
export enum BatchGroup {
  GROUP_1 = 'GROUP_1',
  GROUP_2 = 'GROUP_2',
}

export enum BatchGroupStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

export enum BatchStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

export enum BranchStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

export enum DepartmentStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

export enum ClusterStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

export enum UserStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

export enum SubGroup {
  G1 = 'G1',
  G2 = 'G2',
}

export enum ProvisioningStatus {
  PENDING = 'PENDING',
  PROVISIONED = 'PROVISIONED',
}

// Pagination & Query Interfaces
export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PaginationQuery {
  page?: number;
  pageSize?: number;
}

export interface GetByIdQuery {
  actor: ActorContext;
  id: string;
}

// Department Contracts
export interface CreateDepartmentInput {
  actor: ActorContext;
  name: string;
  code: string;
}

export interface UpdateDepartmentInput {
  actor: ActorContext;
  id: string;
  name?: string;
  code?: string;
}

export interface DepartmentResponse {
  id: string;
  name: string;
  code: string;
  status: DepartmentStatus;
  activeTeacherCount?: number;
  activeBranchCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface SetDepartmentStatusInput {
  actor: ActorContext;
  id: string;
  status: DepartmentStatus;
}

export interface ListDepartmentsQuery extends PaginationQuery {
  actor: ActorContext;
  search?: string;
  status?: DepartmentStatus;
  includeInactive?: boolean;
}

// Branch Contracts (Task B1)
export interface CreateBranchInput {
  actor: ActorContext;
  code: string;
  name: string;
  homeDepartmentId?: string;
}

export interface UpdateBranchInput {
  actor: ActorContext;
  id: string;
  code?: string;
  name?: string;
  homeDepartmentId?: string | null;
}

export interface SetBranchStatusInput {
  actor: ActorContext;
  id: string;
  status: BranchStatus;
}

export interface BranchResponse {
  id: string;
  code: string;
  name: string;
  status: BranchStatus;
  homeDepartmentId?: string | null;
  homeDepartment?: {
    id: string;
    code: string;
    name: string;
  } | null;
  activeBatchesCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ListBranchesQuery extends PaginationQuery {
  actor: ActorContext;
  search?: string;
  status?: BranchStatus;
  includeInactive?: boolean;
  homeDepartmentId?: string;
}

// Cluster Contracts (Task B2)
export interface CreateClusterInput {
  actor: ActorContext;
  year: number;
  name: string;
}

export interface UpdateClusterInput {
  actor: ActorContext;
  id: string;
  year?: number;
  name?: string;
}

export interface SetClusterStatusInput {
  actor: ActorContext;
  id: string;
  status: ClusterStatus;
}

export interface ClusterResponse {
  id: string;
  year: number;
  name: string;
  displayLabel?: string;
  status: ClusterStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ListClustersQuery extends PaginationQuery {
  actor: ActorContext;
  year?: number;
  search?: string;
  status?: ClusterStatus;
  includeInactive?: boolean;
}

// BatchGroup Contracts (Task B3 / D3)
export interface CreateBatchGroupInput {
  actor: ActorContext;
  name: string;
  branchId?: string;
}

export interface UpdateBatchGroupInput {
  actor: ActorContext;
  id: string;
  name: string;
  branchId?: string | null;
}

export interface SetBatchGroupStatusInput {
  actor: ActorContext;
  id: string;
  status: BatchGroupStatus;
}

export interface BatchGroupResponse {
  id: string;
  name: string;
  branchId?: string;
  branch?: {
    id: string;
    code: string;
    name: string;
  };
  status: BatchGroupStatus;
  activeBatchesCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ListBatchGroupsQuery extends PaginationQuery {
  actor: ActorContext;
  branchId?: string;
  search?: string;
  status?: BatchGroupStatus;
  includeInactive?: boolean;
}

// Batch Contracts
export interface CreateBatchInput {
  actor: ActorContext;
  code: string;
  year?: number;
  clusterId: string;
  branchId: string;
  departmentId?: string;
  batchGroupId?: string;
  batchGroup?: BatchGroup | null;
  status?: BatchStatus;
}

export interface UpdateBatchInput {
  actor: ActorContext;
  id: string;
  code?: string;
  year?: number;
  clusterId?: string;
  branchId?: string;
  departmentId?: string;
  batchGroupId?: string;
  batchGroup?: BatchGroup | null;
  status?: BatchStatus;
}

export interface SetBatchStatusInput {
  actor: ActorContext;
  id: string;
  status: BatchStatus;
}

export interface BatchResponse {
  id: string;
  code: string;
  year: number;
  clusterId: string;
  cluster?: {
    id: string;
    year: number;
    name: string;
    displayLabel?: string;
  };
  departmentId?: string;
  branchId?: string;
  branch?: {
    id: string;
    code: string;
    name: string;
  };
  batchGroupId?: string;
  batchGroup?: {
    id: string;
    name: string;
  } | BatchGroup | null;
  status: BatchStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ListBatchesQuery extends PaginationQuery {
  actor: ActorContext;
  year?: number;
  clusterId?: string;
  departmentId?: string;
  branchId?: string;
  batchGroupId?: string;
  status?: BatchStatus;
  includeInactive?: boolean;
  search?: string;
}

export interface BatchStructureCheckReport {
  inactiveBranchBatches: Array<{ batchId: string; batchCode: string; branchId: string }>;
  inactiveClusterBatches: Array<{ batchId: string; batchCode: string; clusterId: string }>;
  inactiveGroupBatches: Array<{ batchId: string; batchCode: string; batchGroupId: string }>;
  yearMismatchBatches: Array<{ batchId: string; batchCode: string; batchYear: number; clusterYear: number }>;
  teachersWithoutDepartment: Array<{ teacherId: string; name: string; email: string }>;
  subjectsWithoutDepartment: Array<{ subjectId: string; code: string; name: string }>;
}

// Student Contracts (Profile only - no passwords)
export interface CreateStudentInput {
  actor: ActorContext;
  admissionNumber: string;
  name: string;
  phone: string;
  collegeEmail: string;
  batchId: string;
  subGroup?: SubGroup | null;
  status?: UserStatus;
}

export interface UpdateStudentInput {
  actor: ActorContext;
  id: string;
  admissionNumber?: string;
  name?: string;
  phone?: string;
  collegeEmail?: string;
  batchId?: string;
  subGroup?: SubGroup | null;
  status?: UserStatus;
}

export interface SetStudentStatusInput {
  actor: ActorContext;
  id: string;
  status: UserStatus;
}

export interface StudentResponse {
  id: string;
  admissionNumber: string;
  name: string;
  phone: string;
  collegeEmail: string;
  batchId: string;
  batch?: {
    id: string;
    code: string;
    year: number;
  };
  subGroup?: SubGroup | null;
  sections?: Array<{ partition: string; code: string }>;
  status: UserStatus;
  provisioningStatus: ProvisioningStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ListStudentsQuery extends PaginationQuery {
  actor: ActorContext;
  batchId?: string;
  subGroup?: SubGroup;
  status?: UserStatus;
  provisioningStatus?: ProvisioningStatus;
  search?: string;
  includeInactive?: boolean;
}

// Teacher Contracts
export interface CreateTeacherInput {
  actor: ActorContext;
  name: string;
  email: string;
  shortCode?: string | null;
  employeeId?: string | null;
  phone?: string | null;
  departmentId: string;
  status?: UserStatus;
  temporaryPassword?: string;
}

export interface CreateTeacherResponse {
  teacher: TeacherResponse;
  temporaryPassword?: string;
}

export interface ResetTeacherCredentialsResponse {
  teacher: TeacherResponse;
  temporaryPassword: string;
}

export interface ProvisionUserInput {
  actor: ActorContext;
  id: string;
}

export interface ResetUserCredentialsInput {
  actor: ActorContext;
  id: string;
}

export interface UpdateTeacherInput {
  actor: ActorContext;
  id: string;
  name?: string;
  email?: string;
  shortCode?: string | null;
  employeeId?: string | null;
  phone?: string | null;
  departmentId?: string;
  status?: UserStatus;
}

export interface SetTeacherStatusInput {
  actor: ActorContext;
  id: string;
  status: UserStatus;
}

export interface TeacherResponse {
  id: string;
  name: string;
  email: string;
  shortCode?: string | null;
  employeeId?: string | null;
  phone?: string | null;
  departmentId?: string | null;
  department?: {
    id: string;
    code: string;
    name: string;
  } | null;
  status: UserStatus;
  provisioningStatus: ProvisioningStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ListTeachersQuery extends PaginationQuery {
  actor: ActorContext;
  departmentId?: string;
  missingDepartment?: boolean;
  status?: UserStatus;
  includeInactive?: boolean;
  provisioningStatus?: ProvisioningStatus;
  search?: string;
}

export interface TeacherOption {
  id: string;
  name: string;
  shortCode?: string | null;
  departmentId?: string | null;
  department?: {
    id: string;
    code: string;
    name?: string;
  } | null;
  status: UserStatus;
}

export interface ListTeacherOptionsQuery {
  actor: ActorContext;
  search?: string;
  departmentId?: string;
  includeInactive?: boolean;
  limit?: number;
}

// Import Enums
export enum ImportJobType {
  STUDENTS = 'STUDENTS',
  TEACHERS = 'TEACHERS',
  TIMETABLES = 'TIMETABLES',
}

export enum ImportJobStatus {
  UPLOADED = 'UPLOADED',
  STAGED = 'STAGED',
  COMMITTING = 'COMMITTING',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum ImportRowStatus {
  VALID = 'VALID',
  ERROR = 'ERROR',
  REMOVED = 'REMOVED',
}

export enum ImportPlannedAction {
  INSERT = 'INSERT',
  UPDATE = 'UPDATE',
}

export enum ImportRowOutcome {
  PENDING = 'PENDING',
  INSERTED = 'INSERTED',
  UPDATED = 'UPDATED',
  FAILED = 'FAILED',
  SKIPPED = 'SKIPPED',
}

// Import Data Structures
export interface ImportRowError {
  field: string;
  code: string;
  message: string;
}

export interface StudentImportRowFields {
  admissionNumber: string;
  name: string;
  phone: string;
  collegeEmail: string;
  batchCode: string;
  subGroup?: SubGroup | null;
  sections?: Array<{ partition: string; code: string }>;
}

export interface TeacherImportRowFields {
  name: string;
  email: string;
  shortCode?: string | null;
  employeeId?: string | null;
  phone?: string | null;
  departmentCode?: string;
  departmentId?: string;
}

export interface TimetableImportRowFields {
  batchCode: string;
  batchId?: string;
  batchGroup?: BatchGroup;
  batchGroupId?: string;
  dayOfWeek: number;
  periodNumber: number;
  durationPeriods?: number;
  periods?: number;
  subjectCode: string;
  subjectDepartmentCode?: string;
  subjectName?: string;
  subjectId?: string;
  teacherEmail?: string;
  teacherId?: string;
  teacherName?: string;
  teacherShortCode?: string;
  teacher?: string;
  kind: 'LECTURE' | 'LAB';
  subGroup?: SubGroup | null;
  subGroupKey?: string;
  partition?: string | null;
  section?: string | null;
  sectionPartition?: string | null;
  sectionCode?: string | null;
  room?: string | null;
  roomLabel?: string | null;
  effectiveFrom?: string;
  effectiveTo?: string | null;
  lunchAfterPeriod?: number;
}

export interface ImportJobResponse {
  id: string;
  type: ImportJobType;
  status: ImportJobStatus;
  fileName: string;
  uploadedBy: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  removedRows: number;
  insertedRows: number;
  updatedRows: number;
  failedRows: number;
  metadata?: Record<string, unknown> | null;
  lockedAt?: string | null;
  credentialsRetrievedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
}

export interface ImportRowResponse {
  id: string;
  jobId: string;
  rowNumber: number;
  raw?: Record<string, unknown> | null;
  normalized?:
    | StudentImportRowFields
    | TeacherImportRowFields
    | TimetableImportRowFields
    | Record<string, unknown>
    | null;
  status: ImportRowStatus;
  plannedAction?: ImportPlannedAction | null;
  errors: ImportRowError[];
  outcome: ImportRowOutcome;
  outcomeMessage?: string | null;
}

export interface ImportPreviewSheetInfo {
  name: string;
  rowCount: number;
}

export interface ImportTargetColumnDef {
  key: string;
  label: string;
  required: boolean;
  description?: string;
}

export interface ImportPreviewInput {
  actor: ActorContext;
  type: ImportJobType;
  fileName: string;
  fileContentBase64: string;
  sheetName?: string;
}

export interface ImportPreviewResponse {
  fileName: string;
  sheets: ImportPreviewSheetInfo[];
  selectedSheet: string;
  headers: string[];
  totalRows: number;
  sampleRows: Array<{ rowNumber: number; cells: Record<string, string> }>;
  suggestedMapping: Record<string, string>;
  targetColumns: ImportTargetColumnDef[];
}

export interface ImportSummaryIssue {
  field: string;
  code: string;
  count: number;
  label: string;
}

export interface ImportJobSummary {
  totalRows: number;
  validRows: number;
  errorRows: number;
  removedRows: number;
  insertCount: number;
  updateCount: number;
  missingFieldCounts: Record<string, number>;
  badFormatCounts: Record<string, number>;
  duplicateCounts: Record<string, number>;
  issues: ImportSummaryIssue[];
  availableErrorCodes: string[];
  availableErrorFields: string[];
}

// Import Message Inputs & Queries
export interface StageImportInput {
  actor: ActorContext;
  type: ImportJobType;
  fileName: string;
  fileContentBase64: string;
  sheetName?: string;
  columnMapping?: Record<string, string>;
  metadata?: {
    name?: string;
    notes?: string;
    effectiveFrom?: string;
    effectiveTo?: string | null;
    lunchAfterPeriod?: number;
    activateOnCommit?: boolean;
    sheetName?: string;
    columnMapping?: Record<string, string>;
    [key: string]: unknown;
  };
}

export interface ListImportJobsQuery extends PaginationQuery {
  actor: ActorContext;
  type?: ImportJobType;
  status?: ImportJobStatus;
}

export interface GetImportJobQuery {
  actor: ActorContext;
  id: string;
}

export interface GetImportSummaryQuery {
  actor: ActorContext;
  jobId: string;
}

export interface ListImportRowsQuery extends PaginationQuery {
  actor: ActorContext;
  jobId: string;
  status?: ImportRowStatus;
  plannedAction?: ImportPlannedAction;
  errorCode?: string;
  errorField?: string;
  search?: string;
  sortBy?: 'rowNumber' | 'status' | 'plannedAction';
  sortOrder?: 'asc' | 'desc';
}

export interface UpdateImportRowInput {
  actor: ActorContext;
  jobId: string;
  rowId: string;
  fields: Partial<StudentImportRowFields> | Partial<TeacherImportRowFields> | Record<string, unknown>;
}

export interface RemoveImportRowInput {
  actor: ActorContext;
  jobId: string;
  rowId: string;
}

export interface RemoveErrorRowsInput {
  actor: ActorContext;
  jobId: string;
}

export interface CommitImportInput {
  actor: ActorContext;
  jobId: string;
  skipErrorRows?: boolean;
}

export interface CancelImportInput {
  actor: ActorContext;
  jobId: string;
}

export interface RetrieveImportCredentialsInput {
  actor: ActorContext;
  jobId: string;
}

export interface TeacherCredentialItem {
  rowNumber: number;
  name: string;
  email: string;
  temporaryPassword: string;
}

export interface RetrieveImportCredentialsResponse {
  alreadyRetrieved: boolean;
  credentials: TeacherCredentialItem[];
}

// Audit Contracts
export enum AuditAction {
  // Departments, Clusters, Batches, Branches
  DEPARTMENT_CREATED = 'DEPARTMENT_CREATED',
  DEPARTMENT_UPDATED = 'DEPARTMENT_UPDATED',
  DEPARTMENT_STATUS_CHANGED = 'DEPARTMENT_STATUS_CHANGED',
  BRANCH_CREATED = 'BRANCH_CREATED',
  BRANCH_UPDATED = 'BRANCH_UPDATED',
  BRANCH_STATUS_CHANGED = 'BRANCH_STATUS_CHANGED',
  CLUSTER_CREATED = 'CLUSTER_CREATED',
  CLUSTER_UPDATED = 'CLUSTER_UPDATED',
  CLUSTER_STATUS_CHANGED = 'CLUSTER_STATUS_CHANGED',
  BATCH_CREATED = 'BATCH_CREATED',
  BATCH_UPDATED = 'BATCH_UPDATED',
  BATCH_STATUS_CHANGED = 'BATCH_STATUS_CHANGED',
  BATCH_GROUP_CREATED = 'BATCH_GROUP_CREATED',
  BATCH_GROUP_UPDATED = 'BATCH_GROUP_UPDATED',
  BATCH_GROUP_STATUS_CHANGED = 'BATCH_GROUP_STATUS_CHANGED',

  // Students & Teachers
  STUDENT_CREATED = 'STUDENT_CREATED',
  STUDENT_UPDATED = 'STUDENT_UPDATED',
  STUDENT_STATUS_CHANGED = 'STUDENT_STATUS_CHANGED',
  STUDENT_PROVISIONED = 'STUDENT_PROVISIONED',
  STUDENT_CREDENTIALS_RESET = 'STUDENT_CREDENTIALS_RESET',
  TEACHER_CREATED = 'TEACHER_CREATED',
  TEACHER_UPDATED = 'TEACHER_UPDATED',
  TEACHER_STATUS_CHANGED = 'TEACHER_STATUS_CHANGED',
  TEACHER_PROVISIONED = 'TEACHER_PROVISIONED',
  TEACHER_CREDENTIALS_RESET = 'TEACHER_CREDENTIALS_RESET',

  // Imports
  IMPORT_STAGED = 'IMPORT_STAGED',
  IMPORT_COMMIT_STARTED = 'IMPORT_COMMIT_STARTED',
  IMPORT_COMMIT_COMPLETED = 'IMPORT_COMMIT_COMPLETED',
  IMPORT_CANCELLED = 'IMPORT_CANCELLED',
  IMPORT_CREDENTIALS_RETRIEVED = 'IMPORT_CREDENTIALS_RETRIEVED',
  TIMETABLE_IMPORT_STAGED = 'TIMETABLE_IMPORT_STAGED',
  TIMETABLE_IMPORT_COMMIT_STARTED = 'TIMETABLE_IMPORT_COMMIT_STARTED',
  TIMETABLE_IMPORT_COMMIT_COMPLETED = 'TIMETABLE_IMPORT_COMMIT_COMPLETED',
  TIMETABLE_IMPORT_CANCELLED = 'TIMETABLE_IMPORT_CANCELLED',
  GROUP_SUBJECTS_SET = 'GROUP_SUBJECTS_SET',
  GROUP_SUBJECT_ADDED = 'GROUP_SUBJECT_ADDED',
  GROUP_SUBJECTS_SWAPPED = 'GROUP_SUBJECTS_SWAPPED',
}

export interface AuditChange {
  field: string;
  from?: any;
  to?: any;
}

export interface AuditEntryItem {
  id: string;
  occurredAt: string;
  actorId: string;
  actorRole: string;
  action: AuditAction | string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  changes?: AuditChange[] | null;
}

export interface ListAuditEntriesQuery {
  actorId?: string;
  entityType?: string;
  entityId?: string;
  action?: string;
  from?: string; // ISO timestamp
  to?: string;   // ISO timestamp
  page?: number;
  pageSize?: number;
}

export interface ListAuditEntriesInput extends ListAuditEntriesQuery {
  actor: ActorContext;
}

export interface ListAuditEntriesResponse {
  items: AuditEntryItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface GetAuditEntryInput {
  actor: ActorContext;
  id: string;
}

// Admin Lookups for Imports (Task A1)
export interface LookupBatchesByCodesPayload {
  actor: ActorContext;
  codes: string[];
}

export interface LookupBatchItem {
  id: string;
  code: string;
  year: number;
  batchGroup: BatchGroup | null;
  batchGroupId?: string | null;
  batchGroupName?: string | null;
  status: BatchStatus;
}

export interface LookupBatchesByCodesResponse {
  batches: LookupBatchItem[];
}

export interface LookupTeachersByEmailsPayload {
  actor: ActorContext;
  emails: string[];
}

export interface LookupTeacherItem {
  id: string;
  name: string;
  email: string;
  status: UserStatus;
}

export interface LookupTeachersByEmailsResponse {
  teachers: LookupTeacherItem[];
}

