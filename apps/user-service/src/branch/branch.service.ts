import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  AuditAction,
  BranchResponse,
  BranchStatus,
  CreateBranchInput,
  ErrorCode,
  ListBranchesQuery,
  PaginatedResult,
  SetBranchStatusInput,
  UpdateBranchInput,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class BranchService {
  private readonly logger = new Logger(BranchService.name);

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

  private mapResponse(branch: {
    id: string;
    year: number;
    name: string;
    code: string;
    status: any;
    createdAt: Date;
    updatedAt: Date;
  }): BranchResponse {
    return {
      id: branch.id,
      year: branch.year,
      name: branch.name,
      code: branch.code,
      status: branch.status as BranchStatus,
      createdAt: branch.createdAt.toISOString(),
      updatedAt: branch.updatedAt.toISOString(),
    };
  }

  async create(data: CreateBranchInput): Promise<BranchResponse> {
    const code = data.code.trim().toUpperCase();
    const name = data.name.trim();

    const existing = await this.prisma.branch.findFirst({
      where: {
        year: data.year,
        OR: [{ code }, { name }],
      },
    });

    if (existing) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message:
          existing.code === code
            ? `Branch with code '${code}' already exists in Year ${data.year}`
            : `Branch with name '${name}' already exists in Year ${data.year}`,
      });
    }

    const created = await this.executeInTx(async (tx) => {
      const branch = await tx.branch.create({
        data: {
          year: data.year,
          code,
          name,
          status: 'ACTIVE',
        },
      });

      if (this.auditService) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.BRANCH_CREATED,
            entityType: 'Branch',
            entityId: branch.id,
            summary: `Created branch ${branch.name} (${branch.code}) for Year ${branch.year}`,
            changes: [
              { field: 'year', to: branch.year },
              { field: 'code', to: branch.code },
              { field: 'name', to: branch.name },
            ],
          },
          tx,
        );
      }

      return branch;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.BRANCH.CREATE}, entityId: ${created.id}`,
    );
    return this.mapResponse(created);
  }

  async update(data: UpdateBranchInput): Promise<BranchResponse> {
    const branch = await this.prisma.branch.findUnique({
      where: { id: data.id },
    });

    if (!branch) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Branch with id '${data.id}' not found`,
      });
    }

    const targetYear = data.year ?? branch.year;
    const targetCode = data.code ? data.code.trim().toUpperCase() : branch.code;
    const targetName = data.name ? data.name.trim() : branch.name;

    if (data.code || data.name || data.year) {
      const existing = await this.prisma.branch.findFirst({
        where: {
          id: { not: data.id },
          year: targetYear,
          OR: [{ code: targetCode }, { name: targetName }],
        },
      });

      if (existing) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message:
            existing.code === targetCode
              ? `Branch with code '${targetCode}' already exists in Year ${targetYear}`
              : `Branch with name '${targetName}' already exists in Year ${targetYear}`,
        });
      }
    }

    const updated = await this.executeInTx(async (tx) => {
      const changes: any[] = [];
      if (data.name && data.name.trim() !== branch.name) {
        changes.push({ field: 'name', from: branch.name, to: targetName });
      }
      if (data.code && data.code.trim().toUpperCase() !== branch.code) {
        changes.push({ field: 'code', from: branch.code, to: targetCode });
      }
      if (data.year && data.year !== branch.year) {
        changes.push({ field: 'year', from: branch.year, to: targetYear });
      }

      const res = await tx.branch.update({
        where: { id: data.id },
        data: {
          name: targetName,
          code: targetCode,
          year: targetYear,
        },
      });

      if (this.auditService && changes.length > 0) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.BRANCH_UPDATED,
            entityType: 'Branch',
            entityId: res.id,
            summary: `Updated branch ${res.name} (${res.code})`,
            changes,
          },
          tx,
        );
      }

      return res;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.BRANCH.UPDATE}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async get(id: string): Promise<BranchResponse> {
    const branch = await this.prisma.branch.findUnique({
      where: { id },
    });

    if (!branch) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Branch with id '${id}' not found`,
      });
    }

    return this.mapResponse(branch);
  }

  async list(query: ListBranchesQuery): Promise<PaginatedResult<BranchResponse>> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const skip = (page - 1) * pageSize;

    const where: any = {};

    if (query.year) {
      where.year = query.year;
    }

    if (query.status) {
      where.status = query.status;
    } else if (!query.includeInactive) {
      where.status = 'ACTIVE';
    }

    if (query.search) {
      where.OR = [
        { code: { contains: query.search.trim(), mode: 'insensitive' } },
        { name: { contains: query.search.trim(), mode: 'insensitive' } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.branch.count({ where }),
      this.prisma.branch.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: [{ year: 'asc' }, { code: 'asc' }],
      }),
    ]);

    return {
      items: items.map((b) => this.mapResponse(b)),
      total,
      page,
      pageSize,
    };
  }

  async setStatus(data: SetBranchStatusInput): Promise<BranchResponse> {
    const branch = await this.prisma.branch.findUnique({
      where: { id: data.id },
    });

    if (!branch) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Branch with id '${data.id}' not found`,
      });
    }

    if (data.status === BranchStatus.INACTIVE && branch.status === 'ACTIVE') {
      const activeBatchesCount = this.prisma.batch
        ? await this.prisma.batch.count({
            where: {
              branchId: data.id,
              status: 'ACTIVE',
            },
          })
        : 0;

      if (activeBatchesCount > 0) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Cannot deactivate branch with ${activeBatchesCount} active batch(es)`,
          details: { activeBatchesCount },
        });
      }
    }

    const updated = await this.executeInTx(async (tx) => {
      const res = await tx.branch.update({
        where: { id: data.id },
        data: { status: data.status },
      });

      if (this.auditService) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.BRANCH_STATUS_CHANGED,
            entityType: 'Branch',
            entityId: res.id,
            summary: `Changed branch status from ${branch.status} to ${res.status}`,
            changes: [{ field: 'status', from: branch.status, to: res.status }],
          },
          tx,
        );
      }

      return res;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.BRANCH.SET_STATUS}, entityId: ${updated.id}, status: ${updated.status}`,
    );
    return this.mapResponse(updated);
  }
}
