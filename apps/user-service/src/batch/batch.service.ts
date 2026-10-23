import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  ActorContext,
  AuditAction,
  AuditChange,
  BatchResponse,
  BatchStatus,
  BatchStructureCheckReport,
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
      cluster: batch.cluster
        ? {
            id: batch.cluster.id,
            year: batch.cluster.year,
            name: batch.cluster.name,
            displayLabel: `${batch.cluster.name} (Year ${batch.cluster.year})`,
          }
        : undefined,
      departmentId: batch.departmentId ?? undefined,
      branchId: batch.branchId ?? undefined,
      branch: batch.branch
        ? {
            id: batch.branch.id,
            code: batch.branch.code,
            name: batch.branch.name,
          }
        : undefined,
      batchGroupId: batch.batchGroupId ?? undefined,
      batchGroup: batch.batchGroup
        ? {
            id: batch.batchGroup.id,
            name: batch.batchGroup.name,
          }
        : batch.batchGroupOld ?? null,
      status: batch.status as BatchStatus,
      createdAt: batch.createdAt.toISOString(),
      updatedAt: batch.updatedAt.toISOString(),
    };
  }

  async create(data: CreateBatchInput): Promise<BatchResponse> {
    if ((data as any).year !== undefined) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Year cannot be specified directly on batches; it is derived from the selected cluster',
      });
    }

    const existing = await this.prisma.batch.findUnique({
      where: { code: data.code },
    });

    if (existing) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: `Batch with code '${data.code}' already exists`,
      });
    }

    const cluster = await this.prisma.cluster.findUnique({
      where: { id: data.clusterId },
    });
    if (!cluster) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Cluster with ID '${data.clusterId}' not found`,
      });
    }
    if (cluster.status === 'INACTIVE') {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: `Cannot assign inactive cluster '${cluster.name}'`,
      });
    }

    let branchId = data.branchId;
    if (branchId) {
      const branch = await this.prisma.branch.findUnique({
        where: { id: branchId },
      });
      if (!branch) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Branch with ID '${branchId}' not found`,
        });
      }
      if (branch.status !== 'ACTIVE') {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Cannot assign inactive branch '${branch.code}'`,
        });
      }
    } else if (data.departmentId) {
      // Backwards compatibility fallback if legacy departmentId provided
      const dept = await this.prisma.department.findUnique({
        where: { id: data.departmentId },
      });
      if (dept) {
        const matchingBranch = await this.prisma.branch.findFirst({
          where: { code: dept.code, status: 'ACTIVE' },
        });
        if (matchingBranch) {
          branchId = matchingBranch.id;
        }
      }
    }

    if (!branchId) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'A valid active branchId is required to create a batch',
      });
    }

    const branchSubgroupsCount = await this.prisma.batchGroup.count({
      where: { branchId, status: 'ACTIVE' },
    });

    let batchGroupId = data.batchGroupId;
    if (branchSubgroupsCount === 0) {
      if (batchGroupId) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'This branch does not have subgroups; batches in this branch cannot be assigned a group',
        });
      }
      batchGroupId = undefined;
    } else if (batchGroupId) {
      const bg = await this.prisma.batchGroup.findUnique({
        where: { id: batchGroupId },
      });
      if (!bg) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Batch group with ID '${batchGroupId}' not found`,
        });
      }
      if (bg.status === 'INACTIVE') {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Cannot assign inactive batch group '${bg.name}'`,
        });
      }
      if (bg.branchId && bg.branchId !== branchId) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Subgroup '${bg.name}' does not belong to the selected branch`,
        });
      }
    }

    const derivedYear = cluster.year;

    const created = await this.executeInTx(async (tx) => {
      const batch = await tx.batch.create({
        data: {
          code: data.code,
          year: derivedYear,
          clusterId: data.clusterId,
          departmentId: data.departmentId ?? null,
          branchId,
          batchGroupId: batchGroupId ?? null,
          status: (data.status as any) ?? BatchStatus.ACTIVE,
        },
        include: {
          branch: true,
          cluster: true,
          batchGroup: true,
        },
      });

      if (this.auditService) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.BATCH_CREATED,
            entityType: 'Batch',
            entityId: batch.id,
            summary: `Created batch ${batch.code} (Year ${batch.year})`,
            changes: [
              { field: 'code', to: batch.code },
              { field: 'year', to: batch.year },
              { field: 'clusterId', to: batch.clusterId },
              { field: 'branchId', to: batch.branchId },
              { field: 'batchGroupId', to: batch.batchGroupId },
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
    if ((data as any).year !== undefined) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Year cannot be updated directly on batches; it is derived from the selected cluster',
      });
    }

    const existing = await this.prisma.batch.findUnique({
      where: { id: data.id },
      include: { cluster: true, branch: true, batchGroup: true },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with ID '${data.id}' not found`,
      });
    }

    let targetClusterId = existing.clusterId;
    let targetYear = existing.year;

    if (data.clusterId && data.clusterId !== existing.clusterId) {
      const cluster = await this.prisma.cluster.findUnique({
        where: { id: data.clusterId },
      });
      if (!cluster) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Cluster with ID '${data.clusterId}' not found`,
        });
      }
      if (cluster.status === 'INACTIVE') {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Cannot move batch to inactive cluster '${cluster.name}'`,
        });
      }
      targetClusterId = cluster.id;
      targetYear = cluster.year;
    }

    let targetBranchId = existing.branchId;
    if (data.branchId && data.branchId !== existing.branchId) {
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
          code: ErrorCode.CONFLICT,
          message: `Cannot assign inactive branch '${branch.code}'`,
        });
      }
      targetBranchId = branch.id;
    }

    let targetBatchGroupId = existing.batchGroupId;
    if (data.batchGroupId !== undefined && data.batchGroupId !== existing.batchGroupId) {
      if (data.batchGroupId) {
        const bg = await this.prisma.batchGroup.findUnique({
          where: { id: data.batchGroupId },
        });
        if (!bg) {
          throw new RpcException({
            code: ErrorCode.NOT_FOUND,
            message: `Batch group with ID '${data.batchGroupId}' not found`,
          });
        }
        if (bg.status === 'INACTIVE') {
          throw new RpcException({
            code: ErrorCode.CONFLICT,
            message: `Cannot assign inactive batch group '${bg.name}'`,
          });
        }
        targetBatchGroupId = bg.id;
      } else {
        targetBatchGroupId = null;
      }
    }

    if (targetBatchGroupId && (data.batchGroupId !== undefined || targetBranchId !== existing.branchId)) {
      const branchSubgroupsCount = await this.prisma.batchGroup.count({
        where: { branchId: targetBranchId, status: 'ACTIVE' },
      });
      if (branchSubgroupsCount === 0) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'This branch does not have subgroups; batches in this branch cannot be assigned a group',
        });
      }
      const bg = await this.prisma.batchGroup.findUnique({
        where: { id: targetBatchGroupId },
      });
      if (bg?.branchId && bg.branchId !== targetBranchId) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Subgroup '${bg.name}' does not belong to the selected branch`,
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
    if (targetClusterId !== existing.clusterId) {
      changes.push({ field: 'clusterId', from: existing.clusterId, to: targetClusterId });
    }
    if (targetYear !== existing.year) {
      changes.push({ field: 'year', from: existing.year, to: targetYear });
    }
    if (targetBranchId !== existing.branchId) {
      changes.push({ field: 'branchId', from: existing.branchId, to: targetBranchId });
    }
    if (targetBatchGroupId !== existing.batchGroupId) {
      changes.push({ field: 'batchGroupId', from: existing.batchGroupId, to: targetBatchGroupId });
    }
    if (data.status && data.status !== existing.status) {
      changes.push({ field: 'status', from: existing.status, to: data.status });
    }

    const updated = await this.executeInTx(async (tx) => {
      const batch = await tx.batch.update({
        where: { id: data.id },
        data: {
          ...(data.code ? { code: data.code } : {}),
          year: targetYear,
          clusterId: targetClusterId,
          branchId: targetBranchId,
          batchGroupId: targetBatchGroupId,
          ...(data.status ? { status: data.status as any } : {}),
        },
        include: {
          branch: true,
          cluster: true,
          batchGroup: true,
        },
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
      include: { branch: true, cluster: true, batchGroup: true },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with ID '${id}' not found`,
      });
    }

    if (status === BatchStatus.INACTIVE && existing.status === BatchStatus.ACTIVE) {
      const activeStudentsCount = await this.prisma.student.count({
        where: {
          batchId: id,
          status: 'ACTIVE',
        },
      });

      if (activeStudentsCount > 0) {
        throw new RpcException({
          code: ErrorCode.DEPENDENTS_EXIST,
          message: `Cannot deactivate batch with ${activeStudentsCount} active student(s)`,
          details: { activeStudentsCount },
        });
      }
    }

    if (status === BatchStatus.ACTIVE && existing.status === BatchStatus.INACTIVE) {
      if (existing.branch && existing.branch.status !== 'ACTIVE') {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Cannot reactivate batch because its branch '${existing.branch.code}' is inactive`,
        });
      }
      if (existing.cluster && existing.cluster.status !== 'ACTIVE') {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Cannot reactivate batch because its cluster '${existing.cluster.name}' is inactive`,
        });
      }
      if (existing.batchGroup && existing.batchGroup.status !== 'ACTIVE') {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Cannot reactivate batch because its batch group '${existing.batchGroup.name}' is inactive`,
        });
      }
    }

    const updated = await this.executeInTx(async (tx) => {
      const batch = await tx.batch.update({
        where: { id },
        data: { status: status as any },
        include: { branch: true, cluster: true, batchGroup: true },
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
      include: { branch: true, cluster: true, batchGroup: true },
    });

    if (!batch) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with ID '${id}' not found`,
      });
    }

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
    if (query.batchGroupId) where.batchGroupId = query.batchGroupId;

    if (query.status) {
      where.status = query.status as any;
    } else if (!query.includeInactive) {
      where.status = 'ACTIVE';
    }

    if (query.search) {
      where.code = { contains: query.search.trim(), mode: 'insensitive' };
    }

    const [total, items] = await Promise.all([
      this.prisma.batch.count({ where }),
      this.prisma.batch.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: [{ year: 'asc' }, { code: 'asc' }],
        include: { branch: true, cluster: true, batchGroup: true },
      }),
    ]);

    return {
      items: items.map((item) => this.mapResponse(item)),
      total,
      page,
      pageSize,
    };
  }

  async structureCheck(): Promise<BatchStructureCheckReport> {
    const batches = await this.prisma.batch.findMany({
      include: {
        branch: true,
        cluster: true,
        batchGroup: true,
      },
    });

    const inactiveBranchBatches: Array<{ batchId: string; batchCode: string; branchId: string }> = [];
    const inactiveClusterBatches: Array<{ batchId: string; batchCode: string; clusterId: string }> = [];
    const inactiveGroupBatches: Array<{ batchId: string; batchCode: string; batchGroupId: string }> = [];
    const yearMismatchBatches: Array<{ batchId: string; batchCode: string; batchYear: number; clusterYear: number }> = [];

    for (const b of batches) {
      if (b.branch && b.branch.status !== 'ACTIVE') {
        inactiveBranchBatches.push({ batchId: b.id, batchCode: b.code, branchId: b.branch.id });
      }
      if (b.cluster && b.cluster.status !== 'ACTIVE') {
        inactiveClusterBatches.push({ batchId: b.id, batchCode: b.code, clusterId: b.cluster.id });
      }
      if (b.batchGroup && b.batchGroup.status !== 'ACTIVE') {
        inactiveGroupBatches.push({ batchId: b.id, batchCode: b.code, batchGroupId: b.batchGroup.id });
      }
      if (b.cluster && b.year !== b.cluster.year) {
        yearMismatchBatches.push({ batchId: b.id, batchCode: b.code, batchYear: b.year, clusterYear: b.cluster.year });
      }
    }

    const teachersWithoutDept = await this.prisma.teacher.findMany({
      where: { departmentId: null },
      select: { id: true, name: true, email: true },
    });

    return {
      inactiveBranchBatches,
      inactiveClusterBatches,
      inactiveGroupBatches,
      yearMismatchBatches,
      teachersWithoutDepartment: teachersWithoutDept.map((t) => ({
        teacherId: t.id,
        name: t.name,
        email: t.email,
      })),
      subjectsWithoutDepartment: [],
    };
  }
}
