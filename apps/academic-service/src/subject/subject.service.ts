import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import {
  ActorContext,
  AuditChange,
  CatalogFilterDepartment,
  CatalogSubjectItem,
  CreateSubjectPayload,
  ErrorCode,
  GetSubjectPayload,
  ListSubjectsPayload,
  ListSubjectsResponse,
  Role,
  SERVICES,
  SetSubjectActivePayload,
  SubjectResponse,
  SubjectType,
  UpdateSubjectPayload,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { Prisma } from '../generated/prisma/client';

@Injectable()
export class SubjectService {
  private readonly logger = new Logger(SubjectService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Optional()
    @Inject(SERVICES.USER)
    private readonly userClient?: ClientProxy,
  ) {}

  private async resolveDepartment(
    departmentId: string,
    actor?: ActorContext,
  ): Promise<{ id: string; code: string; name: string }> {
    if (this.userClient) {
      try {
        const depts = await firstValueFrom(
          this.userClient
            .send<CatalogFilterDepartment[]>(
              USER_CATALOG_PATTERNS.DEPARTMENTS.BY_IDS,
              {
                departmentIds: [departmentId],
                actor: actor ?? { userId: '00000000-0000-0000-0000-000000000000', role: Role.SUPER_ADMIN },
              },
            )
            .pipe(timeout(5000)),
        );
        if (depts && depts.length > 0) {
          return depts[0];
        }
      } catch (err: any) {
        this.logger.warn(
          `Failed to resolve department ${departmentId} via userClient: ${err?.message || err}`,
        );
      }
    }

    try {
      const deptRows: any[] = await this.prisma.$queryRawUnsafe(
        `SELECT id, code, name FROM users."Department" WHERE id = $1 LIMIT 1`,
        departmentId,
      );
      if (deptRows && deptRows.length > 0) {
        return deptRows[0];
      }
    } catch (err: any) {
      this.logger.warn(`Fallback query for department failed: ${err?.message || err}`);
    }

    throw new RpcException({
      code: ErrorCode.NOT_FOUND,
      message: `Department with ID '${departmentId}' not found`,
    });
  }

  private mapSubject(subject: any): SubjectResponse {
    return {
      id: subject.id,
      code: subject.code,
      name: subject.name,
      shortName: subject.shortName ?? null,
      type: (subject.type as SubjectType) ?? SubjectType.THEORY,
      departmentId: subject.departmentId,
      departmentCode: subject.departmentCode,
      departmentName: subject.departmentName,
      active: subject.active,
      createdAt: subject.createdAt.toISOString(),
      updatedAt: subject.updatedAt.toISOString(),
    };
  }

  async create(payload: CreateSubjectPayload): Promise<SubjectResponse> {
    const code = payload.code.trim().toUpperCase();
    const name = payload.name.trim();
    const shortName = payload.shortName ? payload.shortName.trim() : null;
    const type = payload.type ?? SubjectType.THEORY;

    if (shortName && shortName.length > 12) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Subject shortName cannot exceed 12 characters',
      });
    }

    if (!payload.departmentId) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'departmentId is required',
      });
    }

    const dept = await this.resolveDepartment(payload.departmentId, payload.actor);

    // Check for existing subject by code
    const existing = await this.prisma.subject.findUnique({
      where: { code },
    });
    if (existing) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: `Subject with code '${code}' already exists`,
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const subject = await tx.subject.create({
        data: {
          code,
          name,
          shortName: shortName ?? null,
          type,
          departmentId: dept.id,
          departmentCode: dept.code,
          departmentName: dept.name,
          active: true,
        },
      });

      await this.auditService.record(
        {
          actor: payload.actor,
          action: 'SUBJECT_CREATE',
          entityType: 'Subject',
          entityId: subject.id,
          summary: `Created subject ${subject.code} (${subject.name})`,
          changes: [
            { field: 'code', to: subject.code },
            { field: 'name', to: subject.name },
            { field: 'shortName', to: subject.shortName },
            { field: 'type', to: subject.type },
            { field: 'departmentId', to: dept.id },
            { field: 'departmentCode', to: dept.code },
            { field: 'departmentName', to: dept.name },
            { field: 'active', to: true },
          ],
        },
        tx,
      );

      return subject;
    });

    this.logger.log(`Created subject id: ${created.id}, code: ${created.code}`);
    return this.mapSubject(created);
  }

  async list(payload: ListSubjectsPayload): Promise<ListSubjectsResponse> {
    const page = Math.max(1, payload.page || 1);
    const pageSize = Math.min(500, Math.max(1, payload.pageSize || 20));
    const skip = (page - 1) * pageSize;

    const where: Prisma.SubjectWhereInput = {};
    if (payload.departmentId) {
      where.departmentId = payload.departmentId;
    }
    if (payload.groupId) {
      where.groupSubjects = {
        some: { batchGroupId: payload.groupId },
      };
    }
    if (payload.missingDepartment === true) {
      where.departmentId = null;
    }
    if (typeof payload.active === 'boolean') {
      where.active = payload.active;
    } else if (!payload.includeInactive) {
      where.active = true;
    }

    if (payload.search && payload.search.trim()) {
      const search = payload.search.trim();
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
        { shortName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.subject.count({ where }),
      this.prisma.subject.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { code: 'asc' },
      }),
    ]);

    return {
      items: items.map((s) => this.mapSubject(s)),
      total,
      page,
      pageSize,
    };
  }

  async get(payload: GetSubjectPayload): Promise<SubjectResponse> {
    const subject = await this.prisma.subject.findUnique({
      where: { id: payload.id },
    });
    if (!subject) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Subject not found',
      });
    }
    return this.mapSubject(subject);
  }

  async update(payload: UpdateSubjectPayload): Promise<SubjectResponse> {
    const existing = await this.prisma.subject.findUnique({
      where: { id: payload.id },
    });
    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Subject not found',
      });
    }

    if (!existing.departmentId && !payload.departmentId) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Department is required for this subject',
      });
    }

    const changes: AuditChange[] = [];
    const data: Prisma.SubjectUpdateInput = {};

    if (payload.departmentId && payload.departmentId !== existing.departmentId) {
      const dept = await this.resolveDepartment(payload.departmentId, payload.actor);
      data.departmentId = dept.id;
      data.departmentCode = dept.code;
      data.departmentName = dept.name;
      changes.push({
        field: 'departmentId',
        from: existing.departmentId,
        to: dept.id,
      });
    }

    if (payload.name !== undefined && payload.name.trim() !== existing.name) {
      const trimmedName = payload.name.trim();
      changes.push({ field: 'name', from: existing.name, to: trimmedName });
      data.name = trimmedName;
    }

    if (payload.shortName !== undefined) {
      const trimmedShortName = payload.shortName ? payload.shortName.trim() : null;
      if (trimmedShortName && trimmedShortName.length > 12) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Subject shortName cannot exceed 12 characters',
        });
      }
      if (trimmedShortName !== existing.shortName) {
        changes.push({ field: 'shortName', from: existing.shortName, to: trimmedShortName });
        data.shortName = trimmedShortName;
      }
    }

    if (payload.type !== undefined && payload.type !== existing.type) {
      changes.push({ field: 'type', from: existing.type, to: payload.type });
      data.type = payload.type;
    }

    if (payload.active !== undefined && payload.active !== existing.active) {
      changes.push({ field: 'active', from: existing.active, to: payload.active });
      data.active = payload.active;
    }

    if (changes.length === 0) {
      return this.mapSubject(existing);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const subject = await tx.subject.update({
        where: { id: payload.id },
        data,
      });

      await this.auditService.record(
        {
          actor: payload.actor,
          action: 'SUBJECT_UPDATE',
          entityType: 'Subject',
          entityId: subject.id,
          summary: `Updated subject ${subject.code}`,
          changes,
        },
        tx,
      );

      return subject;
    });

    this.logger.log(`Updated subject id: ${updated.id}, code: ${updated.code}`);
    return this.mapSubject(updated);
  }

  async setActive(payload: SetSubjectActivePayload): Promise<SubjectResponse> {
    return this.update({
      actor: payload.actor,
      id: payload.id,
      active: payload.active,
    });
  }

  async listCatalog(
    teacherId?: string,
  ): Promise<{ items: CatalogSubjectItem[] }> {
    const items = await this.prisma.subject.findMany({
      where: { active: true },
      select: {
        id: true,
        code: true,
        name: true,
        shortName: true,
        type: true,
      },
      orderBy: { code: 'asc' },
    });

    let teacherSubjectIds = new Set<string>();
    if (teacherId) {
      const slots = await this.prisma.timetableSlot.findMany({
        where: { teacherId },
        select: { subjectId: true },
        distinct: ['subjectId'],
      });
      teacherSubjectIds = new Set(slots.map((s) => s.subjectId));
    }

    const mapped = items.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      shortName: s.shortName ?? null,
      type: (s.type as SubjectType) ?? SubjectType.THEORY,
      ...(teacherId ? { taughtByMe: teacherSubjectIds.has(s.id) } : {}),
    }));

    if (teacherId) {
      mapped.sort((a, b) => {
        if (a.taughtByMe && !b.taughtByMe) return -1;
        if (!a.taughtByMe && b.taughtByMe) return 1;
        return a.code.localeCompare(b.code);
      });
    }

    return {
      items: mapped,
    };
  }
}
