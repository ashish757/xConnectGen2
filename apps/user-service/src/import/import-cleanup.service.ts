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
  private readonly secretExpiryHours: number;

  constructor(private readonly prisma: PrismaService) {
    this.cleanupRetentionDays = process.env.IMPORT_CLEANUP_RETENTION_DAYS
      ? parseInt(process.env.IMPORT_CLEANUP_RETENTION_DAYS, 10)
      : 7;
    this.purgeRetentionDays = process.env.IMPORT_PURGE_RETENTION_DAYS
      ? parseInt(process.env.IMPORT_PURGE_RETENTION_DAYS, 10)
      : 90;
    this.secretExpiryHours = process.env.IMPORT_SECRET_EXPIRY_HOURS
      ? parseInt(process.env.IMPORT_SECRET_EXPIRY_HOURS, 10)
      : 24;
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async handleCron(): Promise<void> {
    await this.runCleanup();
  }

  async runCleanup(): Promise<{
    cleanedRows: number;
    deletedJobs: number;
    expiredSecrets: number;
  }> {
    const now = new Date();
    const cleanupCutoff = new Date(
      now.getTime() - this.cleanupRetentionDays * 24 * 60 * 60 * 1000,
    );
    const purgeCutoff = new Date(
      now.getTime() - this.purgeRetentionDays * 24 * 60 * 60 * 1000,
    );
    const secretCutoff = new Date(
      now.getTime() - this.secretExpiryHours * 60 * 60 * 1000,
    );

    // 1. Null secrets older than secretCutoff even if never retrieved
    const expiredSecretJobs = await this.prisma.importJob.findMany({
      where: {
        createdAt: { lte: secretCutoff },
      },
      select: { id: true },
    });

    let expiredSecrets = 0;
    if (expiredSecretJobs.length > 0) {
      const res = await this.prisma.importRow.updateMany({
        where: {
          jobId: { in: expiredSecretJobs.map((j) => j.id) },
          secret: { not: null },
        },
        data: {
          secret: null,
        },
      });
      expiredSecrets = res.count;
    }

    // 2. Null raw and normalized for rows belonging to COMPLETED or CANCELLED jobs older than cleanupCutoff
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

    // 3. Delete jobs and rows older than purgeCutoff
    const deleteRes = await this.prisma.importJob.deleteMany({
      where: {
        createdAt: { lte: purgeCutoff },
      },
    });
    const deletedJobs = deleteRes.count;

    if (cleanedRows > 0 || deletedJobs > 0 || expiredSecrets > 0) {
      this.logger.log(
        `Import privacy cleanup: cleanedRows=${cleanedRows}, deletedJobs=${deletedJobs}, expiredSecrets=${expiredSecrets}`,
      );
    }

    return { cleanedRows, deletedJobs, expiredSecrets };
  }
}
