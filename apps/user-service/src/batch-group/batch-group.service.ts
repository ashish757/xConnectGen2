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

  private mapResponse(group: {
    id: string;
    name: string;
    status: any;
    createdAt: Date;
    updatedAt: Date;
  }): BatchGroupResponse {
    return {
      id: group.id,
      name: group.name,
      status: group.status as BatchGroupStatus,
      createdAt: group.createdAt.toISOString(),
      updatedAt: group.updatedAt.toISOString(),
    };
  }

  async create(data: CreateBatchGroupInput): Promise<BatchGroupResponse> {
    const name = data.name.trim();

    const existing = await this.prisma.batchGroup.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
      },
    });

    if (existing) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: `Batch group with name '${name}' already exists`,
      });
    }

    const created = await this.executeInTx(async (tx) => {
      const bg = await tx.batchGroup.create({
        data: {
          name,
          status: 'ACTIVE',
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
            changes: [{ field: 'name', to: bg.name }],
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
    });

    if (!group) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch group with ID '${data.id}' not found`,
      });
    }

    const targetName = data.name.trim();

    if (targetName.toLowerCase() !== group.name.toLowerCase()) {
      const duplicate = await this.prisma.batchGroup.findFirst({
        where: {
          id: { not: data.id },
          name: { equals: targetName, mode: 'insensitive' },
        },
      });

      if (duplicate) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Batch group with name '${targetName}' already exists`,
        });
      }
    }

    const updated = await this.executeInTx(async (tx) => {
      const res = await tx.batchGroup.update({
        where: { id: data.id },
        data: { name: targetName },
      });

      if (this.auditService && targetName !== group.name) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.BATCH_GROUP_UPDATED,
            entityType: 'BatchGroup',
            entityId: res.id,
            summary: `Updated batch group ${res.name}`,
            changes: [{ field: 'name', from: group.name, to: res.name }],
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

    if (query.search) {
      where.name = { contains: query.search.trim(), mode: 'insensitive' };
    }

    const [total, items] = await Promise.all([
      this.prisma.batchGroup.count({ where }),
      this.prisma.batchGroup.findMany({
        where,
        skip,
        take: pageSize,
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
