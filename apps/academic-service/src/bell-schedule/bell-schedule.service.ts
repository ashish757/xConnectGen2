import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  BatchGroup,
  BellPeriodItem,
  BellScheduleResponse,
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
      batchGroup: schedule.batchGroup as BatchGroup,
      name: schedule.name,
      periods: (schedule.periods || []).map((p: any) => ({
        id: p.id,
        periodNumber: p.periodNumber,
        startTime: p.startTime,
        endTime: p.endTime,
        lunchAfter: p.lunchAfter,
      })),
      createdAt: schedule.createdAt.toISOString(),
      updatedAt: schedule.updatedAt.toISOString(),
    };
  }

  async get(batchGroup: BatchGroup): Promise<BellScheduleResponse> {
    const schedule = await this.prisma.bellSchedule.findUnique({
      where: { batchGroup: batchGroup as PrismaBatchGroup },
      include: {
        periods: {
          orderBy: { periodNumber: 'asc' },
        },
      },
    });

    if (!schedule) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Bell schedule for ${batchGroup} not found`,
      });
    }

    return this.mapSchedule(schedule);
  }

  async replace(payload: ReplaceBellSchedulePayload): Promise<BellScheduleResponse> {
    const { batchGroup, periods } = payload;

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

    // Perform replacement in transaction
    const updated = await this.prisma.$transaction(async (tx) => {
      // Find or create the bell schedule for the batchGroup
      let schedule = await tx.bellSchedule.findUnique({
        where: { batchGroup: batchGroup as PrismaBatchGroup },
      });

      if (!schedule) {
        schedule = await tx.bellSchedule.create({
          data: {
            batchGroup: batchGroup as PrismaBatchGroup,
            name: `${batchGroup === BatchGroup.GROUP_1 ? 'Group 1' : 'Group 2'} Bell Schedule`,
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
          summary: `Replaced bell schedule for ${batchGroup} with ${sorted.length} periods`,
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
      `Replaced bell schedule for ${batchGroup}, scheduleId: ${updated.id}, periods: ${updated.periods.length}`,
    );

    return this.mapSchedule(updated);
  }
}
