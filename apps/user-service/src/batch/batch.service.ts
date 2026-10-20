import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  BatchResponse,
  BatchStatus,
  CreateBatchInput,
  ErrorCode,
  ListBatchesQuery,
  PaginatedResult,
  UpdateBatchInput,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';

@Injectable()
export class BatchService {
  private readonly logger = new Logger(BatchService.name);

  constructor(private readonly prisma: PrismaService) {}

  private mapResponse(batch: {
    id: string;
    code: string;
    year: number;
    clusterId: string;
    departmentId: string;
    batchGroup: string | null;
    status: any;
    createdAt: Date;
    updatedAt: Date;
  }): BatchResponse {
    return {
      id: batch.id,
      code: batch.code,
      year: batch.year,
      clusterId: batch.clusterId,
      departmentId: batch.departmentId,
      batchGroup: batch.batchGroup,
      status: batch.status as BatchStatus,
      createdAt: batch.createdAt.toISOString(),
      updatedAt: batch.updatedAt.toISOString(),
    };
  }

  async create(data: CreateBatchInput): Promise<BatchResponse> {
    const existing = await this.prisma.batch.findUnique({
      where: { code: data.code },
    });

    if (existing) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: `Batch with code '${data.code}' already exists`,
      });
    }

    const [department, cluster] = await Promise.all([
      this.prisma.department.findUnique({ where: { id: data.departmentId } }),
      this.prisma.cluster.findUnique({ where: { id: data.clusterId } }),
    ]);

    if (!department) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Department with ID '${data.departmentId}' not found`,
      });
    }

    if (!cluster) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Cluster with ID '${data.clusterId}' not found`,
      });
    }

    const created = await this.prisma.batch.create({
      data: {
        code: data.code,
        year: data.year,
        clusterId: data.clusterId,
        departmentId: data.departmentId,
        batchGroup: data.batchGroup ?? null,
        status: (data.status as any) ?? BatchStatus.ACTIVE,
      },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.BATCH.CREATE}, entityId: ${created.id}`,
    );
    return this.mapResponse(created);
  }

  async update(data: UpdateBatchInput): Promise<BatchResponse> {
    const existing = await this.prisma.batch.findUnique({
      where: { id: data.id },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with ID '${data.id}' not found`,
      });
    }

    if (data.departmentId) {
      const department = await this.prisma.department.findUnique({
        where: { id: data.departmentId },
      });
      if (!department) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Department with ID '${data.departmentId}' not found`,
        });
      }
    }

    if (data.clusterId) {
      const cluster = await this.prisma.cluster.findUnique({
        where: { id: data.clusterId },
      });
      if (!cluster) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Cluster with ID '${data.clusterId}' not found`,
        });
      }
    }

    if (data.code && data.code !== existing.code) {
      const duplicate = await this.prisma.batch.findUnique({
        where: { code: data.code },
      });
      if (duplicate) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Batch with code '${data.code}' already exists`,
        });
      }
    }

    const updated = await this.prisma.batch.update({
      where: { id: data.id },
      data: {
        ...(data.code ? { code: data.code } : {}),
        ...(data.year !== undefined ? { year: data.year } : {}),
        ...(data.clusterId ? { clusterId: data.clusterId } : {}),
        ...(data.departmentId ? { departmentId: data.departmentId } : {}),
        ...(data.batchGroup !== undefined ? { batchGroup: data.batchGroup } : {}),
        ...(data.status ? { status: data.status as any } : {}),
      },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.BATCH.UPDATE}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async setStatus(id: string, status: BatchStatus): Promise<BatchResponse> {
    const existing = await this.prisma.batch.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with ID '${id}' not found`,
      });
    }

    const updated = await this.prisma.batch.update({
      where: { id },
      data: { status: status as any },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.BATCH.SET_STATUS}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async get(id: string): Promise<BatchResponse> {
    const batch = await this.prisma.batch.findUnique({
      where: { id },
    });

    if (!batch) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with ID '${id}' not found`,
      });
    }

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.BATCH.GET}, entityId: ${id}`,
    );
    return this.mapResponse(batch);
  }

  async list(query: ListBatchesQuery): Promise<PaginatedResult<BatchResponse>> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const skip = (page - 1) * pageSize;

    const where: Prisma.BatchWhereInput = {};
    if (query.year !== undefined) where.year = query.year;
    if (query.clusterId) where.clusterId = query.clusterId;
    if (query.departmentId) where.departmentId = query.departmentId;
    if (query.status) where.status = query.status;

    const [total, items] = await Promise.all([
      this.prisma.batch.count({ where }),
      this.prisma.batch.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { code: 'asc' },
      }),
    ]);

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.BATCH.LIST}, count: ${items.length}`,
    );

    return {
      items: items.map((item) => this.mapResponse(item)),
      total,
      page,
      pageSize,
    };
  }
}
