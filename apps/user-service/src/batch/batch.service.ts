import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  ActorContext,
  AuditAction,
  AuditChange,
  BatchGroup,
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
import { AuditService } from '../audit/audit.service';

@Injectable()
export class BatchService {
  private readonly logger = new Logger(BatchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService?: AuditService,
  ) {}

  private async executeInTx<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    if (typeof this.prisma.$transaction === 'function') {
      return this.prisma.$transaction(fn);
    }
    return fn(this.prisma);
  }

  private mapResponse(batch: any): BatchResponse {
    return {
      id: batch.id,
      code: batch.code,
      year: batch.year,
      clusterId: batch.clusterId,
      departmentId: batch.departmentId ?? undefined,
      branchId: batch.branchId ?? undefined,
      branch: batch.branch
        ? {
            id: batch.branch.id,
            year: batch.branch.year,
            code: batch.branch.code,
            name: batch.branch.name,
          }
        : undefined,
      batchGroup: batch.batchGroup as BatchGroup | null,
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

    const cluster = await this.prisma.cluster.findUnique({ where: { id: data.clusterId } });
    if (!cluster) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Cluster with ID '${data.clusterId}' not found`,
      });
    }

    let branchId = data.branchId;
    if (branchId) {
      const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
      if (!branch) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Branch with ID '${branchId}' not found`,
        });
      }
      if (branch.status !== 'ACTIVE') {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Cannot assign inactive branch '${branch.code}'`,
        });
      }
      if (branch.year !== cluster.year) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Branch year (${branch.year}) must match cluster year (${cluster.year})`,
        });
      }
    }

    if (data.departmentId) {
      const department = await this.prisma.department.findUnique({ where: { id: data.departmentId } });
      if (!department) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Department with ID '${data.departmentId}' not found`,
        });
      }
      // If branchId was not provided, attempt to auto-link to branch with same code & year
      if (!branchId && this.prisma.branch) {
        const matchingBranch = await this.prisma.branch.findFirst({
          where: { year: cluster.year, code: department.code, status: 'ACTIVE' },
        });
        if (matchingBranch) {
          branchId = matchingBranch.id;
        }
      }
    }

    const created = await this.executeInTx(async (tx) => {
      const batch = await tx.batch.create({
        data: {
          code: data.code,
          year: data.year ?? cluster.year,
          clusterId: data.clusterId,
          departmentId: data.departmentId ?? null,
          branchId: branchId ?? null,
          batchGroup: data.batchGroup ?? null,
          status: (data.status as any) ?? BatchStatus.ACTIVE,
        },
        include: { branch: true },
      });

      if (this.auditService) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.BATCH_CREATED,
            entityType: 'Batch',
            entityId: batch.id,
            summary: `Created batch ${batch.code} (${batch.year})`,
            changes: [
              { field: 'code', to: batch.code },
              { field: 'year', to: batch.year },
              { field: 'clusterId', to: batch.clusterId },
              { field: 'departmentId', to: batch.departmentId },
              { field: 'batchGroup', to: batch.batchGroup },
              { field: 'status', to: batch.status },
            ],
          },
          tx,
        );
      }
      return batch;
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

    const targetClusterId = data.clusterId ?? existing.clusterId;
    let targetClusterYear = existing.year;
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
      targetClusterYear = cluster.year;
    }

    if (data.branchId) {
      const branch = await this.prisma.branch.findUnique({
        where: { id: data.branchId },
      });
      if (!branch) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Branch with ID '${data.branchId}' not found`,
        });
      }
      if (branch.status !== 'ACTIVE') {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Cannot assign inactive branch '${branch.code}'`,
        });
      }
      if (branch.year !== targetClusterYear) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Branch year (${branch.year}) must match cluster year (${targetClusterYear})`,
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

    const changes: AuditChange[] = [];
    if (data.code && data.code !== existing.code) {
      changes.push({ field: 'code', from: existing.code, to: data.code });
    }
    if (data.year !== undefined && data.year !== existing.year) {
      changes.push({ field: 'year', from: existing.year, to: data.year });
    }
    if (data.clusterId && data.clusterId !== existing.clusterId) {
      changes.push({ field: 'clusterId', from: existing.clusterId, to: data.clusterId });
    }
    if (data.departmentId && data.departmentId !== existing.departmentId) {
      changes.push({ field: 'departmentId', from: existing.departmentId, to: data.departmentId });
    }
    if (data.branchId && data.branchId !== existing.branchId) {
      changes.push({ field: 'branchId', from: existing.branchId, to: data.branchId });
    }
    if (data.batchGroup !== undefined && data.batchGroup !== existing.batchGroup) {
      changes.push({ field: 'batchGroup', from: existing.batchGroup, to: data.batchGroup });
    }
    if (data.status && data.status !== existing.status) {
      changes.push({ field: 'status', from: existing.status, to: data.status });
    }

    const updated = await this.executeInTx(async (tx) => {
      const batch = await tx.batch.update({
        where: { id: data.id },
        data: {
          ...(data.code ? { code: data.code } : {}),
          ...(data.year !== undefined ? { year: data.year } : {}),
          ...(data.clusterId ? { clusterId: data.clusterId } : {}),
          ...(data.departmentId ? { departmentId: data.departmentId } : {}),
          ...(data.branchId ? { branchId: data.branchId } : {}),
          ...(data.batchGroup !== undefined ? { batchGroup: data.batchGroup } : {}),
          ...(data.status ? { status: data.status as any } : {}),
        },
        include: { branch: true },
      });

      if (this.auditService && changes.length > 0) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.BATCH_UPDATED,
            entityType: 'Batch',
            entityId: batch.id,
            summary: `Updated batch ${batch.code}`,
            changes,
          },
          tx,
        );
      }
      return batch;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.BATCH.UPDATE}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async setStatus(
    id: string,
    status: BatchStatus,
    actor?: ActorContext,
  ): Promise<BatchResponse> {
    const existing = await this.prisma.batch.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with ID '${id}' not found`,
      });
    }

    const updated = await this.executeInTx(async (tx) => {
      const batch = await tx.batch.update({
        where: { id },
        data: { status: status as any },
      });

      if (this.auditService && actor) {
        await this.auditService.record(
          {
            actor,
            action: AuditAction.BATCH_STATUS_CHANGED,
            entityType: 'Batch',
            entityId: batch.id,
            summary: `Changed status of batch ${batch.code} to ${status}`,
            changes: [
              { field: 'status', from: existing.status, to: status },
            ],
          },
          tx,
        );
      }
      return batch;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.BATCH.SET_STATUS}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async get(id: string): Promise<BatchResponse> {
    const batch = await this.prisma.batch.findUnique({
      where: { id },
      include: { branch: true },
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
    if (query.branchId) where.branchId = query.branchId;
    if (query.status) where.status = query.status;

    const [total, items] = await Promise.all([
      this.prisma.batch.count({ where }),
      this.prisma.batch.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { code: 'asc' },
        include: { branch: true },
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
