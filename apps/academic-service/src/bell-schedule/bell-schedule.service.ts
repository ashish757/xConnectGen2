import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  BatchGroup,
  BellPeriodItem,
  BellScheduleResponse,
  CopyBellSchedulePayload,
  ErrorCode,
  ReplaceBellSchedulePayload,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ClockService } from '../clock/clock.service';
import { BatchGroup as PrismaBatchGroup } from '../generated/prisma/client';

@Injectable()
export class BellScheduleService {
  private readonly logger = new Logger(BellScheduleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly clockService: ClockService,
  ) {}

  private mapSchedule(schedule: any): BellScheduleResponse {
    return {
      id: schedule.id,
      batchGroupId: schedule.batchGroupId || undefined,
      batchGroupName: schedule.batchGroupName || undefined,
      batchGroup: schedule.batchGroup as BatchGroup,
      name: schedule.name,
      periods: (schedule.periods || []).map((p: any) => ({
        id: p.id,
        periodNumber: p.periodNumber,
        startTime: p.startTime,
        endTime: p.endTime,
        lunchAfter: p.lunchAfter ?? false,
      })),
      createdAt: schedule.createdAt.toISOString(),
      updatedAt: schedule.updatedAt.toISOString(),
    };
  }

  private async resolveBatchGroup(
    batchGroupId: string,
  ): Promise<{ id: string; name: string } | null> {
    try {
      const rows = await this.prisma.$queryRaw<Array<{ id: string; name: string }>>`
        SELECT id, name FROM users.batch_groups WHERE id = ${batchGroupId}::uuid LIMIT 1
      `;
      if (rows && rows.length > 0) {
        return rows[0];
      }
    } catch (e) {
      this.logger.debug(`Could not resolve batch group via queryRaw: ${e}`);
    }
    return null;
  }

