import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  AuditAction,
  AuditChange,
  CreateDepartmentInput,
  DepartmentResponse,
  DepartmentStatus,
  ErrorCode,
  ListDepartmentsQuery,
  PaginatedResult,
  SetDepartmentStatusInput,
  UpdateDepartmentInput,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class DepartmentService {
  private readonly logger = new Logger(DepartmentService.name);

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

  private mapResponse(department: {
    id: string;
    name: string;
    code: string;
    status: any;
    createdAt: Date;
    updatedAt: Date;
    _count?: {
      teachers?: number;
      branches?: number;
    };
  }): DepartmentResponse {
    return {
      id: department.id,
      name: department.name,
      code: department.code,
      status: department.status,
      activeTeacherCount: department._count?.teachers,
      activeBranchCount: department._count?.branches,
      createdAt: department.createdAt.toISOString(),
      updatedAt: department.updatedAt.toISOString(),
    };
  }

  async create(data: CreateDepartmentInput): Promise<DepartmentResponse> {
    const existing = await this.prisma.department.findFirst({
      where: {
        OR: [{ code: data.code }, { name: data.name }],
      },
    });

    if (existing) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message:
          existing.code === data.code
            ? `Department with code '${data.code}' already exists`
            : `Department with name '${data.name}' already exists`,
      });
    }

    const created = await this.executeInTx(async (tx) => {
      const dept = await tx.department.create({
        data: {
          name: data.name,
          code: data.code,
        },
      });

      if (this.auditService) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.DEPARTMENT_CREATED,
            entityType: 'Department',
            entityId: dept.id,
            summary: `Created department ${dept.name} (${dept.code})`,
            changes: [
              { field: 'name', to: dept.name },
              { field: 'code', to: dept.code },
            ],
          },
          tx,
        );
      }
      return dept;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.DEPARTMENT.CREATE}, entityId: ${created.id}`,
    );
    return this.mapResponse(created);
  }

  async update(data: UpdateDepartmentInput): Promise<DepartmentResponse> {
    const existing = await this.prisma.department.findUnique({
      where: { id: data.id },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Department with ID '${data.id}' not found`,
      });
    }

    if (data.name || data.code) {
      const duplicate = await this.prisma.department.findFirst({
        where: {
          id: { not: data.id },
          OR: [
            ...(data.code ? [{ code: data.code }] : []),
            ...(data.name ? [{ name: data.name }] : []),
          ],
        },
      });

      if (duplicate) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message:
            duplicate.code === data.code
              ? `Department with code '${data.code}' already exists`
              : `Department with name '${data.name}' already exists`,
        });
      }
    }

    const changes: AuditChange[] = [];
    if (data.name && data.name !== existing.name) {
      changes.push({ field: 'name', from: existing.name, to: data.name });
    }
    if (data.code && data.code !== existing.code) {
      changes.push({ field: 'code', from: existing.code, to: data.code });
    }

    const updated = await this.executeInTx(async (tx) => {
      const dept = await tx.department.update({
        where: { id: data.id },
        data: {
          ...(data.name ? { name: data.name } : {}),
          ...(data.code ? { code: data.code } : {}),
        },
      });

      if (this.auditService && changes.length > 0) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.DEPARTMENT_UPDATED,
            entityType: 'Department',
            entityId: dept.id,
            summary: `Updated department ${dept.name}`,
            changes,
          },
          tx,
        );
      }
      return dept;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.DEPARTMENT.UPDATE}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async setStatus(data: SetDepartmentStatusInput): Promise<DepartmentResponse> {
    const department = await this.prisma.department.findUnique({
      where: { id: data.id },
    });

    if (!department) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Department with ID '${data.id}' not found`,
      });
    }

    if (data.status === DepartmentStatus.INACTIVE && department.status === 'ACTIVE') {
      const [activeTeachersCount, activeBranchesCount] = await Promise.all([
        this.prisma.teacher.count({
          where: {
            departmentId: data.id,
            status: 'ACTIVE',
          },
        }),
        this.prisma.branch.count({
          where: {
            homeDepartmentId: data.id,
            status: 'ACTIVE',
          },
        }),
      ]);

      if (activeTeachersCount > 0 || activeBranchesCount > 0) {
        throw new RpcException({
          code: ErrorCode.DEPENDENTS_EXIST,
          message: `Cannot deactivate department with ${activeTeachersCount} active teacher(s) and ${activeBranchesCount} active branch(es)`,
          details: { teachers: activeTeachersCount, branches: activeBranchesCount },
        });
      }
    }

    const updated = await this.executeInTx(async (tx) => {
      const res = await tx.department.update({
        where: { id: data.id },
        data: { status: data.status },
      });

      if (this.auditService) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.DEPARTMENT_STATUS_CHANGED,
            entityType: 'Department',
            entityId: res.id,
            summary: `Changed status of department ${res.name} to ${data.status}`,
            changes: [
              { field: 'status', from: department.status, to: data.status },
            ],
          },
          tx,
        );
      }
      return res;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.DEPARTMENT.SET_STATUS}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async get(id: string): Promise<DepartmentResponse> {
    const department = await this.prisma.department.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            teachers: { where: { status: 'ACTIVE' } },
            branches: { where: { status: 'ACTIVE' } },
          },
        },
      },
    });

    if (!department) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Department with ID '${id}' not found`,
      });
    }

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.DEPARTMENT.GET}, entityId: ${id}`,
    );
    return this.mapResponse(department);
  }

  async list(
    query: ListDepartmentsQuery,
  ): Promise<PaginatedResult<DepartmentResponse>> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const skip = (page - 1) * pageSize;

    const where: Prisma.DepartmentWhereInput = {};
    if (query.status) {
      where.status = query.status;
    } else if (!query.includeInactive) {
      where.status = 'ACTIVE';
    }

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { code: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.department.count({ where }),
      this.prisma.department.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { name: 'asc' },
        include: {
          _count: {
            select: {
              teachers: { where: { status: 'ACTIVE' } },
              branches: { where: { status: 'ACTIVE' } },
            },
          },
        },
      }),
    ]);

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.DEPARTMENT.LIST}, count: ${items.length}`,
    );

    return {
      items: items.map((item) => this.mapResponse(item)),
      total,
      page,
      pageSize,
    };
  }
}
