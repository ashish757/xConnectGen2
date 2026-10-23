import { Injectable, Logger } from '@nestjs/common';
import {
  BatchGroup,
  BatchStatus,
  LookupBatchesByCodesResponse,
  LookupTeachersByEmailsResponse,
  USER_ADMIN_PATTERNS,
  UserStatus,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class LookupService {
  private readonly logger = new Logger(LookupService.name);

  constructor(private readonly prisma: PrismaService) {}

  async lookupBatchesByCodes(
    codes: string[],
  ): Promise<LookupBatchesByCodesResponse> {
    const trimmedCodes = codes.map((c) => c.trim()).filter(Boolean);

    const batches = await this.prisma.batch.findMany({
      where: {
        code: { in: trimmedCodes },
      },
      select: {
        id: true,
        code: true,
        year: true,
        batchGroup: true,
        batchGroupId: true,
        batchGroupOld: true,
        status: true,
      },
    });

    const groupIds = Array.from(new Set(batches.map((b) => b.batchGroupId).filter(Boolean) as string[]));
    const groupNameMap = new Map<string, string>();
    if (groupIds.length > 0) {
      const groups = await this.prisma.batchGroup.findMany({
        where: { id: { in: groupIds } },
        select: { id: true, name: true },
      });
      for (const g of groups) {
        groupNameMap.set(g.id, g.name);
      }
    }

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.LOOKUP.BATCHES_BY_CODES}, requested: ${codes.length}, found: ${batches.length}`,
    );

    return {
      batches: batches.map((b) => ({
        id: b.id,
        code: b.code,
        year: b.year,
        batchGroup: (b.batchGroupOld || b.batchGroup) as BatchGroup | null,
        batchGroupId: b.batchGroupId,
        batchGroupName: b.batchGroupId ? groupNameMap.get(b.batchGroupId) || null : null,
        status: b.status as BatchStatus,
      })),
    };
  }

  async lookupTeachersByEmails(
    emails: string[],
  ): Promise<LookupTeachersByEmailsResponse> {
    const normalizedEmails = emails
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);

    const teachers = await this.prisma.teacher.findMany({
      where: {
        email: { in: normalizedEmails },
      },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
      },
    });

    this.logger.log(
      `Operation: ${USER_ADMIN_PATTERNS.LOOKUP.TEACHERS_BY_EMAILS}, requested: ${emails.length}, found: ${teachers.length}`,
    );

    return {
      teachers: teachers.map((t) => ({
        id: t.id,
        name: t.name,
        email: t.email,
        status: t.status as UserStatus,
      })),
    };
  }
}
