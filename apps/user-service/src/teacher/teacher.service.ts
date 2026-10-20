import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  CreateTeacherInput,
  ErrorCode,
  ListTeachersQuery,
  PaginatedResult,
  TeacherResponse,
  UpdateTeacherInput,
  USER_ADMIN_PATTERNS,
  UserStatus,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';

@Injectable()
export class TeacherService {
  private readonly logger = new Logger(TeacherService.name);

  constructor(private readonly prisma: PrismaService) {}

  private mapResponse(teacher: {
    id: string;
    name: string;
    email: string;
    employeeId: string | null;
    phone: string | null;
    status: any;
    createdAt: Date;
    updatedAt: Date;
  }): TeacherResponse {
    return {
      id: teacher.id,
      name: teacher.name,
      email: teacher.email,
      employeeId: teacher.employeeId,
      phone: teacher.phone,
      status: teacher.status as UserStatus,
      createdAt: teacher.createdAt.toISOString(),
      updatedAt: teacher.updatedAt.toISOString(),
    };
  }

  async create(data: CreateTeacherInput): Promise<TeacherResponse> {
    const duplicate = await this.prisma.teacher.findFirst({
      where: {
        OR: [
          { email: data.email },
          ...(data.employeeId ? [{ employeeId: data.employeeId }] : []),
        ],
      },
    });

    if (duplicate) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message:
          duplicate.email === data.email
            ? `Teacher with email '${data.email}' already exists`
            : `Teacher with employee ID '${data.employeeId}' already exists`,
      });
    }

    const created = await this.prisma.teacher.create({
      data: {
        name: data.name,
        email: data.email,
        employeeId: data.employeeId ?? null,
        phone: data.phone ?? null,
        status: (data.status as any) ?? UserStatus.ACTIVE,
      },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.TEACHER.CREATE}, entityId: ${created.id}`,
    );
    return this.mapResponse(created);
  }

  async update(data: UpdateTeacherInput): Promise<TeacherResponse> {
    const existing = await this.prisma.teacher.findUnique({
      where: { id: data.id },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Teacher with ID '${data.id}' not found`,
      });
    }

    if (data.email || data.employeeId) {
      const duplicate = await this.prisma.teacher.findFirst({
        where: {
          id: { not: data.id },
          OR: [
            ...(data.email ? [{ email: data.email }] : []),
            ...(data.employeeId ? [{ employeeId: data.employeeId }] : []),
          ],
        },
      });

      if (duplicate) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message:
            duplicate.email === data.email
              ? `Teacher with email '${data.email}' already exists`
              : `Teacher with employee ID '${data.employeeId}' already exists`,
        });
      }
    }

    const updated = await this.prisma.teacher.update({
      where: { id: data.id },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.email ? { email: data.email } : {}),
        ...(data.employeeId !== undefined
          ? { employeeId: data.employeeId }
          : {}),
        ...(data.phone !== undefined ? { phone: data.phone } : {}),
        ...(data.status ? { status: data.status as any } : {}),
      },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.TEACHER.UPDATE}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async setStatus(id: string, status: UserStatus): Promise<TeacherResponse> {
    const existing = await this.prisma.teacher.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Teacher with ID '${id}' not found`,
      });
    }

    const updated = await this.prisma.teacher.update({
      where: { id },
      data: { status: status as any },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.TEACHER.SET_STATUS}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async get(id: string): Promise<TeacherResponse> {
    const teacher = await this.prisma.teacher.findUnique({
      where: { id },
    });

    if (!teacher) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Teacher with ID '${id}' not found`,
      });
    }

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.TEACHER.GET}, entityId: ${id}`,
    );
    return this.mapResponse(teacher);
  }

  async list(
    query: ListTeachersQuery,
  ): Promise<PaginatedResult<TeacherResponse>> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const skip = (page - 1) * pageSize;

    const where: Prisma.TeacherWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.teacher.count({ where }),
      this.prisma.teacher.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { name: 'asc' },
      }),
    ]);

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.TEACHER.LIST}, count: ${items.length}`,
    );

    return {
      items: items.map((item) => this.mapResponse(item)),
      total,
      page,
      pageSize,
    };
  }
}
