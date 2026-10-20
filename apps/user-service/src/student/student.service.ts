import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import {
  AUTH_PATTERNS,
  BatchStatus,
  CreateStudentInput,
  ErrorCode,
  ListStudentsQuery,
  PaginatedResult,
  ProvisioningStatus,
  Role,
  SERVICES,
  StudentResponse,
  SubGroup,
  UpdateStudentInput,
  USER_ADMIN_PATTERNS,
  UserStatus,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { extractLast10Digits } from '../common/auth.util';

@Injectable()
export class StudentService {
  private readonly logger = new Logger(StudentService.name);
  private readonly authTimeoutMs: number;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
  ) {
    this.authTimeoutMs = process.env.AUTH_TIMEOUT_MS
      ? parseInt(process.env.AUTH_TIMEOUT_MS, 10)
      : 5000;
  }

  private mapResponse(student: {
    id: string;
    admissionNumber: string;
    name: string;
    phone: string;
    collegeEmail: string;
    batchId: string;
    subGroup: any;
    status: any;
    provisioningStatus: any;
    createdAt: Date;
    updatedAt: Date;
  }): StudentResponse {
    return {
      id: student.id,
      admissionNumber: student.admissionNumber,
      name: student.name,
      phone: student.phone,
      collegeEmail: student.collegeEmail,
      batchId: student.batchId,
      subGroup: student.subGroup as SubGroup | null,
      status: student.status as UserStatus,
      provisioningStatus:
        (student.provisioningStatus as ProvisioningStatus) ||
        ProvisioningStatus.PENDING,
      createdAt: student.createdAt.toISOString(),
      updatedAt: student.updatedAt.toISOString(),
    };
  }

  async create(data: CreateStudentInput): Promise<StudentResponse> {
    const batch = await this.prisma.batch.findUnique({
      where: { id: data.batchId },
    });

    if (!batch) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with ID '${data.batchId}' not found`,
      });
    }

    if (batch.status !== BatchStatus.ACTIVE) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Batch '${batch.code}' is not active`,
      });
    }

    const duplicate = await this.prisma.student.findFirst({
      where: {
        OR: [
          { admissionNumber: data.admissionNumber },
          { collegeEmail: data.collegeEmail },
        ],
      },
    });

    if (duplicate) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message:
          duplicate.admissionNumber === data.admissionNumber
            ? `Student with admission number '${data.admissionNumber}' already exists`
            : `Student with email '${data.collegeEmail}' already exists`,
      });
    }

    // Step 1: Create profile first as PENDING
    const created = await this.prisma.student.create({
      data: {
        admissionNumber: data.admissionNumber,
        name: data.name,
        phone: data.phone,
        collegeEmail: data.collegeEmail,
        batchId: data.batchId,
        subGroup: (data.subGroup as any) ?? null,
        status: (data.status as any) ?? UserStatus.ACTIVE,
        provisioningStatus: ProvisioningStatus.PENDING,
      },
    });

    // Step 2: Call auth-service to create credential
    const initialPassword = extractLast10Digits(created.phone);
    try {
      await firstValueFrom(
        this.authClient
          .send(AUTH_PATTERNS.CREDENTIAL.CREATE, {
            userId: created.id,
            loginIdentifier: created.admissionNumber,
            role: Role.STUDENT,
            initialPassword,
            recoveryEmail: created.collegeEmail,
            mustResetPassword: true,
          })
          .pipe(timeout(this.authTimeoutMs)),
      );
    } catch (err: any) {
      const code = err?.code || err?.error?.code;
      if (code === ErrorCode.CONFLICT || code === 'CONFLICT') {
        // If auth returns CONFLICT, delete that just-created PENDING profile
        await this.prisma.student.delete({ where: { id: created.id } });
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message:
            err?.message ||
            err?.error?.message ||
            'Credential already exists for this login identifier or user',
        });
      }

      // Any other failure: leave profile PENDING
      this.logger.error(
        `Failed to provision student credentials: ${err?.message || err}`,
      );
      throw new RpcException({
        code: ErrorCode.PROVISIONING_FAILED,
        message: 'Failed to provision student credentials in auth service',
      });
    }

    // Step 3: On success mark PROVISIONED
    const provisioned = await this.prisma.student.update({
      where: { id: created.id },
      data: { provisioningStatus: ProvisioningStatus.PROVISIONED },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.STUDENT.CREATE}, entityId: ${provisioned.id}`,
    );
    return this.mapResponse(provisioned);
  }

  async provision(id: string): Promise<StudentResponse> {
    const student = await this.prisma.student.findUnique({
      where: { id },
    });

    if (!student) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Student with ID '${id}' not found`,
      });
    }

    if (student.provisioningStatus === ProvisioningStatus.PROVISIONED) {
      return this.mapResponse(student);
    }

    const initialPassword = extractLast10Digits(student.phone);
    try {
      await firstValueFrom(
        this.authClient
          .send(AUTH_PATTERNS.CREDENTIAL.CREATE, {
            userId: student.id,
            loginIdentifier: student.admissionNumber,
            role: Role.STUDENT,
            initialPassword,
            recoveryEmail: student.collegeEmail,
            mustResetPassword: true,
          })
          .pipe(timeout(this.authTimeoutMs)),
      );
    } catch (err: any) {
      this.logger.error(
        `Failed to retry provisioning student: ${err?.message || err}`,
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
        message: 'Failed to provision student credentials in auth service',
      });
    }

    const provisioned = await this.prisma.student.update({
      where: { id: student.id },
      data: { provisioningStatus: ProvisioningStatus.PROVISIONED },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.STUDENT.PROVISION}, entityId: ${provisioned.id}`,
    );
    return this.mapResponse(provisioned);
  }

  async update(data: UpdateStudentInput): Promise<StudentResponse> {
    const existing = await this.prisma.student.findUnique({
      where: { id: data.id },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Student with ID '${data.id}' not found`,
      });
    }

    if (data.batchId) {
      const batch = await this.prisma.batch.findUnique({
        where: { id: data.batchId },
      });

      if (!batch) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Batch with ID '${data.batchId}' not found`,
        });
      }

      if (batch.status !== BatchStatus.ACTIVE) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Batch '${batch.code}' is not active`,
        });
      }
    }

    if (data.admissionNumber || data.collegeEmail) {
      const duplicate = await this.prisma.student.findFirst({
        where: {
          id: { not: data.id },
          OR: [
            ...(data.admissionNumber
              ? [{ admissionNumber: data.admissionNumber }]
              : []),
            ...(data.collegeEmail ? [{ collegeEmail: data.collegeEmail }] : []),
          ],
        },
      });

      if (duplicate) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message:
            duplicate.admissionNumber === data.admissionNumber
              ? `Student with admission number '${data.admissionNumber}' already exists`
              : `Student with email '${data.collegeEmail}' already exists`,
        });
      }
    }

    // Call auth-service FIRST before updating profile
    if (
      data.admissionNumber &&
      data.admissionNumber !== existing.admissionNumber
    ) {
      await firstValueFrom(
        this.authClient
          .send(AUTH_PATTERNS.CREDENTIAL.UPDATE_IDENTIFIER, {
            userId: existing.id,
            loginIdentifier: data.admissionNumber,
          })
          .pipe(timeout(this.authTimeoutMs)),
      );
    }

    if (data.collegeEmail && data.collegeEmail !== existing.collegeEmail) {
      await firstValueFrom(
        this.authClient
          .send(AUTH_PATTERNS.CREDENTIAL.UPDATE_RECOVERY_EMAIL, {
            userId: existing.id,
            recoveryEmail: data.collegeEmail,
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

    const updated = await this.prisma.student.update({
      where: { id: data.id },
      data: {
        ...(data.admissionNumber
          ? { admissionNumber: data.admissionNumber }
          : {}),
        ...(data.name ? { name: data.name } : {}),
        ...(data.phone ? { phone: data.phone } : {}),
        ...(data.collegeEmail ? { collegeEmail: data.collegeEmail } : {}),
        ...(data.batchId ? { batchId: data.batchId } : {}),
        ...(data.subGroup !== undefined
          ? { subGroup: data.subGroup as any }
          : {}),
        ...(data.status ? { status: data.status as any } : {}),
      },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.STUDENT.UPDATE}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async setStatus(id: string, status: UserStatus): Promise<StudentResponse> {
    const existing = await this.prisma.student.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Student with ID '${id}' not found`,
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

    const updated = await this.prisma.student.update({
      where: { id },
      data: { status: status as any },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.STUDENT.SET_STATUS}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
  }

  async resetCredentials(id: string): Promise<StudentResponse> {
    const existing = await this.prisma.student.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Student with ID '${id}' not found`,
      });
    }

    const last10Digits = extractLast10Digits(existing.phone);
    await firstValueFrom(
      this.authClient
        .send(AUTH_PATTERNS.CREDENTIAL.RESET_PASSWORD, {
          userId: existing.id,
          temporaryPassword: last10Digits,
        })
        .pipe(timeout(this.authTimeoutMs)),
    );

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.STUDENT.RESET_CREDENTIALS}, entityId: ${existing.id}`,
    );
    return this.mapResponse(existing);
  }

  async get(id: string): Promise<StudentResponse> {
    const student = await this.prisma.student.findUnique({
      where: { id },
    });

    if (!student) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Student with ID '${id}' not found`,
      });
    }

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.STUDENT.GET}, entityId: ${id}`,
    );
    return this.mapResponse(student);
  }

  async list(
    query: ListStudentsQuery,
  ): Promise<PaginatedResult<StudentResponse>> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const skip = (page - 1) * pageSize;

    const where: Prisma.StudentWhereInput = {};
    if (query.batchId) where.batchId = query.batchId;
    if (query.subGroup) where.subGroup = query.subGroup;
    if (query.status) where.status = query.status;
    if (query.provisioningStatus)
      where.provisioningStatus = query.provisioningStatus as any;
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { admissionNumber: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.student.count({ where }),
      this.prisma.student.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { name: 'asc' },
      }),
    ]);

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.STUDENT.LIST}, count: ${items.length}`,
    );

    return {
      items: items.map((item) => this.mapResponse(item)),
      total,
      page,
      pageSize,
    };
  }
}
