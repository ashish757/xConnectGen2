import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  SecurityEventType,
  type RecordSecurityEventInput,
  type ListSecurityEventsInput,
  type ListSecurityEventsResponse,
  type SecurityEventsSummaryResponse,
} from '@xconnect/contracts';

@Injectable()
export class SecurityEventService {
  private readonly logger = new Logger(SecurityEventService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records a security event.
   * CRITICAL PRIVACY RULE: For LOGIN_FAILURE events, never store identifiers
   * (e.g. mistyped passwords in username fields or unknown emails).
   */
  async record(input: RecordSecurityEventInput): Promise<void> {
    try {
      const sanitizedUserId =
        input.eventType === SecurityEventType.LOGIN_FAILURE ? null : (input.userId ?? null);

      // Sanitize details to never hold secrets
      const sanitizedDetails = input.details ? { ...input.details } : null;
      if (sanitizedDetails) {
        delete (sanitizedDetails as any).password;
        delete (sanitizedDetails as any).token;
        delete (sanitizedDetails as any).otp;
      }

      await this.prisma.securityEvent.create({
        data: {
          eventType: input.eventType as any,
          userId: sanitizedUserId,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
          details: sanitizedDetails ? (sanitizedDetails as any) : undefined,
        },
      });
    } catch (err) {
      // Security event logging must never crash the primary auth flow
      this.logger.error('Failed to record security event', err);
    }
  }

  async list(input: ListSecurityEventsInput): Promise<ListSecurityEventsResponse> {
    const page = Math.max(1, input.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, input.pageSize ?? 20));
    const skip = (page - 1) * pageSize;

    const where: any = {};
    if (input.eventType) {
      where.eventType = input.eventType;
    }
    if (input.userId) {
      where.userId = input.userId;
    }
    if (input.startDate || input.endDate) {
      where.createdAt = {};
      if (input.startDate) where.createdAt.gte = new Date(input.startDate);
      if (input.endDate) where.createdAt.lte = new Date(input.endDate);
    }

    const [total, items] = await Promise.all([
      this.prisma.securityEvent.count({ where }),
      this.prisma.securityEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);

    return {
      total,
      page,
      pageSize,
      items: items.map((item) => ({
        id: item.id,
        eventType: item.eventType as unknown as SecurityEventType,
        userId: item.userId,
        ipAddress: item.ipAddress,
        userAgent: item.userAgent,
        details: item.details as Record<string, any> | null,
        createdAt: item.createdAt.toISOString(),
      })),
    };
  }

  async getSummary(): Promise<SecurityEventsSummaryResponse> {
    const [
      loginSuccessCount,
      loginFailureCount,
      lockoutCount,
      refreshReuseCount,
      passwordChangedCount,
      recentItems,
    ] = await Promise.all([
      this.prisma.securityEvent.count({ where: { eventType: SecurityEventType.LOGIN_SUCCESS as any } }),
      this.prisma.securityEvent.count({ where: { eventType: SecurityEventType.LOGIN_FAILURE as any } }),
      this.prisma.securityEvent.count({ where: { eventType: SecurityEventType.ACCOUNT_LOCKOUT as any } }),
      this.prisma.securityEvent.count({ where: { eventType: SecurityEventType.REFRESH_REUSE_DETECTED as any } }),
      this.prisma.securityEvent.count({ where: { eventType: SecurityEventType.PASSWORD_CHANGED as any } }),
      this.prisma.securityEvent.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    return {
      loginSuccessCount,
      loginFailureCount,
      lockoutCount,
      refreshReuseCount,
      passwordChangedCount,
      recentEvents: recentItems.map((item) => ({
        id: item.id,
        eventType: item.eventType as unknown as SecurityEventType,
        userId: item.userId,
        ipAddress: item.ipAddress,
        userAgent: item.userAgent,
        details: item.details as Record<string, any> | null,
        createdAt: item.createdAt.toISOString(),
      })),
    };
  }

  /**
   * Purges security events older than retentionDays (default 90 days).
   * Sets local transaction variable to satisfy append-only database trigger.
   */
  async purgePastRetention(retentionDays = 90): Promise<number> {
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
    return await this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe("SET LOCAL xconnect.security_event_purge = 'on'");
      const result = await tx.securityEvent.deleteMany({
        where: {
          createdAt: {
            lt: cutoff,
          },
        },
      });
      return result.count;
    });
  }
}
