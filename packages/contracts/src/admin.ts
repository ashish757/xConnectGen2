import { ActorContext } from './auth';

// Message Patterns
export const USER_ADMIN_PATTERNS = {
  DEPARTMENT: {
    CREATE: 'user.admin.department.create',
    UPDATE: 'user.admin.department.update',
    GET: 'user.admin.department.get',
    LIST: 'user.admin.department.list',
  },
  CLUSTER: {
    CREATE: 'user.admin.cluster.create',
    UPDATE: 'user.admin.cluster.update',
    GET: 'user.admin.cluster.get',
    LIST: 'user.admin.cluster.list',
  },
  BATCH: {
    CREATE: 'user.admin.batch.create',
    UPDATE: 'user.admin.batch.update',
    GET: 'user.admin.batch.get',
    LIST: 'user.admin.batch.list',
    SET_STATUS: 'user.admin.batch.set-status',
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
    SET_STATUS: 'user.admin.teacher.set-status',
    PROVISION: 'user.admin.teacher.provision',
    RESET_CREDENTIALS: 'user.admin.teacher.reset-credentials',
  },
} as const;

export const USER_ADMIN_MESSAGES = USER_ADMIN_PATTERNS;

// Shared Enums
export enum BatchStatus {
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
  createdAt: string;
  updatedAt: string;
}

export interface ListDepartmentsQuery extends PaginationQuery {
  actor: ActorContext;
  search?: string;
}

// Cluster Contracts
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

export interface ClusterResponse {
  id: string;
  year: number;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface ListClustersQuery extends PaginationQuery {
  actor: ActorContext;
  year?: number;
}

// Batch Contracts
export interface CreateBatchInput {
  actor: ActorContext;
  code: string;
  year: number;
  clusterId: string;
  departmentId: string;
  batchGroup?: string | null;
  status?: BatchStatus;
}

export interface UpdateBatchInput {
  actor: ActorContext;
  id: string;
  code?: string;
  year?: number;
  clusterId?: string;
  departmentId?: string;
  batchGroup?: string | null;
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
  departmentId: string;
  batchGroup?: string | null;
  status: BatchStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ListBatchesQuery extends PaginationQuery {
  actor: ActorContext;
  year?: number;
  clusterId?: string;
  departmentId?: string;
  status?: BatchStatus;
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
  subGroup?: SubGroup | null;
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
}

// Teacher Contracts
export interface CreateTeacherInput {
  actor: ActorContext;
  name: string;
  email: string;
  employeeId?: string | null;
  phone?: string | null;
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
  employeeId?: string | null;
  phone?: string | null;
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
  employeeId?: string | null;
  phone?: string | null;
  status: UserStatus;
  provisioningStatus: ProvisioningStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ListTeachersQuery extends PaginationQuery {
  actor: ActorContext;
  status?: UserStatus;
  provisioningStatus?: ProvisioningStatus;
  search?: string;
}
