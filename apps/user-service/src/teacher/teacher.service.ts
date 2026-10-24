import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import {
  ActorContext,
  AuditAction,
  AuditChange,
  AUTH_PATTERNS,
  CreateTeacherInput,
  CreateTeacherResponse,
  ErrorCode,
  ListTeacherOptionsQuery,
  ListTeachersQuery,
  PaginatedResult,
  ProvisioningStatus,
  ResetTeacherCredentialsResponse,
  Role,
  SERVICES,
  TeacherOption,
  TeacherResponse,
  UpdateTeacherInput,
  USER_ADMIN_PATTERNS,
  UserStatus,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { generateTemporaryPassword } from '../common/auth.util';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class TeacherService {
  private readonly logger = new Logger(TeacherService.name);
  private readonly authTimeoutMs: number;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
    private readonly auditService?: AuditService,
  ) {
    this.authTimeoutMs = process.env.AUTH_TIMEOUT_MS
      ? parseInt(process.env.AUTH_TIMEOUT_MS, 10)
      : 5000;
  }

  private async executeInTx<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    if (typeof this.prisma.$transaction === 'function') {
      return this.prisma.$transaction(fn);
    }
    return fn(this.prisma);
  }

  private mapResponse(teacher: {
    id: string;
    name: string;
    email: string;
    shortCode?: string | null;
    employeeId: string | null;
    phone: string | null;
    departmentId?: string | null;
    department?: {
      id: string;
      code: string;
      name: string;
    } | null;
    status: any;
    provisioningStatus: any;
    createdAt: Date;
    updatedAt: Date;
  }): TeacherResponse {
    return {
      id: teacher.id,
      name: teacher.name,
      email: teacher.email,
      shortCode: teacher.shortCode ?? null,
      employeeId: teacher.employeeId,
      phone: teacher.phone,
      departmentId: teacher.departmentId,
      department: teacher.department
        ? {
            id: teacher.department.id,
            code: teacher.department.code,
            name: teacher.department.name,
          }
        : null,
      status: teacher.status as UserStatus,
      provisioningStatus:
        (teacher.provisioningStatus as ProvisioningStatus) ||
        ProvisioningStatus.PENDING,
      createdAt: teacher.createdAt.toISOString(),
      updatedAt: teacher.updatedAt.toISOString(),
    };
  }

  async create(data: CreateTeacherInput): Promise<CreateTeacherResponse> {
    if (!data.departmentId) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'departmentId is required',
      });
    }

    const department = await this.prisma.department.findUnique({
      where: { id: data.departmentId },
    });

    if (!department) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Department with ID '${data.departmentId}' not found`,
      });
    }

    if (department.status === 'INACTIVE') {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Department '${department.name}' is inactive`,
      });
    }

    const normalizedShortCode = data.shortCode ? data.shortCode.trim().toUpperCase() : null;
    if (normalizedShortCode) {
      if (!/^[A-Za-z]{1,6}$/.test(normalizedShortCode)) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Teacher shortCode must be 1 to 6 letters',
        });
      }
    }

    const duplicate = await this.prisma.teacher.findFirst({
      where: {
        OR: [
          { email: data.email },
          ...(data.employeeId ? [{ employeeId: data.employeeId }] : []),
          ...(normalizedShortCode
            ? [{ shortCode: { equals: normalizedShortCode, mode: 'insensitive' as const } }]
            : []),
        ],
      },
    });

    if (duplicate) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message:
          duplicate.email.toLowerCase() === data.email.toLowerCase()
            ? `Teacher with email '${data.email}' already exists`
            : duplicate.employeeId === data.employeeId
            ? `Teacher with employee ID '${data.employeeId}' already exists`
            : `Teacher with shortCode '${normalizedShortCode}' already exists`,
      });
    }

    // Step 1: Create profile first as PENDING
    const created = await this.prisma.teacher.create({
      data: {
        name: data.name,
        email: data.email,
        shortCode: normalizedShortCode,
        employeeId: data.employeeId ?? null,
        phone: data.phone ?? null,
        departmentId: data.departmentId,
        status: (data.status as any) ?? UserStatus.ACTIVE,
        provisioningStatus: ProvisioningStatus.PENDING,
      },
      include: {
        department: {
          select: { id: true, code: true, name: true },
        },
      },
    });

    const isSystemGenerated = !data.temporaryPassword;
    const initialPassword = isSystemGenerated
      ? generateTemporaryPassword()
      : data.temporaryPassword!;

    // Step 2: Call auth-service to create credential
    try {
      await firstValueFrom(
        this.authClient
          .send(AUTH_PATTERNS.CREDENTIAL.CREATE, {
            userId: created.id,
            loginIdentifier: created.email,
            role: Role.TEACHER,
            initialPassword,
            recoveryEmail: created.email,
            mustResetPassword: true,
          })
          .pipe(timeout(this.authTimeoutMs)),
      );
    } catch (err: any) {
      const code = err?.code || err?.error?.code;
      if (code === ErrorCode.CONFLICT || code === 'CONFLICT') {
        // Delete that just-created PENDING profile
        await this.prisma.teacher.delete({ where: { id: created.id } });
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message:
            err?.message ||
            err?.error?.message ||
            'Credential already exists for this login identifier or user',
        });
      }

      this.logger.error(
        `Failed to provision teacher credentials: ${err?.message || err}`,
      );
      throw new RpcException({
        code: ErrorCode.PROVISIONING_FAILED,
        message: 'Failed to provision teacher credentials in auth service',
      });
    }

    // Step 3: On success mark PROVISIONED inside transaction with audit
    const provisioned = await this.executeInTx(async (tx) => {
      const updated = await tx.teacher.update({
        where: { id: created.id },
        data: { provisioningStatus: ProvisioningStatus.PROVISIONED },
        include: {
          department: {
            select: { id: true, code: true, name: true },
          },
        },
      });

      if (this.auditService && !(data as any).skipAudit) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.TEACHER_CREATED,
            entityType: 'Teacher',
            entityId: updated.id,
            summary: `Created teacher ${updated.name} (${updated.email})`,
            changes: [
              { field: 'name', to: updated.name },
              { field: 'email', to: updated.email },
              { field: 'employeeId', to: updated.employeeId },
              { field: 'phone', to: updated.phone },
              { field: 'departmentId', to: updated.departmentId },
              { field: 'status', to: updated.status },
            ],
          },
          tx,
        );
      }
      return updated;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.TEACHER.CREATE}, entityId: ${provisioned.id}`,
    );

    return {
      teacher: this.mapResponse(provisioned),
      ...(isSystemGenerated ? { temporaryPassword: initialPassword } : {}),
    };
  }

  async provision(
    id: string,
    actor?: ActorContext,
  ): Promise<CreateTeacherResponse> {
    const teacher = await this.prisma.teacher.findUnique({
      where: { id },
    });

    if (!teacher) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Teacher with ID '${id}' not found`,
      });
    }

    if (teacher.provisioningStatus === ProvisioningStatus.PROVISIONED) {
      return { teacher: this.mapResponse(teacher) };
    }

    const tempPassword = generateTemporaryPassword();
    try {
      await firstValueFrom(
        this.authClient
          .send(AUTH_PATTERNS.CREDENTIAL.CREATE, {
            userId: teacher.id,
            loginIdentifier: teacher.email,
            role: Role.TEACHER,
            initialPassword: tempPassword,
            recoveryEmail: teacher.email,
            mustResetPassword: true,
          })
          .pipe(timeout(this.authTimeoutMs)),
      );
    } catch (err: any) {
      this.logger.error(
        `Failed to retry provisioning teacher: ${err?.message || err}`,
      );
      const code = err?.code || err?.error?.code;
      if (code === ErrorCode.CONFLICT || code === 'CONFLICT') {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message:
            err?.message ||
            err?.error?.message ||
            'Credential conflict in auth-service',
        });
      }
      throw new RpcException({
        code: ErrorCode.PROVISIONING_FAILED,
        message: 'Failed to provision teacher credentials in auth service',
      });
    }

    const provisioned = await this.executeInTx(async (tx) => {
      const updated = await tx.teacher.update({
        where: { id: teacher.id },
        data: { provisioningStatus: ProvisioningStatus.PROVISIONED },
      });

      if (this.auditService && actor) {
        await this.auditService.record(
          {
            actor,
            action: AuditAction.TEACHER_PROVISIONED,
            entityType: 'Teacher',
            entityId: updated.id,
            summary: `Provisioned teacher credentials for ${updated.name}`,
            changes: [
              {
                field: 'provisioningStatus',
                from: teacher.provisioningStatus,
                to: ProvisioningStatus.PROVISIONED,
              },
            ],
          },
          tx,
        );
      }
      return updated;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.TEACHER.PROVISION}, entityId: ${provisioned.id}`,
    );
    return {
      teacher: this.mapResponse(provisioned),
      temporaryPassword: tempPassword,
    };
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

    const normalizedShortCode =
      data.shortCode !== undefined
        ? data.shortCode
          ? data.shortCode.trim().toUpperCase()
          : null
        : undefined;

    if (normalizedShortCode) {
      if (!/^[A-Za-z]{1,6}$/.test(normalizedShortCode)) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Teacher shortCode must be 1 to 6 letters',
        });
      }
    }

    if (data.email || data.employeeId || normalizedShortCode) {
      const duplicate = await this.prisma.teacher.findFirst({
        where: {
          id: { not: data.id },
          OR: [
            ...(data.email ? [{ email: data.email }] : []),
            ...(data.employeeId ? [{ employeeId: data.employeeId }] : []),
            ...(normalizedShortCode
              ? [{ shortCode: { equals: normalizedShortCode, mode: 'insensitive' as const } }]
              : []),
          ],
        },
      });

      if (duplicate) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message:
            data.email && duplicate.email.toLowerCase() === data.email.toLowerCase()
              ? `Teacher with email '${data.email}' already exists`
              : data.employeeId && duplicate.employeeId === data.employeeId
              ? `Teacher with employee ID '${data.employeeId}' already exists`
              : `Teacher with shortCode '${normalizedShortCode}' already exists`,
        });
      }
    }

    // Call auth-service FIRST before updating profile
    if (data.email && data.email !== existing.email) {
      await firstValueFrom(
        this.authClient
          .send(AUTH_PATTERNS.CREDENTIAL.UPDATE_IDENTIFIER, {
            userId: existing.id,
            loginIdentifier: data.email,
          })
          .pipe(timeout(this.authTimeoutMs)),
      );

      await firstValueFrom(
        this.authClient
          .send(AUTH_PATTERNS.CREDENTIAL.UPDATE_RECOVERY_EMAIL, {
            userId: existing.id,
            recoveryEmail: data.email,
          })
          .pipe(timeout(this.authTimeoutMs)),
      );
    }

    if (data.status && data.status !== existing.status) {
      await firstValueFrom(
        this.authClient
          .send(AUTH_PATTERNS.CREDENTIAL.SET_STATUS, {
            userId: existing.id,
            status: data.status,
          })
          .pipe(timeout(this.authTimeoutMs)),
      );
    }

    if (!existing.departmentId && !data.departmentId) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Department is required for this teacher',
      });
    }
    if (existing.departmentId && data.departmentId === null) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Department cannot be cleared once set',
      });
    }
    if (data.departmentId && data.departmentId !== existing.departmentId) {
      const dept = await this.prisma.department.findUnique({
        where: { id: data.departmentId },
      });
      if (!dept) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Department with ID '${data.departmentId}' not found`,
        });
      }
      if (dept.status === 'INACTIVE') {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Department '${dept.name}' is inactive`,
        });
      }
    }

    const changes: AuditChange[] = [];
    if (data.name && data.name !== existing.name) {
      changes.push({ field: 'name', from: existing.name, to: data.name });
    }
    if (data.email && data.email !== existing.email) {
      changes.push({ field: 'email', from: existing.email, to: data.email });
    }
    if (normalizedShortCode !== undefined && normalizedShortCode !== existing.shortCode) {
      changes.push({ field: 'shortCode', from: existing.shortCode, to: normalizedShortCode });
    }
    if (data.employeeId !== undefined && data.employeeId !== existing.employeeId) {
      changes.push({ field: 'employeeId', from: existing.employeeId, to: data.employeeId });
    }
    if (data.phone !== undefined && data.phone !== existing.phone) {
      changes.push({ field: 'phone', from: existing.phone, to: data.phone });
    }
    if (data.departmentId && data.departmentId !== existing.departmentId) {
      changes.push({ field: 'departmentId', from: existing.departmentId, to: data.departmentId });
    }
    if (data.status && data.status !== existing.status) {
      changes.push({ field: 'status', from: existing.status, to: data.status });
    }

    const updated = await this.executeInTx(async (tx) => {
      const teacher = await tx.teacher.update({
        where: { id: data.id },
        data: {
          ...(data.name ? { name: data.name } : {}),
          ...(data.email ? { email: data.email } : {}),
          ...(normalizedShortCode !== undefined ? { shortCode: normalizedShortCode } : {}),
          ...(data.employeeId !== undefined
            ? { employeeId: data.employeeId }
            : {}),
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.departmentId ? { departmentId: data.departmentId } : {}),
          ...(data.status ? { status: data.status as any } : {}),
        },
        include: {
          department: {
            select: { id: true, code: true, name: true },
          },
        },
      });

      if (this.auditService && !(data as any).skipAudit && changes.length > 0) {
        await this.auditService.record(
          {
            actor: data.actor,
            action: AuditAction.TEACHER_UPDATED,
            entityType: 'Teacher',
            entityId: teacher.id,
            summary: `Updated teacher ${teacher.name}`,
            changes,
          },
          tx,
        );
      }
      return teacher;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.TEACHER.UPDATE}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async setStatus(
    id: string,
    status: UserStatus,
    actor?: ActorContext,
  ): Promise<TeacherResponse> {
    const existing = await this.prisma.teacher.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Teacher with ID '${id}' not found`,
      });
    }

    if (status !== existing.status) {
      await firstValueFrom(
        this.authClient
          .send(AUTH_PATTERNS.CREDENTIAL.SET_STATUS, {
            userId: existing.id,
            status,
          })
          .pipe(timeout(this.authTimeoutMs)),
      );
    }

    const updated = await this.executeInTx(async (tx) => {
      const teacher = await tx.teacher.update({
        where: { id },
        data: { status: status as any },
        include: {
          department: {
            select: { id: true, code: true, name: true },
          },
        },
      });

      if (this.auditService && actor) {
        await this.auditService.record(
          {
            actor,
            action: AuditAction.TEACHER_STATUS_CHANGED,
            entityType: 'Teacher',
            entityId: teacher.id,
            summary: `Changed status of teacher ${teacher.name} to ${status}`,
            changes: [{ field: 'status', from: existing.status, to: status }],
          },
          tx,
        );
      }
      return teacher;
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.TEACHER.SET_STATUS}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async resetCredentials(
    id: string,
    actor?: ActorContext,
  ): Promise<ResetTeacherCredentialsResponse> {
    const existing = await this.prisma.teacher.findUnique({
      where: { id },
      include: {
        department: {
          select: { id: true, code: true, name: true },
        },
      },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Teacher with ID '${id}' not found`,
      });
    }

    const newTempPassword = generateTemporaryPassword();
    await firstValueFrom(
      this.authClient
        .send(AUTH_PATTERNS.CREDENTIAL.RESET_PASSWORD, {
          userId: existing.id,
          temporaryPassword: newTempPassword,
        })
        .pipe(timeout(this.authTimeoutMs)),
    );

    if (this.auditService && actor) {
      try {
        await this.auditService.record({
          actor,
          action: AuditAction.TEACHER_CREDENTIALS_RESET,
          entityType: 'Teacher',
          entityId: existing.id,
          summary: `Reset credentials for teacher ${existing.name}`,
        });
      } catch (err: any) {
        this.logger.error(
          `Failed to record audit entry for teacher credentials reset: ${existing.id}`,
        );
      }
    }

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.TEACHER.RESET_CREDENTIALS}, entityId: ${existing.id}`,
    );
    return {
      teacher: this.mapResponse(existing),
      temporaryPassword: newTempPassword,
    };
  }

  async get(id: string): Promise<TeacherResponse> {
    const teacher = await this.prisma.teacher.findUnique({
      where: { id },
      include: {
        department: {
          select: { id: true, code: true, name: true },
        },
      },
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
    if (query.departmentId) {
      where.departmentId = query.departmentId;
    }
    if (query.missingDepartment === true) {
      where.departmentId = null;
    }
    if (query.status) {
      where.status = query.status;
    } else if (!query.includeInactive) {
      where.status = 'ACTIVE';
    }
    if (query.provisioningStatus) {
      where.provisioningStatus = query.provisioningStatus as any;
    }
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
        { shortCode: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.teacher.count({ where }),
      this.prisma.teacher.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { name: 'asc' },
        include: {
          department: {
            select: { id: true, code: true, name: true },
          },
        },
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

  async getOptions(
    query: ListTeacherOptionsQuery,
  ): Promise<TeacherOption[]> {
    const limit = Math.min(500, Math.max(1, query.limit || 500));
    const where: Prisma.TeacherWhereInput = {};

    if (!query.includeInactive) {
      where.status = 'ACTIVE';
    }
    if (query.departmentId) {
      where.departmentId = query.departmentId;
    }
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { shortCode: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const items = await this.prisma.teacher.findMany({
      where,
      take: limit,
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        shortCode: true,
        departmentId: true,
        status: true,
        department: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
      },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.TEACHER.OPTIONS}, count: ${items.length}`,
    );

    return items.map((t) => ({
      id: t.id,
      name: t.name,
      shortCode: t.shortCode,
      departmentId: t.departmentId,
      department: t.department
        ? {
            id: t.department.id,
            code: t.department.code,
            name: t.department.name,
          }
        : null,
      status: t.status as UserStatus,
    }));
  }

  async findByShortCodes(
    shortCodes: string[],
  ): Promise<{ teachers: Array<{ id: string; name: string; shortCode: string; email: string }> }> {
    if (!shortCodes || shortCodes.length === 0) {
      return { teachers: [] };
    }
    const cleanCodes = shortCodes
      .map((c) => (c ? c.trim().toUpperCase() : ''))
      .filter(Boolean);
    if (cleanCodes.length === 0) {
      return { teachers: [] };
    }

    const teachers = await this.prisma.teacher.findMany({
      where: {
        shortCode: {
          in: cleanCodes,
          mode: 'insensitive',
        },
      },
      select: {
        id: true,
        name: true,
        shortCode: true,
        email: true,
      },
    });

    return {
      teachers: teachers.map((t) => ({
        id: t.id,
        name: t.name,
        shortCode: t.shortCode || '',
        email: t.email,
      })),
    };
  }
}
