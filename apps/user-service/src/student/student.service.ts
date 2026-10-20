import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  BatchStatus,
  CreateStudentInput,
  ErrorCode,
  ListStudentsQuery,
  PaginatedResult,
  StudentResponse,
  SubGroup,
  UpdateStudentInput,
  USER_ADMIN_PATTERNS,
  UserStatus,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';

@Injectable()
export class StudentService {
  private readonly logger = new Logger(StudentService.name);

  constructor(private readonly prisma: PrismaService) {}

  private mapResponse(student: {
    id: string;
    admissionNumber: string;
    name: string;
    phone: string;
    collegeEmail: string;
    batchId: string;
    subGroup: any;
    status: any;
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

    const created = await this.prisma.student.create({
      data: {
        admissionNumber: data.admissionNumber,
        name: data.name,
        phone: data.phone,
        collegeEmail: data.collegeEmail,
        batchId: data.batchId,
        subGroup: (data.subGroup as any) ?? null,
        status: (data.status as any) ?? UserStatus.ACTIVE,
      },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.STUDENT.CREATE}, entityId: ${created.id}`,
    );
    return this.mapResponse(created);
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

    const updated = await this.prisma.student.update({
      where: { id: data.id },
      data: {
        ...(data.admissionNumber ? { admissionNumber: data.admissionNumber } : {}),
        ...(data.name ? { name: data.name } : {}),
        ...(data.phone ? { phone: data.phone } : {}),
        ...(data.collegeEmail ? { collegeEmail: data.collegeEmail } : {}),
        ...(data.batchId ? { batchId: data.batchId } : {}),
        ...(data.subGroup !== undefined ? { subGroup: data.subGroup as any } : {}),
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

    const updated = await this.prisma.student.update({
      where: { id },
      data: { status: status as any },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.STUDENT.SET_STATUS}, entityId: ${updated.id}`,
    );
    return this.mapResponse(updated);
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
