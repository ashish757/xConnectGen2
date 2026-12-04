import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  BatchGroup,
  BatchStatus,
  CatalogBatchBranch,
  CatalogBatchDetail,
  CatalogBatchGroupItem,
  CatalogBatchGroupsByIdsResponse,
  CatalogBatchItem,
  CatalogBatchStudentItem,
  CatalogFilterDepartment,
  CatalogFiltersResponse,
  CatalogRosterResponse,
  CatalogTeachersByIdsResponse,
  CatalogTeachersByShortCodesResponse,
  ErrorCode,
  ListCatalogBatchesQuery,
  PaginatedResult,
  StudentMeResponse,
  StudentProfileDetail,
  SubGroup,
  USER_CATALOG_PATTERNS,
  UserStatus,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);

  constructor(private readonly prisma: PrismaService) {}

  async listBatches(
    query: Omit<ListCatalogBatchesQuery, 'actor'>,
  ): Promise<PaginatedResult<CatalogBatchItem>> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(200, Math.max(1, query.pageSize || 50));
    const skip = (page - 1) * pageSize;

    const where: Prisma.BatchWhereInput = {
      status: BatchStatus.ACTIVE,
    };

    if (query.year !== undefined) {
      where.year = query.year;
    }
    if (query.departmentId) {
      where.departmentId = query.departmentId;
    }
    if (query.branchId) {
      where.branchId = query.branchId;
    }
    if (query.clusterId) {
      where.clusterId = query.clusterId;
    }

    const [total, items] = await Promise.all([
      this.prisma.batch.count({ where }),
      this.prisma.batch.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: [
          { year: 'asc' },
          { cluster: { name: 'asc' } },
          { code: 'asc' },
        ],
        select: {
          id: true,
          code: true,
          year: true,
          batchGroup: {
            select: {
              id: true,
              name: true,
            },
          },
          batchGroupOld: true,
          batchGroupId: true,
          branchId: true,
          cluster: {
            select: {
              id: true,
              name: true,
            },
          },
          department: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
          branch: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
        },
      }),
    ]);

    this.logger.log(
      `Operation: ${USER_CATALOG_PATTERNS.BATCHES.LIST}, count: ${items.length}`,
    );

    return {
      items: items.map((batch) => ({
        id: batch.id,
        code: batch.code,
        year: batch.year,
        batchGroupId: batch.batchGroupId ?? undefined,
        batchGroup: batch.batchGroup || (batch.batchGroupOld as any) || null,
        branchId: batch.branchId ?? undefined,
        cluster: {
          id: batch.cluster.id,
          name: batch.cluster.name,
        },
        department: batch.department
          ? {
              id: batch.department.id,
              code: batch.department.code,
              name: batch.department.name,
            }
          : undefined,
        branch: batch.branch
          ? {
              id: batch.branch.id,
              code: batch.branch.code,
              name: batch.branch.name,
            }
          : undefined,
      })),
      total,
      page,
      pageSize,
    };
  }

  async getBatch(id: string): Promise<CatalogBatchDetail> {
    const batch = await this.prisma.batch.findUnique({
      where: { id },
      select: {
        id: true,
        code: true,
        year: true,
        batchGroup: {
          select: {
            id: true,
            name: true,
          },
        },
        batchGroupOld: true,
        batchGroupId: true,
        status: true,
        branchId: true,
        cluster: {
          select: {
            id: true,
            name: true,
          },
        },
        department: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
        branch: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
      },
    });

    if (!batch) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with ID '${id}' not found`,
      });
    }

    this.logger.log(
      `Operation: ${USER_CATALOG_PATTERNS.BATCHES.GET}, entityId: ${id}`,
    );

    return {
      id: batch.id,
      code: batch.code,
      year: batch.year,
      batchGroupId: batch.batchGroupId ?? undefined,
      batchGroup: batch.batchGroup || (batch.batchGroupOld as any) || null,
      status: batch.status as BatchStatus,
      branchId: batch.branchId ?? undefined,
      cluster: {
        id: batch.cluster.id,
        name: batch.cluster.name,
      },
      department: batch.department
        ? {
            id: batch.department.id,
            code: batch.department.code,
            name: batch.department.name,
          }
        : undefined,
      branch: batch.branch
        ? {
            id: batch.branch.id,
            code: batch.branch.code,
            name: batch.branch.name,
          }
        : undefined,
    };
  }

  async getFilters(): Promise<CatalogFiltersResponse> {
    const [departments, clusters, branches, batchGroups] = await Promise.all([
      this.prisma.department.findMany({
        where: { status: 'ACTIVE' },
        select: {
          id: true,
          code: true,
          name: true,
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.cluster.findMany({
        where: { status: 'ACTIVE' },
        select: {
          id: true,
          year: true,
          name: true,
        },
        orderBy: [{ year: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.branch.findMany({
        where: { status: 'ACTIVE' },
        select: {
          id: true,
          code: true,
          name: true,
        },
        orderBy: { code: 'asc' },
      }),
      this.prisma.batchGroup.findMany({
        where: { status: 'ACTIVE' },
        select: {
          id: true,
          name: true,
        },
        orderBy: { name: 'asc' },
      }),
    ]);

    this.logger.log(`Operation: ${USER_CATALOG_PATTERNS.FILTERS.GET}`);

    return {
      departments,
      clusters,
      branches,
      batchGroups,
    };
  }

  async listBranches(): Promise<CatalogBatchBranch[]> {
    return this.prisma.branch.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true, code: true, name: true },
      orderBy: { code: 'asc' },
    });
  }

  async listDepartments(): Promise<CatalogFilterDepartment[]> {
    return this.prisma.department.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true, code: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  async getDepartmentsByIds(ids: string[]): Promise<CatalogFilterDepartment[]> {
    return this.prisma.department.findMany({
      where: { id: { in: ids } },
      select: { id: true, code: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  async listBatchGroups(branchId?: string): Promise<CatalogBatchGroupItem[]> {
    const where: any = { status: 'ACTIVE' };
    if (branchId) {
      where.branchId = branchId;
    }
    return this.prisma.batchGroup.findMany({
      where,
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  async getBatchGroupsByIds(
    ids: string[],
  ): Promise<CatalogBatchGroupsByIdsResponse> {
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (uniqueIds.length === 0) return { groups: [] };

    const groups = await this.prisma.batchGroup.findMany({
      where: {
        id: { in: uniqueIds },
      },
      select: {
        id: true,
        name: true,
        branchId: true,
      },
    });

    return {
      groups: groups.map((g) => ({
        id: g.id,
        name: g.name,
        branchId: g.branchId ?? undefined,
      })),
    };
  }

  async getStudentProfile(studentId: string): Promise<StudentProfileDetail> {
    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      include: {
        batch: true,
        sections: {
          select: { partition: true, code: true },
        },
      },
    });

    if (!student) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Student with ID '${studentId}' not found`,
      });
    }

    this.logger.log(`Operation: ${USER_CATALOG_PATTERNS.STUDENTS.GET_PROFILE}, studentId: ${studentId}`);

    return {
      id: student.id,
      admissionNumber: student.admissionNumber,
      name: student.name,
      collegeEmail: student.collegeEmail,
      batchId: student.batchId,
      subGroup: student.subGroup as any,
      sections: student.sections,
      batchCode: student.batch.code,
      batchYear: student.batch.year,
    };
  }

  async getBatchStudents(batchId: string): Promise<CatalogBatchStudentItem[]> {
    const students = await this.prisma.student.findMany({
      where: { batchId },
      select: {
        id: true,
        admissionNumber: true,
        name: true,
        collegeEmail: true,
        subGroup: true,
        sections: {
          select: { partition: true, code: true },
        },
      },
      orderBy: { admissionNumber: 'asc' },
    });

    this.logger.log(
      `Operation: ${USER_CATALOG_PATTERNS.BATCHES.GET_STUDENTS}, batchId: ${batchId}, count: ${students.length}`,
    );

    return students.map((s) => ({
      id: s.id,
      admissionNumber: s.admissionNumber,
      name: s.name,
      collegeEmail: s.collegeEmail,
      subGroup: s.subGroup as any,
      sections: s.sections,
    }));
  }

  async getRoster(query: {
    batchId: string;
    subGroup?: SubGroup | null;
    partition?: string | null;
    code?: string | null;
  }): Promise<CatalogRosterResponse> {
    const batch = await this.prisma.batch.findUnique({
      where: { id: query.batchId },
      select: { id: true },
    });

    if (!batch) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with ID '${query.batchId}' not found`,
      });
    }

    const partition = query.partition || (query.subGroup ? 'LAB' : null);
    const code = query.code || (query.subGroup ? String(query.subGroup) : null);

    const where: Prisma.StudentWhereInput = {
      batchId: query.batchId,
      status: UserStatus.ACTIVE,
    };

    if (partition && code) {
      where.sections = {
        some: {
          partition,
          code,
        },
      };
    }

    const students = await this.prisma.student.findMany({
      where,
      select: {
        id: true,
        admissionNumber: true,
        name: true,
        subGroup: true,
        sections: {
          select: { partition: true, code: true },
        },
      },
      orderBy: { admissionNumber: 'asc' },
    });

    this.logger.log(
      `Operation: ${USER_CATALOG_PATTERNS.ROSTER.GET}, batchId: ${query.batchId}, count: ${students.length}`,
    );

    return {
      students: students.map((s) => ({
        studentId: s.id,
        admissionNumber: s.admissionNumber,
        name: s.name,
        subGroup: s.subGroup as SubGroup | null,
        sections: s.sections,
      })),
      total: students.length,
    };
  }

  async getStudentMe(studentId: string): Promise<StudentMeResponse> {
    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      select: {
        subGroup: true,
        sections: {
          select: { partition: true, code: true },
        },
        batch: {
          select: {
            id: true,
            code: true,
            batchGroup: true,
          },
        },
      },
    });

    if (!student || !student.batch) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Student with ID '${studentId}' not found`,
      });
    }

    this.logger.log(
      `Operation: ${USER_CATALOG_PATTERNS.STUDENT.ME}, studentId: ${studentId}`,
    );

    return {
      batchId: student.batch.id,
      batchCode: student.batch.code,
      batchGroup: student.batch.batchGroup as BatchGroup | null,
      subGroup: student.subGroup as SubGroup | null,
      sections: student.sections,
    };
  }

  async getTeachersByIds(
    teacherIds: string[],
  ): Promise<CatalogTeachersByIdsResponse> {
    const teachers = await this.prisma.teacher.findMany({
      where: {
        id: { in: teacherIds },
      },
      select: {
        id: true,
        name: true,
        shortCode: true,
        email: true,
      },
    });

    this.logger.log(
      `Operation: ${USER_CATALOG_PATTERNS.TEACHERS.BY_IDS}, requested: ${teacherIds.length}, found: ${teachers.length}`,
    );

    return {
      teachers: teachers.map((t) => ({
        id: t.id,
        name: t.name,
        shortCode: t.shortCode,
        email: t.email,
      })),
    };
  }

  async getTeachersByShortCodes(
    shortCodes: string[],
  ): Promise<CatalogTeachersByShortCodesResponse> {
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
        status: UserStatus.ACTIVE,
      },
      select: {
        id: true,
        name: true,
        shortCode: true,
        email: true,
      },
    });

    this.logger.log(
      `Operation: ${USER_CATALOG_PATTERNS.TEACHERS.BY_SHORT_CODES}, requested: ${shortCodes.length}, found: ${teachers.length}`,
    );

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
