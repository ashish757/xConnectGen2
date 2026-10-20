import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  BatchStatus,
  CatalogBatchDetail,
  CatalogBatchItem,
  CatalogFiltersResponse,
  ErrorCode,
  ListCatalogBatchesQuery,
  PaginatedResult,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);

  constructor(private readonly prisma: PrismaService) {}

  async listBatches(
    query: Omit<ListCatalogBatchesQuery, 'actor'>,
  ): Promise<PaginatedResult<CatalogBatchItem>> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(200, Math.max(1, query.pageSize || 50));
    const skip = (page - 1) * pageSize;

    const where: Prisma.BatchWhereInput = {
      status: BatchStatus.ACTIVE,
    };

    if (query.year !== undefined) {
      where.year = query.year;
    }
    if (query.departmentId) {
      where.departmentId = query.departmentId;
    }
    if (query.clusterId) {
      where.clusterId = query.clusterId;
    }

    const [total, items] = await Promise.all([
      this.prisma.batch.count({ where }),
      this.prisma.batch.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: [
          { year: 'asc' },
          { cluster: { name: 'asc' } },
          { code: 'asc' },
        ],
        select: {
          id: true,
          code: true,
          year: true,
          batchGroup: true,
          cluster: {
            select: {
              id: true,
              name: true,
            },
          },
          department: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
        },
      }),
    ]);

    this.logger.log(
      `Operation: ${USER_CATALOG_PATTERNS.BATCHES.LIST}, count: ${items.length}`,
    );

    return {
      items: items.map((batch) => ({
        id: batch.id,
        code: batch.code,
        year: batch.year,
        batchGroup: batch.batchGroup,
        cluster: {
          id: batch.cluster.id,
          name: batch.cluster.name,
        },
        department: {
          id: batch.department.id,
          code: batch.department.code,
          name: batch.department.name,
        },
      })),
      total,
      page,
      pageSize,
    };
  }

  async getBatch(id: string): Promise<CatalogBatchDetail> {
    const batch = await this.prisma.batch.findUnique({
      where: { id },
      select: {
        id: true,
        code: true,
        year: true,
        batchGroup: true,
        status: true,
        cluster: {
          select: {
            id: true,
            name: true,
          },
        },
        department: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
      },
    });

    if (!batch) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with ID '${id}' not found`,
      });
    }

    this.logger.log(
      `Operation: ${USER_CATALOG_PATTERNS.BATCHES.GET}, entityId: ${id}`,
    );

    return {
      id: batch.id,
      code: batch.code,
      year: batch.year,
      batchGroup: batch.batchGroup,
      status: batch.status as BatchStatus,
      cluster: {
        id: batch.cluster.id,
        name: batch.cluster.name,
      },
      department: {
        id: batch.department.id,
        code: batch.department.code,
        name: batch.department.name,
      },
    };
  }

  async getFilters(): Promise<CatalogFiltersResponse> {
    const [departments, clusters] = await Promise.all([
      this.prisma.department.findMany({
        select: {
          id: true,
          code: true,
          name: true,
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.cluster.findMany({
        select: {
          id: true,
          year: true,
          name: true,
        },
        orderBy: [{ year: 'asc' }, { name: 'asc' }],
      }),
    ]);

    this.logger.log(`Operation: ${USER_CATALOG_PATTERNS.FILTERS.GET}`);

    return {
      departments,
      clusters,
    };
  }
}
