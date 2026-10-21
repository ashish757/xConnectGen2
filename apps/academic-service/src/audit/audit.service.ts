import { Injectable, Logger } from '@nestjs/common';
import {
  ActorContext,
  AuditAction,
  AuditChange,
  AuditEntryItem,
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
        actorRole: input.actor.role,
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
}
