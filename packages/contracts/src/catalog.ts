import { BatchGroup, BatchStatus, SubGroup } from './admin';
import { ActorContext } from './auth';

// Message Patterns
export const USER_CATALOG_PATTERNS = {
  BATCHES: {
    LIST: 'user.catalog.batches.list',
    GET: 'user.catalog.batches.get',
    GET_STUDENTS: 'user.catalog.batches.students',
  },
  BRANCHES: {
    LIST: 'user.catalog.branches.list',
  },
  DEPARTMENTS: {
    LIST: 'user.catalog.departments.list',
    BY_IDS: 'user.catalog.departments.by-ids',
  },
  BATCH_GROUPS: {
    LIST: 'user.catalog.batch-groups.list',
    BY_IDS: 'user.catalog.batch-groups.by-ids',
  },
  ROSTER: {
    GET: 'user.catalog.roster.get',
  },
  STUDENT: {
    ME: 'user.catalog.student.me',
  },
  TEACHERS: {
    BY_IDS: 'user.catalog.teachers.by-ids',
    BY_SHORT_CODES: 'user.catalog.teachers.by-short-codes',
  },
  FILTERS: {
    GET: 'user.catalog.filters.get',
  },
  STUDENTS: {
    GET_PROFILE: 'user.catalog.students.profile',
  },
  SECTIONS: {
    SET_BATCH: 'user.catalog.sections.set-batch',
    LIST_BATCH: 'user.catalog.sections.list-batch',
    GET_PARTITIONS: 'user.catalog.sections.get-partitions',
  },
} as const;

export const USER_CATALOG_MESSAGES = USER_CATALOG_PATTERNS;

export interface StudentSectionDto {
  partition: string;
  code: string;
}

export interface SetBatchSectionsPayload {
  actor: ActorContext;
  batchId: string;
  partition: string;
  assignments: Array<{
    studentId: string;
    code: string | null;
  }>;
}

export interface ListBatchSectionsQuery {
  actor: ActorContext;
  batchId: string;
  partition: string;
}

export interface BatchSectionDetail {
  code: string;
  studentCount: number;
  students: Array<{
    id: string;
    name: string;
    admissionNumber: string;
  }>;
}

export interface ListBatchSectionsResponse {
  partition: string;
  sections: BatchSectionDetail[];
  unassignedStudents: Array<{
    id: string;
    name: string;
    admissionNumber: string;
  }>;
}

export interface GetBatchPartitionsQuery {
  actor: ActorContext;
  batchId: string;
}

export interface BatchPartitionSummary {
  partition: string;
  sections: Array<{
    code: string;
    studentCount: number;
  }>;
}

export interface GetBatchPartitionsResponse {
  partitions: BatchPartitionSummary[];
}

// Query Interfaces
export interface ListCatalogBatchesQuery {
  actor: ActorContext;
  year?: number;
  departmentId?: string;
  branchId?: string;
  clusterId?: string;
  page?: number;
  pageSize?: number;
}

export interface GetCatalogBatchQuery {
  actor: ActorContext;
  id: string;
}

export interface GetCatalogFiltersQuery {
  actor: ActorContext;
}

// Response Shapes
export interface CatalogBatchCluster {
  id: string;
  name: string;
  year?: number;
}

export interface CatalogBatchDepartment {
  id: string;
  code: string;
  name: string;
}

export interface CatalogBatchBranch {
  id: string;
  code: string;
  name: string;
}

export interface CatalogBatchGroupItem {
  id: string;
  name: string;
}

export interface CatalogBatchItem {
  id: string;
  code: string;
  year: number;
  batchGroupId?: string;
  batchGroup?: CatalogBatchGroupItem | BatchGroup | string | null;
  cluster: CatalogBatchCluster;
  department?: CatalogBatchDepartment;
  branch?: CatalogBatchBranch;
  branchId?: string;
}

export interface CatalogBatchDetail extends CatalogBatchItem {
  status: BatchStatus;
}

export interface CatalogFilterDepartment {
  id: string;
  code: string;
  name: string;
}

export interface CatalogFilterCluster {
  id: string;
  year: number;
  name: string;
}

export interface CatalogFiltersResponse {
  departments: CatalogFilterDepartment[];
  clusters: CatalogFilterCluster[];
  branches: CatalogBatchBranch[];
  batchGroups?: CatalogBatchGroupItem[];
}

export interface StudentProfileDetail {
  id: string;
  admissionNumber: string;
  name: string;
  collegeEmail: string;
  batchId: string;
  subGroup?: SubGroup | null;
  sections?: StudentSectionDto[];
  batchCode: string;
  batchYear: number;
}

export interface GetCatalogBatchStudentsQuery {
  actor: ActorContext;
  batchId: string;
}

export interface CatalogBatchStudentItem {
  id: string;
  admissionNumber: string;
  name: string;
  collegeEmail: string;
  subGroup?: SubGroup | null;
  sections?: StudentSectionDto[];
}

// Roster Contracts (Task A1)
export interface GetCatalogRosterQuery {
  actor: ActorContext;
  batchId: string;
  subGroup?: SubGroup | null;
  partition?: string | null;
  code?: string | null;
}

export interface CatalogRosterStudentItem {
  studentId: string;
  admissionNumber: string;
  name: string;
  subGroup: SubGroup | null;
  sections?: StudentSectionDto[];
}

export interface CatalogRosterResponse {
  students: CatalogRosterStudentItem[];
  total: number;
}

// Student Me Contracts (Task A1)
export interface GetStudentMeQuery {
  actor: ActorContext;
}

export interface StudentMeResponse {
  batchId: string;
  batchCode: string;
  batchGroup: BatchGroup | null;
  subGroup: SubGroup | null;
  sections?: StudentSectionDto[];
}

// Teachers By Ids Contracts (Task A1)
export interface GetTeachersByIdsQuery {
  actor: ActorContext;
  teacherIds: string[];
}

export interface CatalogTeacherItem {
  id: string;
  name: string;
  shortCode?: string | null;
  email?: string;
}

export interface CatalogTeachersByIdsResponse {
  teachers: CatalogTeacherItem[];
}

export interface CatalogTeachersByShortCodesQuery {
  actor: ActorContext;
  shortCodes: string[];
}

export interface CatalogTeachersByShortCodesResponse {
  teachers: Array<{
    id: string;
    name: string;
    shortCode: string;
    email: string;
  }>;
}

export interface CatalogBatchGroupsByIdsQuery {
  actor: ActorContext;
  ids: string[];
}

export interface CatalogBatchGroupsByIdsResponse {
  groups: Array<{
    id: string;
    name: string;
    branchId?: string;
  }>;
}

export function formatAcademicYear(year: number): string {
  switch (year) {
    case 1:
      return '1st Year';
    case 2:
      return '2nd Year';
    case 3:
      return '3rd Year';
    case 4:
      return '4th Year';
    default:
      return `Year ${year}`;
  }
}


