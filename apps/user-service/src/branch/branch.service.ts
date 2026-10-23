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
    name: string;
    code: string;
    status: any;
    homeDepartmentId?: string | null;
    homeDepartment?: { id: string; code: string; name: string } | null;
    createdAt: Date;
    updatedAt: Date;
  }): BranchResponse {
    return {
      id: branch.id,
      name: branch.name,
      code: branch.code,
      status: branch.status as BranchStatus,
      homeDepartmentId: branch.homeDepartmentId ?? null,
      homeDepartment: branch.homeDepartment
        ? {
            id: branch.homeDepartment.id,
            code: branch.homeDepartment.code,
            name: branch.homeDepartment.name,
          }
        : null,
      createdAt: branch.createdAt.toISOString(),
      updatedAt: branch.updatedAt.toISOString(),
    };
  }

  async create(data: CreateBranchInput): Promise<BranchResponse> {
    const code = data.code.trim().toUpperCase();
    const name = data.name.trim();

    const existing = await this.prisma.branch.findFirst({
      where: {
        OR: [{ code }, { name }],
      },
    });

    if (existing) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message:
          existing.code === code
            ? `Branch with code '${code}' already exists`
            : `Branch with name '${name}' already exists`,
      });
    }

    if (data.homeDepartmentId) {
      const dept = await this.prisma.department.findUnique({
        where: { id: data.homeDepartmentId },
      });
      if (!dept) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Home department '${data.homeDepartmentId}' not found`,
        });
      }
      if (dept.status === 'INACTIVE') {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Cannot link branch to inactive department '${dept.name}'`,
        });
      }
    }

    const created = await this.executeInTx(async (tx) => {
      const branch = await tx.branch.create({
        data: {
          code,
          name,
          homeDepartmentId: data.homeDepartmentId || null,
          status: 'ACTIVE',
        },
        include: {
          homeDepartment: true,
        },
      });

      if (this.auditService) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.BRANCH_CREATED,
            entityType: 'Branch',
            entityId: branch.id,
            summary: `Created branch ${branch.name} (${branch.code})`,
            changes: [
              { field: 'code', to: branch.code },
              { field: 'name', to: branch.name },
              { field: 'homeDepartmentId', to: branch.homeDepartmentId },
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
      include: { homeDepartment: true },
    });

    if (!branch) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Branch with id '${data.id}' not found`,
      });
    }

    const targetCode = data.code ? data.code.trim().toUpperCase() : branch.code;
    const targetName = data.name ? data.name.trim() : branch.name;
    const targetHomeDepartmentId =
      data.homeDepartmentId !== undefined ? data.homeDepartmentId : branch.homeDepartmentId;

    if (data.code || data.name) {
      const existing = await this.prisma.branch.findFirst({
        where: {
          id: { not: data.id },
          OR: [{ code: targetCode }, { name: targetName }],
        },
      });

      if (existing) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message:
            existing.code === targetCode
              ? `Branch with code '${targetCode}' already exists`
              : `Branch with name '${targetName}' already exists`,
        });
      }
    }

    if (targetHomeDepartmentId) {
      const dept = await this.prisma.department.findUnique({
        where: { id: targetHomeDepartmentId },
      });
      if (!dept) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Home department '${targetHomeDepartmentId}' not found`,
        });
      }
      if (dept.status === 'INACTIVE') {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Cannot link branch to inactive department '${dept.name}'`,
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
      if (data.homeDepartmentId !== undefined && data.homeDepartmentId !== branch.homeDepartmentId) {
        changes.push({ field: 'homeDepartmentId', from: branch.homeDepartmentId, to: targetHomeDepartmentId });
      }

      const res = await tx.branch.update({
        where: { id: data.id },
        data: {
          name: targetName,
          code: targetCode,
          homeDepartmentId: targetHomeDepartmentId,
        },
        include: {
          homeDepartment: true,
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
      include: { homeDepartment: true },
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

    if (query.homeDepartmentId) {
      where.homeDepartmentId = query.homeDepartmentId;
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
        orderBy: [{ code: 'asc' }],
        include: { homeDepartment: true },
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
      include: { homeDepartment: true },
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
          code: ErrorCode.DEPENDENTS_EXIST,
          message: `Cannot deactivate branch with ${activeBatchesCount} active batch(es)`,
          details: { activeBatchesCount },
        });
      }
    }

    if (data.status === BranchStatus.ACTIVE && branch.status === 'INACTIVE') {
      if (branch.homeDepartmentId) {
        const homeDept = await this.prisma.department.findUnique({
          where: { id: branch.homeDepartmentId },
        });
        if (homeDept && homeDept.status === 'INACTIVE') {
          throw new RpcException({
            code: ErrorCode.CONFLICT,
            message: `Cannot reactivate branch because its parent home department '${homeDept.name}' is inactive`,
          });
        }
      }
    }

    const updated = await this.executeInTx(async (tx) => {
      const res = await tx.branch.update({
        where: { id: data.id },
        data: { status: data.status },
        include: { homeDepartment: true },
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
