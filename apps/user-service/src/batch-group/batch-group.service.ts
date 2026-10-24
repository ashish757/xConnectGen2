import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  AuditAction,
  BatchGroupResponse,
  BatchGroupStatus,
  CreateBatchGroupInput,
  ErrorCode,
  ListBatchGroupsQuery,
  PaginatedResult,
  SetBatchGroupStatusInput,
  UpdateBatchGroupInput,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class BatchGroupService {
  private readonly logger = new Logger(BatchGroupService.name);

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

  private mapResponse(group: any): BatchGroupResponse {
    return {
      id: group.id,
      name: group.name,
      branchId: group.branchId ?? undefined,
      branch: group.branch
        ? {
            id: group.branch.id,
            code: group.branch.code,
            name: group.branch.name,
          }
        : undefined,
      status: group.status as BatchGroupStatus,
      activeBatchesCount: group._count?.batches ?? 0,
      createdAt: group.createdAt.toISOString(),
      updatedAt: group.updatedAt.toISOString(),
    };
  }

  async create(data: CreateBatchGroupInput): Promise<BatchGroupResponse> {
    const name = data.name.trim();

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
          code: ErrorCode.CONFLICT,
          message: `Cannot assign inactive branch '${branch.code}'`,
        });
      }
    }

    const existing = await this.prisma.batchGroup.findFirst({
      where: {
        branchId: data.branchId ?? null,
        name: { equals: name, mode: 'insensitive' },
      },
    });

    if (existing) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: `Batch group with name '${name}' already exists in this branch`,
      });
    }

    const created = await this.executeInTx(async (tx) => {
      const bg = await tx.batchGroup.create({
        data: {
          name,
          branchId: data.branchId ?? null,
          status: 'ACTIVE',
        },
        include: {
          branch: true,
        },
      });

      if (this.auditService) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.BATCH_GROUP_CREATED,
            entityType: 'BatchGroup',
            entityId: bg.id,
            summary: `Created batch group ${bg.name}`,
            changes: [
              { field: 'name', to: bg.name },
              { field: 'branchId', to: bg.branchId },
            ],
          },
          tx,
        );
      }

      return bg;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.BATCH_GROUP.CREATE}, entityId: ${created.id}`,
    );
    return this.mapResponse(created);
  }

  async update(data: UpdateBatchGroupInput): Promise<BatchGroupResponse> {
    const group = await this.prisma.batchGroup.findUnique({
      where: { id: data.id },
      include: { branch: true },
    });

    if (!group) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch group with ID '${data.id}' not found`,
      });
    }

    const targetName = data.name.trim();
    let targetBranchId = group.branchId;
    if (data.branchId !== undefined) {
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
            code: ErrorCode.CONFLICT,
            message: `Cannot assign inactive branch '${branch.code}'`,
          });
        }
        targetBranchId = data.branchId;
      } else {
        targetBranchId = null;
      }
    }

    if (
      targetName.toLowerCase() !== group.name.toLowerCase() ||
      targetBranchId !== group.branchId
    ) {
      const duplicate = await this.prisma.batchGroup.findFirst({
        where: {
          id: { not: data.id },
          branchId: targetBranchId ?? null,
          name: { equals: targetName, mode: 'insensitive' },
        },
      });

      if (duplicate) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Batch group with name '${targetName}' already exists in this branch`,
        });
      }
    }

    const updated = await this.executeInTx(async (tx) => {
      const res = await tx.batchGroup.update({
        where: { id: data.id },
        data: {
          name: targetName,
          branchId: targetBranchId,
        },
        include: { branch: true },
      });

      if (this.auditService && (targetName !== group.name || targetBranchId !== group.branchId)) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.BATCH_GROUP_UPDATED,
            entityType: 'BatchGroup',
            entityId: res.id,
            summary: `Updated batch group ${res.name}`,
            changes: [
              { field: 'name', from: group.name, to: res.name },
              { field: 'branchId', from: group.branchId, to: res.branchId },
            ],
          },
          tx,
        );
      }

      return res;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.BATCH_GROUP.UPDATE}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async get(id: string): Promise<BatchGroupResponse> {
    const group = await this.prisma.batchGroup.findUnique({
      where: { id },
      include: {
        branch: true,
        _count: {
          select: { batches: { where: { status: 'ACTIVE' } } },
        },
      },
    });

    if (!group) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch group with ID '${id}' not found`,
      });
    }

    return this.mapResponse(group);
  }

  async list(query: ListBatchGroupsQuery): Promise<PaginatedResult<BatchGroupResponse>> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const skip = (page - 1) * pageSize;

    const where: any = {};

    if (query.status) {
      where.status = query.status;
    } else if (!query.includeInactive) {
      where.status = 'ACTIVE';
    }

    if (query.branchId) {
      where.branchId = query.branchId;
    }

    if (query.search) {
      where.name = { contains: query.search.trim(), mode: 'insensitive' };
    }

    const [total, items] = await Promise.all([
      this.prisma.batchGroup.count({ where }),
      this.prisma.batchGroup.findMany({
        where,
        skip,
        take: pageSize,
        include: {
          branch: true,
          _count: {
            select: { batches: { where: { status: 'ACTIVE' } } },
          },
        },
        orderBy: [{ name: 'asc' }],
      }),
    ]);

    return {
      items: items.map((b) => this.mapResponse(b)),
      total,
      page,
      pageSize,
    };
  }

  async setStatus(data: SetBatchGroupStatusInput): Promise<BatchGroupResponse> {
    const group = await this.prisma.batchGroup.findUnique({
      where: { id: data.id },
    });

    if (!group) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch group with ID '${data.id}' not found`,
      });
    }

    if (data.status === BatchGroupStatus.INACTIVE && group.status === 'ACTIVE') {
      const activeBatchesCount = await this.prisma.batch.count({
        where: {
          batchGroupId: data.id,
          status: 'ACTIVE',
        },
      });

      if (activeBatchesCount > 0) {
        throw new RpcException({
          code: ErrorCode.DEPENDENTS_EXIST,
          message: `Cannot deactivate batch group with ${activeBatchesCount} active batch(es)`,
          details: { activeBatchesCount },
        });
      }
    }

    const updated = await this.executeInTx(async (tx) => {
      const res = await tx.batchGroup.update({
        where: { id: data.id },
        data: { status: data.status },
      });

      if (this.auditService) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.BATCH_GROUP_STATUS_CHANGED,
            entityType: 'BatchGroup',
            entityId: res.id,
            summary: `Changed batch group status from ${group.status} to ${res.status}`,
            changes: [{ field: 'status', from: group.status, to: res.status }],
          },
          tx,
        );
      }

      return res;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.BATCH_GROUP.SET_STATUS}, entityId: ${updated.id}, status: ${updated.status}`,
    );
    return this.mapResponse(updated);
  }
}
