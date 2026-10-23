import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  calculatePeriodTimes,
  DaySettingsConfig,
  DaySettingsResponse,
  DEFAULT_DAY_SETTINGS,
  doIntervalsOverlap,
  ErrorCode,
  parseHHmmToMinutes,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { ClockService } from '../clock/clock.service';
import { AuditService } from '../audit/audit.service';
import { UpdateDaySettingsDto } from './dto/day-settings.dto';

@Injectable()
export class DaySettingsService {
  private readonly logger = new Logger(DaySettingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clockService: ClockService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Retrieves current day settings, creating default record if missing.
   */
  async getSettings(): Promise<DaySettingsResponse> {
    let settings = await this.prisma.daySettings.findUnique({
      where: { id: 'default' },
    });

    if (!settings) {
      settings = await this.prisma.daySettings.create({
        data: {
          id: 'default',
          firstLectureStart: DEFAULT_DAY_SETTINGS.firstLectureStart,
          lectureMinutes: DEFAULT_DAY_SETTINGS.lectureMinutes,
          breakAfterPeriod: DEFAULT_DAY_SETTINGS.breakAfterPeriod ?? 2,
          breakMinutes: DEFAULT_DAY_SETTINGS.breakMinutes ?? 10,
          lunchMinutes: DEFAULT_DAY_SETTINGS.lunchMinutes,
          lecturesPerDay: DEFAULT_DAY_SETTINGS.lecturesPerDay,
        },
      });
    }

    return {
      id: settings.id,
      firstLectureStart: settings.firstLectureStart,
      lectureMinutes: settings.lectureMinutes,
      breakAfterPeriod: settings.breakAfterPeriod,
      breakMinutes: settings.breakMinutes,
      lunchMinutes: settings.lunchMinutes,
      lecturesPerDay: settings.lecturesPerDay,
      createdAt: settings.createdAt.toISOString(),
      updatedAt: settings.updatedAt.toISOString(),
    };
  }

  /**
   * Returns settings as pure DaySettingsConfig for timing calculations.
   */
  async getSettingsConfig(): Promise<DaySettingsConfig> {
    const s = await this.getSettings();
    return {
      firstLectureStart: s.firstLectureStart,
      lectureMinutes: s.lectureMinutes,
      breakAfterPeriod: s.breakAfterPeriod,
      breakMinutes: s.breakMinutes,
      lunchMinutes: s.lunchMinutes,
      lecturesPerDay: s.lecturesPerDay,
    };
  }

  /**
   * Updates college-wide day timings with applyFrom date and teacher conflict validation.
   */
  async updateSettings(dto: UpdateDaySettingsDto): Promise<DaySettingsResponse> {
    const current = await this.getSettings();

    const mergedConfig: DaySettingsConfig = {
      firstLectureStart: dto.firstLectureStart ?? current.firstLectureStart,
      lectureMinutes: dto.lectureMinutes ?? current.lectureMinutes,
      breakAfterPeriod: dto.breakAfterPeriod ?? current.breakAfterPeriod,
      breakMinutes: dto.breakMinutes ?? current.breakMinutes,
      lunchMinutes: dto.lunchMinutes ?? current.lunchMinutes,
      lecturesPerDay: dto.lecturesPerDay ?? current.lecturesPerDay,
    };

    // Validate that day does not end after midnight
    try {
      calculatePeriodTimes(
        mergedConfig.lecturesPerDay,
        mergedConfig,
        Math.min(4, mergedConfig.lecturesPerDay - 1),
      );
    } catch (err: any) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: err.message || 'Calculated day timings are invalid',
      });
    }

    // Determine applyFrom date (default tomorrow, never earlier than today)
    const todayStr = this.clockService.todayIst();
    const tomorrowStr = this.clockService
      .nowIst()
      .plus({ days: 1 })
      .toFormat('yyyy-MM-dd');
    const applyFromStr = dto.applyFrom || tomorrowStr;

    if (applyFromStr < todayStr) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `applyFrom date '${applyFromStr}' cannot be earlier than today (${todayStr})`,
      });
    }

    const applyFromDate = new Date(applyFromStr);

    // Fetch scheduled future lectures to recompute and validate conflicts
    const futureLectures = await this.prisma.lecture.findMany({
      where: {
        lectureDate: { gte: applyFromDate },
        status: 'SCHEDULED',
      },
    });

    const timetableIds = Array.from(
      new Set(
        futureLectures
          .map((l) => l.timetableId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const timetables =
      timetableIds.length > 0
        ? await this.prisma.timetable.findMany({
            where: { id: { in: timetableIds } },
            select: { id: true, lunchAfterPeriod: true },
          })
        : [];
    const timetableLunchMap = new Map<string, number>(
      timetables.map((t) => [t.id, t.lunchAfterPeriod]),
    );

    // Recompute proposed times and detect clashes
    interface ProposedLectureTiming {
      id: string;
      lectureDate: string;
      teacherId: string;
      teacherName: string;
      batchId: string;
      periodNumber: number;
      startTime: string;
      endTime: string;
      startMin: number;
      endMin: number;
    }

    const proposed: ProposedLectureTiming[] = [];

    for (const lec of futureLectures) {
      const lunchAfter = (lec.timetableId ? timetableLunchMap.get(lec.timetableId) : undefined) || 4;
      if (lec.periodNumber > mergedConfig.lecturesPerDay) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Existing lecture ${lec.id} is at period ${lec.periodNumber}, which exceeds new lecturesPerDay (${mergedConfig.lecturesPerDay})`,
        });
      }

      const pTimes = calculatePeriodTimes(
        lec.periodNumber,
        mergedConfig,
        lunchAfter,
      );

      proposed.push({
        id: lec.id,
        lectureDate: lec.lectureDate.toISOString().slice(0, 10),
        teacherId: lec.teacherId,
        teacherName: lec.teacherName,
        batchId: lec.batchId,
        periodNumber: lec.periodNumber,
        startTime: pTimes.startTime,
        endTime: pTimes.endTime,
        startMin: pTimes.startMinutes,
        endMin: pTimes.endMinutes,
      });
    }

    // Check for collisions per teacher per day
    const conflicts: any[] = [];
    for (let i = 0; i < proposed.length; i++) {
      for (let j = i + 1; j < proposed.length; j++) {
        const l1 = proposed[i];
        const l2 = proposed[j];
        if (
          l1.teacherId === l2.teacherId &&
          l1.lectureDate === l2.lectureDate &&
          doIntervalsOverlap(l1.startMin, l1.endMin, l2.startMin, l2.endMin)
        ) {
          conflicts.push({
            teacherId: l1.teacherId,
            teacherName: l1.teacherName,
            lectureDate: l1.lectureDate,
            lecture1: {
              id: l1.id,
              batchId: l1.batchId,
              periodNumber: l1.periodNumber,
              times: `${l1.startTime}-${l1.endTime}`,
            },
            lecture2: {
              id: l2.id,
              batchId: l2.batchId,
              periodNumber: l2.periodNumber,
              times: `${l2.startTime}-${l2.endTime}`,
            },
          });
        }
      }
    }

    if (conflicts.length > 0) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: `Day timings update would cause ${conflicts.length} teacher schedule clash(es)`,
        details: conflicts,
      });
    }

    // Apply updates in a transaction
    const updated = await this.prisma.$transaction(async (tx) => {
      // Update each lecture
      for (const p of proposed) {
        await tx.lecture.update({
          where: { id: p.id },
          data: {
            startsAt: this.clockService.istTimeToUtcInstant(p.lectureDate, p.startTime),
            endsAt: this.clockService.istTimeToUtcInstant(p.lectureDate, p.endTime),
          },
        });
      }

      // Update DaySettings
      return tx.daySettings.update({
        where: { id: 'default' },
        data: {
          firstLectureStart: mergedConfig.firstLectureStart,
          lectureMinutes: mergedConfig.lectureMinutes,
          breakAfterPeriod: mergedConfig.breakAfterPeriod,
          breakMinutes: mergedConfig.breakMinutes,
          lunchMinutes: mergedConfig.lunchMinutes,
          lecturesPerDay: mergedConfig.lecturesPerDay,
        },
      });
    });

    // Record audit entry
    await this.auditService.record({
      actor: dto.actor,
      action: 'UPDATE_DAY_SETTINGS',
      entityType: 'DaySettings',
      entityId: 'default',
      summary: `Updated college day timings effective from ${applyFromStr}`,
      changes: [
        {
          field: 'timings',
          from: current,
          to: mergedConfig,
        },
      ],
    });

    this.logger.log(
      `DaySettings updated. Recomputed ${proposed.length} lecture(s) from ${applyFromStr}`,
    );

    return {
      id: updated.id,
      firstLectureStart: updated.firstLectureStart,
      lectureMinutes: updated.lectureMinutes,
      breakAfterPeriod: updated.breakAfterPeriod,
      breakMinutes: updated.breakMinutes,
      lunchMinutes: updated.lunchMinutes,
      lecturesPerDay: updated.lecturesPerDay,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }
}
