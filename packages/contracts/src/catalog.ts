import { BatchStatus } from './admin';
import { ActorContext } from './auth';

// Message Patterns
export const USER_CATALOG_PATTERNS = {
  BATCHES: {
    LIST: 'user.catalog.batches.list',
    GET: 'user.catalog.batches.get',
  },
  FILTERS: {
    GET: 'user.catalog.filters.get',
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
