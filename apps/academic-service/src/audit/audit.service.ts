import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  ActorContext,
  AuditAction,
  AuditChange,
  AuditEntryItem,
  ErrorCode,
  ListAuditEntriesInput,
  ListAuditEntriesResponse,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { maskChanges, maskSummary } from './audit-masking.util';

export interface RecordAuditEntryInput {
  actor: ActorContext;
  action: AuditAction | string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  changes?: AuditChange[] | null;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records an audit entry.
   * Applies data masking rules before persisting.
   * If a transaction client is provided, writes within that transaction.
   * Never logs entry contents.
   */
  async record(
    input: RecordAuditEntryInput,
    tx?: Prisma.TransactionClient,
  ): Promise<AuditEntryItem> {
    const maskedSummary = maskSummary(input.summary);
    const maskedChanges = maskChanges(input.changes);

    const client = tx || this.prisma;
    const entry = await client.auditEntry.create({
      data: {
        actorId: input.actor.userId,
        actorRole: input.actor.role || (input.actor as any).roles?.[0] || 'SYSTEM',
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        summary: maskedSummary,
        changes: (maskedChanges ?? Prisma.JsonNull) as any,
      },
    });

    // Note: Do not log entry contents (summary, changes, etc.)
    return {
      id: entry.id,
      occurredAt: entry.occurredAt.toISOString(),
      actorId: entry.actorId,
      actorRole: entry.actorRole,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      summary: entry.summary,
      changes: (entry.changes as any) ?? null,
    };
  }

  /**
   * Lists audit entries newest-first with pagination and filters.
   */
  async list(query: ListAuditEntriesInput): Promise<ListAuditEntriesResponse> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const skip = (page - 1) * pageSize;

    const where: Prisma.AuditEntryWhereInput = {};
    if (query.actorId) where.actorId = query.actorId;
    if (query.entityType) where.entityType = query.entityType;
    if (query.entityId) where.entityId = query.entityId;
    if (query.action) where.action = query.action;

    if (query.from || query.to) {
      where.occurredAt = {};
      if (query.from) where.occurredAt.gte = new Date(query.from);
      if (query.to) where.occurredAt.lte = new Date(query.to);
    }

    const [total, items] = await Promise.all([
      this.prisma.auditEntry.count({ where }),
      this.prisma.auditEntry.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { occurredAt: 'desc' },
      }),
    ]);

    return {
      items: items.map((item) => ({
        id: item.id,
        occurredAt: item.occurredAt.toISOString(),
        actorId: item.actorId,
        actorRole: item.actorRole,
        action: item.action,
        entityType: item.entityType,
        entityId: item.entityId,
        summary: item.summary,
        changes: (item.changes as any) ?? null,
      })),
      total,
      page,
      pageSize,
    };
  }

  /**
   * Retrieves a single audit entry by id.
   */
  async get(id: string): Promise<AuditEntryItem> {
    const item = await this.prisma.auditEntry.findUnique({
      where: { id },
    });

    if (!item) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Audit entry with ID '${id}' not found`,
      });
    }

    return {
      id: item.id,
      occurredAt: item.occurredAt.toISOString(),
      actorId: item.actorId,
      actorRole: item.actorRole,
      action: item.action,
      entityType: item.entityType,
      entityId: item.entityId,
      summary: item.summary,
      changes: (item.changes as any) ?? null,
    };
  }
}
