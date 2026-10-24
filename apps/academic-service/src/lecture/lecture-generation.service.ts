import { randomUUID } from 'crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { RpcException } from '@nestjs/microservices';
import { DateTime } from 'luxon';
import {
  ApplyTimetableFromPayload,
  ApplyTimetableFromResponse,
  BatchGroup,
  CancelReason,
  ErrorCode,
  GenerateLecturesRangePayload,
  GenerateLecturesResponse,
  LectureSource,
  LectureStatus,
  SlotKind,
  SubGroup,
  calculatePeriodTimes,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { ClockService } from '../clock/clock.service';
import { AuditService } from '../audit/audit.service';
import { DaySettingsService } from '../day-settings/day-settings.service';
import {
  ATTENDANCE_SESSION_CHECKER,
  DefaultAttendanceSessionChecker,
  IAttendanceSessionChecker,
} from './interfaces/attendance-session-checker.interface';
import {
  CALENDAR_DAY_CHECKER,
  DefaultCalendarDayChecker,
  ICalendarDayChecker,
} from './interfaces/calendar-day-checker.interface';
import {
  BatchGroup as PrismaBatchGroup,
  CancelReason as PrismaCancelReason,
  LectureSource as PrismaLectureSource,
  LectureStatus as PrismaLectureStatus,
  SlotKind as PrismaSlotKind,
  SubGroup as PrismaSubGroup,
  TimetableStatus as PrismaTimetableStatus,
} from '../generated/prisma/client';

export const GENERATION_HORIZON_DAYS = 21;
export const ATTENDANCE_BACKDATING_LIMIT_DAYS = 30;

@Injectable()
export class LectureGenerationService {
  private readonly logger = new Logger(LectureGenerationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clockService: ClockService,
    private readonly auditService: AuditService,
    private readonly daySettingsService: DaySettingsService,
    @Optional()
    @Inject(ATTENDANCE_SESSION_CHECKER)
    private readonly attendanceChecker: IAttendanceSessionChecker = new DefaultAttendanceSessionChecker(),
    @Optional()
    @Inject(CALENDAR_DAY_CHECKER)
    private readonly calendarDayChecker: ICalendarDayChecker = new DefaultCalendarDayChecker(),
  ) {}

  /**
   * Generates lectures for a given active timetable across a calendar date range.
   * Idempotent: existing lectures are never duplicated.
   * Skips Saturday and Sunday.
   * Respects calendar day holidays and shortened days via ICalendarDayChecker hook.
   */
  async generateForTimetable(
    timetable: any,
    fromDateStr: string,
    toDateStr: string,
  ): Promise<{ createdCount: number; skippedCount: number }> {
    if (timetable.status !== PrismaTimetableStatus.ACTIVE) {
      return { createdCount: 0, skippedCount: 0 };
    }

    if (timetable.batchId && timetable.batchGroupId) {
      try {
        const rows = await this.prisma.$queryRaw<Array<{ batchGroupId: string }>>`
          SELECT "batchGroupId" FROM users.batches WHERE id = ${timetable.batchId}::uuid LIMIT 1
        `;
        if (rows && rows.length > 0 && rows[0].batchGroupId && rows[0].batchGroupId !== timetable.batchGroupId) {
          this.logger.warn(`Skipping lecture generation for timetable ${timetable.id}: batch group changed`);
          await this.prisma.timetable.update({
            where: { id: timetable.id },
            data: { needsReview: true },
          });
          return { createdCount: 0, skippedCount: 0 };
        }
      } catch (e) {
        // ignore
      }
    }

    const slots = timetable.slots || [];
    if (slots.length === 0) {
      return { createdCount: 0, skippedCount: 0 };
    }

    const settings = await this.daySettingsService.getSettingsConfig();
    const lunchAfterPeriod = (timetable as any).lunchAfterPeriod || 4;

    const ttEffectiveFrom = timetable.effectiveFrom.toISOString().slice(0, 10);
    const ttEffectiveTo = timetable.effectiveTo
      ? timetable.effectiveTo.toISOString().slice(0, 10)
      : null;

    // Constrain requested range within timetable effective range
    const effectiveStartStr =
      fromDateStr < ttEffectiveFrom ? ttEffectiveFrom : fromDateStr;
    const effectiveEndStr =
      ttEffectiveTo && toDateStr > ttEffectiveTo ? ttEffectiveTo : toDateStr;

    if (effectiveStartStr > effectiveEndStr) {
      return { createdCount: 0, skippedCount: 0 };
    }

    let startDt = DateTime.fromISO(effectiveStartStr, {
      zone: this.clockService.timezone,
    });
    const endDt = DateTime.fromISO(effectiveEndStr, {
      zone: this.clockService.timezone,
    });

    let createdCount = 0;
    let skippedCount = 0;

    while (startDt <= endDt) {
      const weekday = startDt.weekday; // 1 (Mon) - 5 (Fri), 6 (Sat), 7 (Sun)

      // Skip Sunday (7), and skip Saturday (6) unless timetable has Saturday slots
      if (weekday > 6 || (weekday === 6 && !slots.some((s: any) => s.dayOfWeek === 6))) {
        startDt = startDt.plus({ days: 1 });
        continue;
      }

      const currentDateStr = startDt.toFormat('yyyy-MM-dd');
      const daySlots = slots.filter((s: any) => s.dayOfWeek === weekday);

      if (daySlots.length > 0) {
        const calDayInfo = await this.calendarDayChecker.getCalendarDayInfo(
          currentDateStr,
          timetable.batchId,
          timetable.batchGroup as BatchGroup,
        );

        // Fetch existing lectures for this batch on this date to ensure idempotency
        const existingLectures = await this.prisma.lecture.findMany({
          where: {
            batchId: timetable.batchId,
            lectureDate: new Date(`${currentDateStr}T00:00:00.000Z`),
          },
        });

        const existingMap = new Map<string, any>();
        for (const el of existingLectures) {
          existingMap.set(`${el.periodNumber}_${el.subGroupKey}`, el);
        }

        for (const slot of daySlots) {
          const duration = slot.durationPeriods || 1;

          // Check if any period of the block already exists
          let anyPeriodExists = false;
          for (let p = 0; p < duration; p++) {
            const key = `${slot.periodNumber + p}_${slot.subGroupKey}`;
            if (existingMap.has(key)) {
              anyPeriodExists = true;
              break;
            }
          }

          if (anyPeriodExists) {
            skippedCount += duration;
            continue;
          }

          let status: PrismaLectureStatus = PrismaLectureStatus.SCHEDULED;
          let cancelReason: PrismaCancelReason | null = null;

          if (calDayInfo?.isHoliday) {
            status = PrismaLectureStatus.CANCELLED;
            cancelReason = (calDayInfo.cancelReason as PrismaCancelReason) || PrismaCancelReason.HOLIDAY;
          } else if (
            calDayInfo?.isShortened &&
            calDayInfo.shortenedAfterPeriod &&
            slot.periodNumber + duration - 1 > calDayInfo.shortenedAfterPeriod
          ) {
            status = PrismaLectureStatus.CANCELLED;
            cancelReason = PrismaCancelReason.SHORTENED_DAY;
          }

          const blockId = duration > 1 ? randomUUID() : null;

          for (let i = 0; i < duration; i++) {
            const periodNum = slot.periodNumber + i;
            const periodTimes = calculatePeriodTimes(
              periodNum,
              settings,
              lunchAfterPeriod,
            );
            const startsAt = this.clockService.istTimeToUtcInstant(
              currentDateStr,
              periodTimes.startTime,
            );
            const endsAt = this.clockService.istTimeToUtcInstant(
              currentDateStr,
              periodTimes.endTime,
            );

            try {
              await this.prisma.lecture.create({
                data: {
                  batchId: timetable.batchId,
                  batchCode: timetable.batchCode,
                  batchGroup: timetable.batchGroup,
                  batchGroupId: timetable.batchGroupId || null,
                  batchGroupName: timetable.batchGroupName || null,
                  subGroupKey: slot.subGroupKey,
                  subGroup: slot.subGroup ? (slot.subGroup as PrismaSubGroup) : null,
                  sectionPartition: slot.sectionPartition || null,
                  sectionCode: slot.sectionCode || null,
                  lectureDate: new Date(`${currentDateStr}T00:00:00.000Z`),
                  periodNumber: periodNum,
                  durationPeriods: 1,
                  blockId,
                  blockIndex: duration > 1 ? i + 1 : null,
                  blockSize: duration,
                  startsAt,
                  endsAt,
                  subjectId: slot.subjectId,
                  subjectCode: slot.subjectCode,
                  subjectName: slot.subjectName,
                  teacherId: slot.teacherId,
                  teacherName: slot.teacherName,
                  room: slot.roomLabel || slot.room || null,
                  roomLabel: slot.roomLabel || slot.room || null,
                  kind: slot.kind as PrismaSlotKind,
                  status,
                  cancelReason,
                  source: PrismaLectureSource.TEMPLATE,
                  timetableId: timetable.id,
                  slotId: slot.id,
                },
              });
              createdCount++;
            } catch (err: any) {
              if (err?.code === 'P2002') {
                skippedCount++;
              } else {
                throw err;
              }
            }
          }
        }
      }

      startDt = startDt.plus({ days: 1 });
    }

    return { createdCount, skippedCount };
  }

  /**
   * Generates lectures when a timetable is activated.
   * Range: from max(today - 30 days, effectiveFrom) up to min(effectiveTo ?? (today + 21 days), today + 21 days).
   */
  async generateOnActivation(
    timetable: any,
  ): Promise<{ createdCount: number; skippedCount: number }> {
    const today = this.clockService.todayIst();
    const backdateLimit = DateTime.fromISO(today, {
      zone: this.clockService.timezone,
    })
      .minus({ days: ATTENDANCE_BACKDATING_LIMIT_DAYS })
      .toFormat('yyyy-MM-dd');

    const ttEffectiveFrom = timetable.effectiveFrom.toISOString().slice(0, 10);
    const fromDate = ttEffectiveFrom > backdateLimit ? ttEffectiveFrom : backdateLimit;

    const horizonDate = DateTime.fromISO(today, {
      zone: this.clockService.timezone,
    })
      .plus({ days: GENERATION_HORIZON_DAYS })
      .toFormat('yyyy-MM-dd');

    const ttEffectiveTo = timetable.effectiveTo
      ? timetable.effectiveTo.toISOString().slice(0, 10)
      : null;

    const toDate =
      ttEffectiveTo && ttEffectiveTo < horizonDate ? ttEffectiveTo : horizonDate;

    if (fromDate > toDate) {
      return { createdCount: 0, skippedCount: 0 };
    }

    const loadedTimetable = timetable.slots
      ? timetable
      : await this.prisma.timetable.findUnique({
          where: { id: timetable.id },
          include: { slots: true },
        });

    return this.generateForTimetable(loadedTimetable, fromDate, toDate);
  }

  /**
   * Nightly scheduled generation at 01:00 IST.
   * Extends the 21-day horizon for all active timetables.
   */
  @Cron('0 1 * * *', { timeZone: 'Asia/Kolkata' })
  async handleNightlyGeneration(): Promise<void> {
    this.logger.log('Nightly lecture generation starting (01:00 IST)...');
    try {
      const result = await this.generateForActiveTimetables(GENERATION_HORIZON_DAYS);
      this.logger.log(
        `Nightly generation completed: created ${result.createdCount}, skipped ${result.skippedCount}`,
      );
    } catch (err: any) {
      this.logger.error(`Nightly lecture generation error: ${err.message}`);
    }
  }

  /**
   * Generates lectures for all active timetables up to the horizon.
   */
  async generateForActiveTimetables(
    horizonDays: number = GENERATION_HORIZON_DAYS,
  ): Promise<{ createdCount: number; skippedCount: number }> {
    const today = this.clockService.todayIst();
    const toDate = DateTime.fromISO(today, {
      zone: this.clockService.timezone,
    })
      .plus({ days: horizonDays })
      .toFormat('yyyy-MM-dd');

    const activeTimetables = await this.prisma.timetable.findMany({
      where: { status: PrismaTimetableStatus.ACTIVE },
      include: { slots: true },
    });

    let createdTotal = 0;
    let skippedTotal = 0;

    for (const tt of activeTimetables) {
      const res = await this.generateForTimetable(tt, today, toDate);
      createdTotal += res.createdCount;
      skippedTotal += res.skippedCount;
    }

    return { createdCount: createdTotal, skippedCount: skippedTotal };
  }

  /**
   * Admin triggered generation for a specific batch (or all active) and date range.
   */
  async generateRange(
    payload: GenerateLecturesRangePayload,
  ): Promise<GenerateLecturesResponse> {
    const { actor, batchId, fromDate, toDate } = payload;

    if (toDate < fromDate) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'toDate cannot be before fromDate',
      });
    }

    let timetables: any[];

    if (batchId) {
      const tt = await this.prisma.timetable.findFirst({
        where: {
          batchId,
          status: PrismaTimetableStatus.ACTIVE,
        },
        include: { slots: true },
        orderBy: { effectiveFrom: 'desc' },
      });

      if (!tt) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `No active timetable found for batch '${batchId}'`,
        });
      }
      timetables = [tt];
    } else {
      timetables = await this.prisma.timetable.findMany({
        where: { status: PrismaTimetableStatus.ACTIVE },
        include: { slots: true },
      });
    }

    let createdTotal = 0;
    let skippedTotal = 0;

    for (const tt of timetables) {
      const res = await this.generateForTimetable(tt, fromDate, toDate);
      createdTotal += res.createdCount;
      skippedTotal += res.skippedCount;
    }

    await this.auditService.record({
      actor,
      action: 'LECTURES_GENERATED',
      entityType: 'LECTURE',
      summary: `Generated lectures from ${fromDate} to ${toDate} (${createdTotal} created, ${skippedTotal} skipped)`,
      changes: [
        { field: 'fromDate', to: fromDate },
        { field: 'toDate', to: toDate },
        { field: 'createdCount', to: createdTotal },
        { field: 'skippedCount', to: skippedTotal },
      ],
    });

    return {
      createdCount: createdTotal,
      skippedCount: skippedTotal,
      message: `Generated ${createdTotal} lecture(s), ${skippedTotal} skipped across ${timetables.length} timetable(s)`,
    };
  }

  /**
   * Applies pattern changes from a chosen date onwards.
   * Updates in place, creates missing, or marks CANCELLED (PATTERN_CHANGE) if no longer in the pattern.
   * Never touches OVERRIDE or EXTRA lectures.
   * Never touches lectures that already have an attendance session.
   */
  async applyTimetableFrom(
    payload: ApplyTimetableFromPayload,
  ): Promise<ApplyTimetableFromResponse> {
    const { actor, timetableId, fromDate } = payload;

    const timetable = await this.prisma.timetable.findUnique({
      where: { id: timetableId },
      include: { slots: true },
    });

    if (!timetable) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Timetable with id '${timetableId}' not found`,
      });
    }

    if (timetable.status !== PrismaTimetableStatus.ACTIVE) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Timetable must be ACTIVE to apply pattern changes',
      });
    }

    const settings = await this.daySettingsService.getSettingsConfig();
    const lunchAfterPeriod = (timetable as any).lunchAfterPeriod || 4;

    const today = this.clockService.todayIst();
    const horizonDate = DateTime.fromISO(today, {
      zone: this.clockService.timezone,
    })
      .plus({ days: GENERATION_HORIZON_DAYS })
      .toFormat('yyyy-MM-dd');

    const ttEffectiveTo = timetable.effectiveTo
      ? timetable.effectiveTo.toISOString().slice(0, 10)
      : null;

    const toDate =
      ttEffectiveTo && ttEffectiveTo < horizonDate ? ttEffectiveTo : horizonDate;

    if (fromDate > toDate) {
      return {
        createdCount: 0,
        updatedCount: 0,
        cancelledCount: 0,
        skippedOverrideCount: 0,
        skippedAttendanceCount: 0,
        skippedLectures: [],
      };
    }

    let startDt = DateTime.fromISO(fromDate, {
      zone: this.clockService.timezone,
    });
    const endDt = DateTime.fromISO(toDate, {
      zone: this.clockService.timezone,
    });

    let createdCount = 0;
    let updatedCount = 0;
    let cancelledCount = 0;
    let skippedOverrideCount = 0;
    let skippedAttendanceCount = 0;
    const skippedLectures: string[] = [];

    while (startDt <= endDt) {
      const weekday = startDt.weekday;
      if (
        weekday > 6 ||
        (weekday === 6 && !timetable.slots?.some((s: any) => s.dayOfWeek === 6))
      ) {
        startDt = startDt.plus({ days: 1 });
        continue;
      }

      const currentDateStr = startDt.toFormat('yyyy-MM-dd');
      const targetDate = new Date(`${currentDateStr}T00:00:00.000Z`);

      const desiredSlots = timetable.slots.filter(
        (s: any) => s.dayOfWeek === weekday,
      );
      const desiredPeriodKeys = new Set<string>();
      for (const ds of desiredSlots) {
        const dur = ds.durationPeriods || 1;
        for (let p = 0; p < dur; p++) {
          desiredPeriodKeys.add(`${ds.periodNumber + p}_${ds.subGroupKey}`);
        }
      }

      // Fetch all existing lectures on this date for this batch
      const existingLectures = await this.prisma.lecture.findMany({
        where: {
          batchId: timetable.batchId,
          lectureDate: targetDate,
        },
      });

      const existingMap = new Map<string, any>();
      for (const el of existingLectures) {
        existingMap.set(`${el.periodNumber}_${el.subGroupKey}`, el);
      }

      // 1. Process desired slots: update in place or create missing
      for (const slot of desiredSlots) {
        const duration = slot.durationPeriods || 1;
        const periods: number[] = [];
        for (let p = 0; p < duration; p++) {
          periods.push(slot.periodNumber + p);
        }

        const existingSlotLectures = periods
          .map((p) => existingMap.get(`${p}_${slot.subGroupKey}`))
          .filter(Boolean);

        if (existingSlotLectures.length === duration) {
          // Check if any is OVERRIDE or EXTRA
          const hasOverride = existingSlotLectures.some(
            (el) =>
              el.source === PrismaLectureSource.OVERRIDE ||
              el.source === PrismaLectureSource.EXTRA,
          );
          if (hasOverride) {
            skippedOverrideCount += duration;
            for (const el of existingSlotLectures) skippedLectures.push(el.id);
            continue;
          }

          // Check if any has attendance
          let hasAttendance = false;
          for (const el of existingSlotLectures) {
            if (await this.attendanceChecker.hasAttendanceSession(el.id)) {
              hasAttendance = true;
              break;
            }
          }
          if (hasAttendance) {
            skippedAttendanceCount += duration;
            for (const el of existingSlotLectures) skippedLectures.push(el.id);
            continue;
          }

          const blockId =
            existingSlotLectures[0].blockId || (duration > 1 ? randomUUID() : null);

          // Update each period in place
          for (let i = 0; i < duration; i++) {
            const periodNum = slot.periodNumber + i;
            const existing = existingMap.get(`${periodNum}_${slot.subGroupKey}`);
            const periodTimes = calculatePeriodTimes(
              periodNum,
              settings,
              lunchAfterPeriod,
            );
            const startsAt = this.clockService.istTimeToUtcInstant(
              currentDateStr,
              periodTimes.startTime,
            );
            const endsAt = this.clockService.istTimeToUtcInstant(
              currentDateStr,
              periodTimes.endTime,
            );

            await this.prisma.lecture.update({
              where: { id: existing.id },
              data: {
                subjectId: slot.subjectId,
                subjectCode: slot.subjectCode,
                subjectName: slot.subjectName,
                teacherId: slot.teacherId,
                teacherName: slot.teacherName,
                room: slot.roomLabel || slot.room || null,
                roomLabel: slot.roomLabel || slot.room || null,
                kind: slot.kind as PrismaSlotKind,
                durationPeriods: 1,
                blockId,
                blockIndex: duration > 1 ? i + 1 : null,
                blockSize: duration,
                startsAt,
                endsAt,
                status: PrismaLectureStatus.SCHEDULED,
                cancelReason: null,
                timetableId: timetable.id,
                slotId: slot.id,
                version: { increment: 1 },
              },
            });
            updatedCount++;
          }
        } else if (existingSlotLectures.length === 0) {
          // Create missing
          const blockId = duration > 1 ? randomUUID() : null;
          for (let i = 0; i < duration; i++) {
            const periodNum = slot.periodNumber + i;
            const periodTimes = calculatePeriodTimes(
              periodNum,
              settings,
              lunchAfterPeriod,
            );
            const startsAt = this.clockService.istTimeToUtcInstant(
              currentDateStr,
              periodTimes.startTime,
            );
            const endsAt = this.clockService.istTimeToUtcInstant(
              currentDateStr,
              periodTimes.endTime,
            );

            await this.prisma.lecture.create({
              data: {
                batchId: timetable.batchId,
                batchCode: timetable.batchCode,
                batchGroup: timetable.batchGroup,
                batchGroupId: timetable.batchGroupId || null,
                batchGroupName: timetable.batchGroupName || null,
                subGroupKey: slot.subGroupKey,
                subGroup: slot.subGroup ? (slot.subGroup as PrismaSubGroup) : null,
                sectionPartition: slot.sectionPartition || null,
                sectionCode: slot.sectionCode || null,
                lectureDate: targetDate,
                periodNumber: periodNum,
                durationPeriods: 1,
                blockId,
                blockIndex: duration > 1 ? i + 1 : null,
                blockSize: duration,
                startsAt,
                endsAt,
                subjectId: slot.subjectId,
                subjectCode: slot.subjectCode,
                subjectName: slot.subjectName,
                teacherId: slot.teacherId,
                teacherName: slot.teacherName,
                room: slot.roomLabel || slot.room || null,
                roomLabel: slot.roomLabel || slot.room || null,
                kind: slot.kind as PrismaSlotKind,
                status: PrismaLectureStatus.SCHEDULED,
                cancelReason: null,
                source: PrismaLectureSource.TEMPLATE,
                timetableId: timetable.id,
                slotId: slot.id,
              },
            });
            createdCount++;
          }
        }
      }

      // 2. Process existing lectures that are NO LONGER in desired slots
      for (const [key, existing] of existingMap.entries()) {
        if (!desiredPeriodKeys.has(key)) {
          // Do not touch OVERRIDE or EXTRA
          if (
            existing.source === PrismaLectureSource.OVERRIDE ||
            existing.source === PrismaLectureSource.EXTRA
          ) {
            skippedOverrideCount++;
            skippedLectures.push(existing.id);
            continue;
          }

          // Check if attendance exists
          const hasAttendance = await this.attendanceChecker.hasAttendanceSession(
            existing.id,
          );
          if (hasAttendance) {
            skippedAttendanceCount++;
            skippedLectures.push(existing.id);
            continue;
          }

          if (existing.status !== PrismaLectureStatus.CANCELLED) {
            await this.prisma.lecture.update({
              where: { id: existing.id },
              data: {
                status: PrismaLectureStatus.CANCELLED,
                cancelReason: PrismaCancelReason.PATTERN_CHANGE,
                version: { increment: 1 },
              },
            });
            cancelledCount++;
          }
        }
      }

      startDt = startDt.plus({ days: 1 });
    }

    await this.auditService.record({
      actor,
      action: 'TIMETABLE_PATTERN_APPLIED',
      entityType: 'TIMETABLE',
      entityId: timetable.id,
      summary: `Applied pattern changes from ${fromDate} for batch ${timetable.batchCode} (${createdCount} created, ${updatedCount} updated, ${cancelledCount} cancelled, ${skippedLectures.length} skipped)`,
      changes: [
        { field: 'timetableId', to: timetable.id },
        { field: 'fromDate', to: fromDate },
        { field: 'createdCount', to: createdCount },
        { field: 'updatedCount', to: updatedCount },
        { field: 'cancelledCount', to: cancelledCount },
        { field: 'skippedLecturesCount', to: skippedLectures.length },
      ],
    });

    return {
      createdCount,
      updatedCount,
      cancelledCount,
      skippedOverrideCount,
      skippedAttendanceCount,
      skippedLectures,
    };
  }
}
