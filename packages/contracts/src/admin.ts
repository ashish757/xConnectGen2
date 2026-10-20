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
  },
  TEACHER: {
    CREATE: 'user.admin.teacher.create',
    UPDATE: 'user.admin.teacher.update',
    GET: 'user.admin.teacher.get',
    LIST: 'user.admin.teacher.list',
    SET_STATUS: 'user.admin.teacher.set-status',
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
  id: string;
}

// Department Contracts
export interface CreateDepartmentInput {
  name: string;
  code: string;
}

export interface UpdateDepartmentInput {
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
  search?: string;
}

// Cluster Contracts
export interface CreateClusterInput {
  year: number;
  name: string;
}

export interface UpdateClusterInput {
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
  year?: number;
}

// Batch Contracts
export interface CreateBatchInput {
  code: string;
  year: number;
  clusterId: string;
  departmentId: string;
  batchGroup?: string | null;
  status?: BatchStatus;
}

export interface UpdateBatchInput {
  id: string;
  code?: string;
  year?: number;
  clusterId?: string;
  departmentId?: string;
  batchGroup?: string | null;
  status?: BatchStatus;
}

export interface SetBatchStatusInput {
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
  year?: number;
  clusterId?: string;
  departmentId?: string;
  status?: BatchStatus;
}

// Student Contracts (Profile only - no passwords)
export interface CreateStudentInput {
  admissionNumber: string;
  name: string;
  phone: string;
  collegeEmail: string;
  batchId: string;
  subGroup?: SubGroup | null;
  status?: UserStatus;
}

export interface UpdateStudentInput {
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
  createdAt: string;
  updatedAt: string;
}

export interface ListStudentsQuery extends PaginationQuery {
  batchId?: string;
  subGroup?: SubGroup;
  status?: UserStatus;
  search?: string;
}

// Teacher Contracts
export interface CreateTeacherInput {
  name: string;
  email: string;
  employeeId?: string | null;
  phone?: string | null;
  status?: UserStatus;
}

export interface UpdateTeacherInput {
  id: string;
  name?: string;
  email?: string;
  employeeId?: string | null;
  phone?: string | null;
  status?: UserStatus;
}

export interface SetTeacherStatusInput {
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
  createdAt: string;
  updatedAt: string;
}

export interface ListTeachersQuery extends PaginationQuery {
  status?: UserStatus;
  search?: string;
}
