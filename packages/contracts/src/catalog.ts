import { BatchStatus, SubGroup } from './admin';
import { ActorContext } from './auth';

// Message Patterns
export const USER_CATALOG_PATTERNS = {
  BATCHES: {
    LIST: 'user.catalog.batches.list',
    GET: 'user.catalog.batches.get',
    GET_STUDENTS: 'user.catalog.batches.students',
  },
  FILTERS: {
    GET: 'user.catalog.filters.get',
  },
  STUDENTS: {
    GET_PROFILE: 'user.catalog.students.profile',
  },
} as const;

export const USER_CATALOG_MESSAGES = USER_CATALOG_PATTERNS;

// Query Interfaces
export interface ListCatalogBatchesQuery {
  actor: ActorContext;
  year?: number;
  departmentId?: string;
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
}

export interface CatalogBatchDepartment {
  id: string;
  code: string;
  name: string;
}

export interface CatalogBatchItem {
  id: string;
  code: string;
  year: number;
  batchGroup: string | null;
  cluster: CatalogBatchCluster;
  department: CatalogBatchDepartment;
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
}

export interface StudentProfileDetail {
  id: string;
  admissionNumber: string;
  name: string;
  collegeEmail: string;
  batchId: string;
  subGroup?: SubGroup | null;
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