  async get(
    identifier: { batchGroupId?: string; batchGroup?: BatchGroup } | string,
  ): Promise<BellScheduleResponse> {
    let batchGroupId: string | undefined;
    let batchGroup: BatchGroup | undefined;

    if (typeof identifier === 'string') {
      if (identifier.includes('-')) {
        batchGroupId = identifier;
      } else {
        batchGroup = identifier as BatchGroup;
      }
    } else if (identifier) {
      batchGroupId = identifier.batchGroupId;
      batchGroup = identifier.batchGroup;
    }

    let schedule = null;
    if (batchGroupId) {
      schedule = await this.prisma.bellSchedule.findUnique({
        where: { batchGroupId },
        include: {
          periods: {
            orderBy: { periodNumber: 'asc' },
          },
        },
      });
    }

    if (!schedule && batchGroup) {
      schedule = await this.prisma.bellSchedule.findFirst({
        where: { batchGroup: batchGroup as PrismaBatchGroup },
        include: {
          periods: {
            orderBy: { periodNumber: 'asc' },
          },
        },
      });
    }

    if (!schedule && batchGroupId) {
      schedule = await this.prisma.bellSchedule.findFirst({
        where: { id: batchGroupId },
        include: {
          periods: {
            orderBy: { periodNumber: 'asc' },
          },
        },
      });
    }

    if (!schedule) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Bell schedule for ${batchGroupId || batchGroup || 'group'} not found`,
      });
    }

    return this.mapSchedule(schedule);
  }

  async replace(payload: ReplaceBellSchedulePayload): Promise<BellScheduleResponse> {
    const { batchGroupId, batchGroup, periods } = payload;

    if (!periods || periods.length === 0) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'At least one period must be specified',
      });
    }

    if (periods.length > 10) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'A bell schedule cannot have more than 10 periods',
      });
    }

    // Sort periods by periodNumber
    const sorted = [...periods].sort((a, b) => a.periodNumber - b.periodNumber);

    // 1. Verify period numbers are contiguous starting from 1
    for (let i = 0; i < sorted.length; i++) {
      const expectedPeriodNumber = i + 1;
      if (sorted[i].periodNumber !== expectedPeriodNumber) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Period numbers must be sequential starting from 1. Expected periodNumber ${expectedPeriodNumber}, got ${sorted[i].periodNumber}`,
        });
      }
    }

    // 2. Verify each period's endTime is after startTime
    for (const p of sorted) {
      if (!this.clockService.isBeforeTime(p.startTime, p.endTime)) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Period ${p.periodNumber}: endTime (${p.endTime}) must be strictly after startTime (${p.startTime})`,
        });
      }
    }

    // 3. Verify periods are in order and non-overlapping
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];

      if (!this.clockService.isBeforeOrEqualTime(prev.endTime, curr.startTime)) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Period ${curr.periodNumber} startTime (${curr.startTime}) overlaps with period ${prev.periodNumber} endTime (${prev.endTime})`,
        });
      }
    }

    // 4. Verify lunchAfter count
    const lunchCount = sorted.filter((p) => p.lunchAfter === true).length;
    if (lunchCount > 1) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Only one period can have lunchAfter set to true',
      });
    }

    let targetGroupInfo: { id: string; name: string } | null = null;
    if (batchGroupId) {
      targetGroupInfo = await this.resolveBatchGroup(batchGroupId);
    }

    // Perform replacement in transaction
    const updated = await this.prisma.$transaction(async (tx) => {
      let schedule = null;

      if (batchGroupId) {
        schedule = await tx.bellSchedule.findUnique({
          where: { batchGroupId },
        });
      }

      if (!schedule && batchGroup) {
        schedule = await tx.bellSchedule.findFirst({
          where: { batchGroup: batchGroup as PrismaBatchGroup },
        });
      }

      if (!schedule) {
        schedule = await tx.bellSchedule.create({
          data: {
            batchGroupId: batchGroupId || null,
            batchGroupName: targetGroupInfo?.name || (batchGroup === BatchGroup.GROUP_1 ? 'Group 1' : 'Group 2'),
            batchGroup: (batchGroup as PrismaBatchGroup) || null,
            name: `${targetGroupInfo?.name || (batchGroup === BatchGroup.GROUP_1 ? 'Group 1' : 'Group 2')} Bell Schedule`,
          },
        });
      }

      // Delete old periods
      await tx.bellPeriod.deleteMany({
        where: { scheduleId: schedule.id },
      });

      // Insert new periods
      await tx.bellPeriod.createMany({
        data: sorted.map((p) => ({
          scheduleId: schedule.id,
          periodNumber: p.periodNumber,
          startTime: p.startTime,
          endTime: p.endTime,
          lunchAfter: p.lunchAfter ?? false,
        })),
      });

      // Record audit entry
      await this.auditService.record(
        {
          actor: payload.actor,
          action: 'BELL_SCHEDULE_REPLACE',
          entityType: 'BellSchedule',
          entityId: schedule.id,
          summary: `Replaced bell schedule for ${batchGroupId || batchGroup} with ${sorted.length} periods`,
          changes: [
            { field: 'periodCount', to: sorted.length },
            { field: 'periods', to: sorted.map((p) => `P${p.periodNumber}: ${p.startTime}-${p.endTime}`) },
          ],
        },
        tx,
      );

      // Fetch fresh schedule with periods
      return tx.bellSchedule.findUniqueOrThrow({
        where: { id: schedule.id },
        include: {
          periods: {
            orderBy: { periodNumber: 'asc' },
          },
        },
      });
    });

    this.logger.log(
      `Replaced bell schedule for ${batchGroupId || batchGroup}, scheduleId: ${updated.id}, periods: ${updated.periods.length}`,
    );

    return this.mapSchedule(updated);
  }

  async copy(payload: CopyBellSchedulePayload): Promise<BellScheduleResponse> {
    const { sourceGroupId, targetGroupId, actor } = payload;
    if (!sourceGroupId || !targetGroupId) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Both sourceGroupId and targetGroupId are required',
      });
    }

    const sourceSchedule = await this.prisma.bellSchedule.findFirst({
      where: {
        OR: [
          { batchGroupId: sourceGroupId },
          { id: sourceGroupId },
          { batchGroup: sourceGroupId as any },
        ],
      },
      include: {
        periods: {
          orderBy: { periodNumber: 'asc' },
        },
      },
    });

    if (!sourceSchedule || !sourceSchedule.periods.length) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Source bell schedule not found for ${sourceGroupId}`,
      });
    }

    const targetGroupInfo = await this.resolveBatchGroup(targetGroupId);

    const updated = await this.prisma.$transaction(async (tx) => {
      let targetSchedule = await tx.bellSchedule.findFirst({
        where: {
          OR: [
            { batchGroupId: targetGroupId },
            { id: targetGroupId },
          ],
        },
      });

      if (!targetSchedule) {
        targetSchedule = await tx.bellSchedule.create({
          data: {
            batchGroupId: targetGroupId,
            batchGroupName: targetGroupInfo?.name || 'Group',
            name: `${targetGroupInfo?.name || 'Group'} Bell Schedule`,
          },
        });
      }

      await tx.bellPeriod.deleteMany({
        where: { scheduleId: targetSchedule.id },
      });

      await tx.bellPeriod.createMany({
        data: sourceSchedule.periods.map((p) => ({
          scheduleId: targetSchedule.id,
          periodNumber: p.periodNumber,
          startTime: p.startTime,
          endTime: p.endTime,
          lunchAfter: p.lunchAfter ?? false,
        })),
      });

      await this.auditService.record(
        {
          actor,
          action: 'BELL_SCHEDULE_COPY',
          entityType: 'BellSchedule',
          entityId: targetSchedule.id,
          summary: `Copied bell schedule from ${sourceGroupId} to ${targetGroupId}`,
          changes: [
            { field: 'copiedFrom', to: sourceGroupId },
            { field: 'periodCount', to: sourceSchedule.periods.length },
          ],
        },
        tx,
      );

      return tx.bellSchedule.findUniqueOrThrow({
        where: { id: targetSchedule.id },
        include: {
          periods: {
            orderBy: { periodNumber: 'asc' },
          },
        },
      });
    });

    this.logger.log(
      `Copied bell schedule from ${sourceGroupId} to ${targetGroupId}, new scheduleId: ${updated.id}`,
    );

    return this.mapSchedule(updated);
  }
}
