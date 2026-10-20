import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import {
  AUTH_PATTERNS,
  CreateTeacherInput,
  CreateTeacherResponse,
  ErrorCode,
  ListTeachersQuery,
  PaginatedResult,
  ProvisioningStatus,
  ResetTeacherCredentialsResponse,
  Role,
  SERVICES,
  TeacherResponse,
  UpdateTeacherInput,
  USER_ADMIN_PATTERNS,
  UserStatus,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { generateTemporaryPassword } from '../common/auth.util';

@Injectable()
export class TeacherService {
  private readonly logger = new Logger(TeacherService.name);
  private readonly authTimeoutMs: number;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
  ) {
    this.authTimeoutMs = process.env.AUTH_TIMEOUT_MS
      ? parseInt(process.env.AUTH_TIMEOUT_MS, 10)
      : 5000;
  }

  private mapResponse(teacher: {
    id: string;
    name: string;
    email: string;
    employeeId: string | null;
    phone: string | null;
    status: any;
    provisioningStatus: any;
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
      provisioningStatus:
        (teacher.provisioningStatus as ProvisioningStatus) ||
        ProvisioningStatus.PENDING,
      createdAt: teacher.createdAt.toISOString(),
      updatedAt: teacher.updatedAt.toISOString(),
    };
  }

  async create(data: CreateTeacherInput): Promise<CreateTeacherResponse> {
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

    // Step 1: Create profile first as PENDING
    const created = await this.prisma.teacher.create({
      data: {
        name: data.name,
        email: data.email,
        employeeId: data.employeeId ?? null,
        phone: data.phone ?? null,
        status: (data.status as any) ?? UserStatus.ACTIVE,
        provisioningStatus: ProvisioningStatus.PENDING,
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

    // Step 3: On success mark PROVISIONED
    const provisioned = await this.prisma.teacher.update({
      where: { id: created.id },
      data: { provisioningStatus: ProvisioningStatus.PROVISIONED },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.TEACHER.CREATE}, entityId: ${provisioned.id}`,
    );

    return {
      teacher: this.mapResponse(provisioned),
      ...(isSystemGenerated ? { temporaryPassword: initialPassword } : {}),
    };
  }

  async provision(id: string): Promise<CreateTeacherResponse> {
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

    const provisioned = await this.prisma.teacher.update({
      where: { id: teacher.id },
      data: { provisioningStatus: ProvisioningStatus.PROVISIONED },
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

    const updated = await this.prisma.teacher.update({
      where: { id },
      data: { status: status as any },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.TEACHER.SET_STATUS}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async resetCredentials(
    id: string,
  ): Promise<ResetTeacherCredentialsResponse> {
    const existing = await this.prisma.teacher.findUnique({
      where: { id },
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
    if (query.provisioningStatus)
      where.provisioningStatus = query.provisioningStatus as any;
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
