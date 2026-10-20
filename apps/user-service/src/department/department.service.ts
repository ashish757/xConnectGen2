import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  CreateDepartmentInput,
  DepartmentResponse,
  ErrorCode,
  ListDepartmentsQuery,
  PaginatedResult,
  UpdateDepartmentInput,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';

@Injectable()
export class DepartmentService {
  private readonly logger = new Logger(DepartmentService.name);

  constructor(private readonly prisma: PrismaService) {}

  private mapResponse(department: {
    id: string;
    name: string;
    code: string;
    createdAt: Date;
    updatedAt: Date;
  }): DepartmentResponse {
    return {
      id: department.id,
      name: department.name,
      code: department.code,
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

    const created = await this.prisma.department.create({
      data: {
        name: data.name,
        code: data.code,
      },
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

    const updated = await this.prisma.department.update({
      where: { id: data.id },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.code ? { code: data.code } : {}),
      },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.DEPARTMENT.UPDATE}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async get(id: string): Promise<DepartmentResponse> {
    const department = await this.prisma.department.findUnique({
      where: { id },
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
