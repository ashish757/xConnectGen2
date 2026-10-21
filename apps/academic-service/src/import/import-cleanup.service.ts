import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ImportJobStatus } from '@xconnect/contracts';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ImportCleanupService {
  private readonly logger = new Logger(ImportCleanupService.name);
  private readonly cleanupRetentionDays: number;
  private readonly purgeRetentionDays: number;

  constructor(private readonly prisma: PrismaService) {
    this.cleanupRetentionDays = process.env.IMPORT_CLEANUP_RETENTION_DAYS
      ? parseInt(process.env.IMPORT_CLEANUP_RETENTION_DAYS, 10)
      : 7;
    this.purgeRetentionDays = process.env.IMPORT_PURGE_RETENTION_DAYS
      ? parseInt(process.env.IMPORT_PURGE_RETENTION_DAYS, 10)
      : 90;
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async handleCron(): Promise<void> {
    await this.runCleanup();
  }

  async runCleanup(): Promise<{
    cleanedRows: number;
    deletedJobs: number;
  }> {
    const now = new Date();
    const cleanupCutoff = new Date(
      now.getTime() - this.cleanupRetentionDays * 24 * 60 * 60 * 1000,
    );
    const purgeCutoff = new Date(
      now.getTime() - this.purgeRetentionDays * 24 * 60 * 60 * 1000,
    );

    // 1. Null raw and normalized for rows belonging to COMPLETED or CANCELLED jobs older than cleanupCutoff
    const eligibleJobs = await this.prisma.importJob.findMany({
      where: {
        status: { in: [ImportJobStatus.COMPLETED, ImportJobStatus.CANCELLED] },
        OR: [
          { completedAt: { lte: cleanupCutoff } },
          { completedAt: null, updatedAt: { lte: cleanupCutoff } },
        ],
      },
      select: { id: true },
    });

    let cleanedRows = 0;
    if (eligibleJobs.length > 0) {
      const jobIds = eligibleJobs.map((j) => j.id);
      const res = await this.prisma.importRow.updateMany({
        where: {
          jobId: { in: jobIds },
          OR: [{ raw: { not: Prisma.DbNull } }, { normalized: { not: Prisma.DbNull } }],
        },
        data: {
          raw: Prisma.DbNull,
          normalized: Prisma.DbNull,
        },
      });
      cleanedRows = res.count;
    }

    // 2. Delete jobs and rows older than purgeCutoff
    const deleteRes = await this.prisma.importJob.deleteMany({
      where: {
        createdAt: { lte: purgeCutoff },
        status: { in: [ImportJobStatus.COMPLETED, ImportJobStatus.CANCELLED] },
      },
    });

    this.logger.log(
      `Import cleanup: nullified payloads in ${cleanedRows} row(s), purged ${deleteRes.count} old job(s)`,
    );

    return {
      cleanedRows,
      deletedJobs: deleteRes.count,
    };
  }
}
