import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  ActorContext,
  AuditChange,
  CatalogSubjectItem,
  CreateSubjectPayload,
  ErrorCode,
  GetSubjectPayload,
  ListSubjectsPayload,
  ListSubjectsResponse,
  SetSubjectActivePayload,
  SubjectResponse,
  UpdateSubjectPayload,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { Prisma } from '../generated/prisma/client';

@Injectable()
export class SubjectService {
  private readonly logger = new Logger(SubjectService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private mapSubject(subject: any): SubjectResponse {
    return {
      id: subject.id,
      code: subject.code,
      name: subject.name,
      active: subject.active,
      createdAt: subject.createdAt.toISOString(),
      updatedAt: subject.updatedAt.toISOString(),
    };
  }

  async create(payload: CreateSubjectPayload): Promise<SubjectResponse> {
    const code = payload.code.trim().toUpperCase();
    const name = payload.name.trim();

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
    const pageSize = Math.min(100, Math.max(1, payload.pageSize || 20));
    const skip = (page - 1) * pageSize;

    const where: Prisma.SubjectWhereInput = {};
    if (typeof payload.active === 'boolean') {
      where.active = payload.active;
    }

    if (payload.search && payload.search.trim()) {
      const search = payload.search.trim();
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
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

    const changes: AuditChange[] = [];
    const data: Prisma.SubjectUpdateInput = {};

    if (payload.name !== undefined && payload.name.trim() !== existing.name) {
      const trimmedName = payload.name.trim();
      changes.push({ field: 'name', from: existing.name, to: trimmedName });
      data.name = trimmedName;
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

  async listCatalog(): Promise<{ items: CatalogSubjectItem[] }> {
    const items = await this.prisma.subject.findMany({
      where: { active: true },
      select: {
        id: true,
        code: true,
        name: true,
      },
      orderBy: { code: 'asc' },
    });

    return { items };
  }
}
