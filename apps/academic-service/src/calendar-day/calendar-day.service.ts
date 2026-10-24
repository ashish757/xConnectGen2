import { Inject, Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  BatchGroup,
  CalendarDayResponse,
  CalendarDayScopeKind,
  CalendarDayType,
  CancelReason,
  CreateCalendarDayPayload,
  ErrorCode,
  GetCalendarDayPayload,
  LectureStatus,
  ListCalendarDaysPayload,
  ListCalendarDaysResponse,
  RemoveCalendarDayPayload,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  ATTENDANCE_SESSION_CHECKER,
  IAttendanceSessionChecker,
} from '../lecture/interfaces/attendance-session-checker.interface';
import {
  CalendarDayInfo,
  ICalendarDayChecker,
} from '../lecture/interfaces/calendar-day-checker.interface';
import {
  CalendarDayScopeKind as PrismaCalendarDayScopeKind,
  CalendarDayType as PrismaCalendarDayType,
  CancelReason as PrismaCancelReason,
  LectureSource as PrismaLectureSource,
  LectureStatus as PrismaLectureStatus,
} from '../generated/prisma/client';

@Injectable()
export class CalendarDayService implements ICalendarDayChecker {
  private readonly logger = new Logger(CalendarDayService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Inject(ATTENDANCE_SESSION_CHECKER)
    private readonly attendanceSessionChecker: IAttendanceSessionChecker,
  ) {}

  mapCalendarDayResponse(day: any): CalendarDayResponse {
    return {
      id: day.id,
      date: day.date.toISOString().slice(0, 10),
      type: day.type as CalendarDayType,
      scopeKind: day.scopeKind as CalendarDayScopeKind,
      batchGroup: (day.batchGroup as BatchGroup) || null,
      batchIds: day.batchIds || [],
      shortenedAfterPeriod: day.shortenedAfterPeriod ?? null,
      reason: day.reason || null,
      createdBy: day.createdBy,
      createdAt: day.createdAt.toISOString(),
      updatedAt: day.updatedAt.toISOString(),
    };
  }

  private buildLectureScopeWhere(
    dateStr: string,
    scopeKind: CalendarDayScopeKind,
    batchGroup?: BatchGroup,
    batchIds?: string[],
  ): any {
    const where: any = {
      lectureDate: new Date(`${dateStr}T00:00:00.000Z`),
    };

    if (scopeKind === CalendarDayScopeKind.BATCH_GROUP && batchGroup) {
      where.batchGroup = batchGroup;
    } else if (scopeKind === CalendarDayScopeKind.BATCHES && batchIds && batchIds.length > 0) {
      where.batchId = { in: batchIds };
    }

    return where;
  }

  async create(payload: CreateCalendarDayPayload): Promise<CalendarDayResponse> {
    const {
      actor,
      date,
      type,
      scopeKind,
      batchGroup,
      batchIds,
      shortenedAfterPeriod,
      reason,
    } = payload;

    // Validate type requirements
    if (type === CalendarDayType.SHORTENED) {
      if (
        shortenedAfterPeriod === undefined ||
        shortenedAfterPeriod === null ||
        shortenedAfterPeriod < 1 ||
        shortenedAfterPeriod > 8
      ) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'shortenedAfterPeriod must be an integer between 1 and 8 for SHORTENED days',
        });
      }
    }

    // Validate scope requirements
    if (scopeKind === CalendarDayScopeKind.BATCH_GROUP) {
      if (!batchGroup) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'batchGroup is required when scopeKind is BATCH_GROUP',
        });
      }
    } else if (scopeKind === CalendarDayScopeKind.BATCHES) {
      if (!batchIds || !Array.isArray(batchIds) || batchIds.length === 0) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'batchIds array is required and must not be empty when scopeKind is BATCHES',
        });
      }
    }

    const dateObj = new Date(`${date}T00:00:00.000Z`);

    // Check duplicate calendar day
    const existingDays = await this.prisma.calendarDay.findMany({
      where: { date: dateObj },
    });

    for (const ex of existingDays) {
      if (ex.scopeKind === scopeKind) {
        if (scopeKind === CalendarDayScopeKind.ALL) {
          throw new RpcException({
            code: ErrorCode.CONFLICT,
            message: `A calendar day with scope ALL already exists for date '${date}'`,
          });
        }
        if (
          scopeKind === CalendarDayScopeKind.BATCH_GROUP &&
          ex.batchGroup === (batchGroup as any)
        ) {
          throw new RpcException({
            code: ErrorCode.CONFLICT,
            message: `A calendar day for batch group '${batchGroup}' already exists for date '${date}'`,
          });
        }
        if (scopeKind === CalendarDayScopeKind.BATCHES && batchIds) {
          const overlap = ex.batchIds.filter((b) => batchIds.includes(b));
          if (overlap.length > 0) {
            throw new RpcException({
              code: ErrorCode.CONFLICT,
              message: `A calendar day already exists for overlapping batch(es) on date '${date}'`,
            });
          }
        }
      }
    }

    // Find all scheduled lectures on that date within scope to check attendance sessions
    const lectureWhere = this.buildLectureScopeWhere(date, scopeKind, batchGroup, batchIds);
    lectureWhere.status = PrismaLectureStatus.SCHEDULED;
    if (type === CalendarDayType.SHORTENED && shortenedAfterPeriod) {
      lectureWhere.periodNumber = { gt: shortenedAfterPeriod };
    }

    let matchingLectures = await this.prisma.lecture.findMany({
      where: lectureWhere,
      select: { id: true, blockId: true },
    });

    // If any lecture belongs to a block, expand to include the entire block
    const matchingBlockIds = matchingLectures
      .map((l) => l.blockId)
      .filter(Boolean) as string[];

    if (matchingBlockIds.length > 0) {
      matchingLectures = await this.prisma.lecture.findMany({
        where: {
          OR: [
            { id: { in: matchingLectures.map((l) => l.id) } },
            { blockId: { in: matchingBlockIds } },
          ],
          status: PrismaLectureStatus.SCHEDULED,
        },
        select: { id: true, blockId: true },
      });
    }

    if (matchingLectures.length > 0) {
      const lectureIds = matchingLectures.map((l) => l.id);
      const withAttendance = await this.attendanceSessionChecker.hasAnyAttendanceSession(lectureIds);
      if (withAttendance.size > 0) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Cannot declare ${type} on ${date}: ${withAttendance.size} lecture(s) already have marked attendance sessions`,
        });
      }
    }

    // Cancellation reason
    const cancelReason =
      type === CalendarDayType.SHORTENED
        ? PrismaCancelReason.SHORTENED_DAY
        : PrismaCancelReason.HOLIDAY;

    const calendarDay = await this.prisma.$transaction(async (tx) => {
      const created = await tx.calendarDay.create({
        data: {
          date: dateObj,
          type: type as PrismaCalendarDayType,
          scopeKind: scopeKind as PrismaCalendarDayScopeKind,
          batchGroup: batchGroup ? (batchGroup as any) : null,
          batchIds: batchIds || [],
          shortenedAfterPeriod: type === CalendarDayType.SHORTENED ? shortenedAfterPeriod : null,
          reason: reason || null,
          createdBy: actor.userId,
        },
      });

      // Cancel matching lectures
      if (matchingLectures.length > 0) {
        await tx.lecture.updateMany({
          where: {
            id: { in: matchingLectures.map((l) => l.id) },
          },
          data: {
            status: PrismaLectureStatus.CANCELLED,
            cancelReason,
          },
        });
      }

      await this.auditService.record({
        actor,
        action: 'CALENDAR_DAY_CREATED',
        entityType: 'CALENDAR_DAY',
        entityId: created.id,
        summary: `Declared ${type} on ${date} (scope: ${scopeKind}, cancelled ${matchingLectures.length} lecture(s))`,
        changes: [
          { field: 'date', to: date },
          { field: 'type', to: type },
          { field: 'scopeKind', to: scopeKind },
          { field: 'cancelledLecturesCount', to: matchingLectures.length },
          { field: 'reason', to: reason || null },
        ],
      });

      return created;
    });

    return this.mapCalendarDayResponse(calendarDay);
  }

  async remove(payload: RemoveCalendarDayPayload): Promise<{
    id: string;
    restoredLecturesCount: number;
    message: string;
  }> {
    const { actor, id } = payload;

    const day = await this.prisma.calendarDay.findUnique({
      where: { id },
    });

    if (!day) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Calendar day with id '${id}' not found`,
      });
    }

    const dateStr = day.date.toISOString().slice(0, 10);

    // Find cancelled template lectures in scope that were cancelled by this day
    const lectureWhere = this.buildLectureScopeWhere(
      dateStr,
      day.scopeKind as CalendarDayScopeKind,
      day.batchGroup as BatchGroup,
      day.batchIds,
    );
    lectureWhere.status = PrismaLectureStatus.CANCELLED;
    lectureWhere.source = PrismaLectureSource.TEMPLATE;
    lectureWhere.cancelReason = {
      in: [PrismaCancelReason.HOLIDAY, PrismaCancelReason.SHORTENED_DAY],
    };

    if (day.type === PrismaCalendarDayType.SHORTENED && day.shortenedAfterPeriod) {
      lectureWhere.periodNumber = { gt: day.shortenedAfterPeriod };
    }

    let lecturesToRestore = await this.prisma.lecture.findMany({
      where: lectureWhere,
      select: { id: true, blockId: true },
    });

    // If any lecture belongs to a block, expand to include the entire block
    const restoreBlockIds = lecturesToRestore
      .map((l) => l.blockId)
      .filter(Boolean) as string[];

    if (restoreBlockIds.length > 0) {
      lecturesToRestore = await this.prisma.lecture.findMany({
        where: {
          OR: [
            { id: { in: lecturesToRestore.map((l) => l.id) } },
            { blockId: { in: restoreBlockIds } },
          ],
          status: PrismaLectureStatus.CANCELLED,
          source: PrismaLectureSource.TEMPLATE,
        },
        select: { id: true, blockId: true },
      });
    }

    await this.prisma.$transaction(async (tx) => {
      if (lecturesToRestore.length > 0) {
        await tx.lecture.updateMany({
          where: {
            id: { in: lecturesToRestore.map((l) => l.id) },
          },
          data: {
            status: PrismaLectureStatus.SCHEDULED,
            cancelReason: null,
          },
        });
      }

      await tx.calendarDay.delete({
        where: { id },
      });

      await this.auditService.record({
        actor,
        action: 'CALENDAR_DAY_REMOVED',
        entityType: 'CALENDAR_DAY',
        entityId: id,
        summary: `Removed ${day.type} on ${dateStr}; restored ${lecturesToRestore.length} template lecture(s)`,
        changes: [
          { field: 'date', from: dateStr },
          { field: 'type', from: day.type },
          { field: 'restoredLecturesCount', to: lecturesToRestore.length },
        ],
      });
    });

    return {
      id,
      restoredLecturesCount: lecturesToRestore.length,
      message: `Removed calendar day for ${dateStr} and restored ${lecturesToRestore.length} lecture(s)`,
    };
  }

  async list(payload: ListCalendarDaysPayload): Promise<ListCalendarDaysResponse> {
    const page = payload.page || 1;
    const pageSize = payload.pageSize || 50;
    const skip = (page - 1) * pageSize;

    const where: any = {};
    if (payload.scopeKind) {
      where.scopeKind = payload.scopeKind as PrismaCalendarDayScopeKind;
    }
    if (payload.fromDate || payload.toDate) {
      where.date = {};
      if (payload.fromDate) {
        where.date.gte = new Date(`${payload.fromDate}T00:00:00.000Z`);
      }
      if (payload.toDate) {
        where.date.lte = new Date(`${payload.toDate}T00:00:00.000Z`);
      }
    }

    const [days, total] = await Promise.all([
      this.prisma.calendarDay.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { date: 'asc' },
      }),
      this.prisma.calendarDay.count({ where }),
    ]);

    return {
      items: days.map((d) => this.mapCalendarDayResponse(d)),
      total,
      page,
      pageSize,
    };
  }

  async get(payload: GetCalendarDayPayload): Promise<CalendarDayResponse> {
    const day = await this.prisma.calendarDay.findUnique({
      where: { id: payload.id },
    });

    if (!day) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Calendar day with id '${payload.id}' not found`,
      });
    }

    return this.mapCalendarDayResponse(day);
  }

  async listCatalog(fromDate: string, toDate: string): Promise<CalendarDayResponse[]> {
    const days = await this.prisma.calendarDay.findMany({
      where: {
        date: {
          gte: new Date(`${fromDate}T00:00:00.000Z`),
          lte: new Date(`${toDate}T00:00:00.000Z`),
        },
      },
      orderBy: { date: 'asc' },
    });

    return days.map((d) => this.mapCalendarDayResponse(d));
  }

  /**
   * Implements ICalendarDayChecker for LectureGenerationService
   */
  async getCalendarDayInfo(
    dateStr: string,
    batchId: string,
    batchGroup: BatchGroup,
  ): Promise<CalendarDayInfo | null> {
    const dateObj = new Date(`${dateStr}T00:00:00.000Z`);

    const days = await this.prisma.calendarDay.findMany({
      where: { date: dateObj },
    });

    if (days.length === 0) {
      return null;
    }

    // Filter applicable calendar days for this batch and batchGroup
    const applicable = days.filter((d) => {
      if (d.scopeKind === PrismaCalendarDayScopeKind.ALL) return true;
      if (
        d.scopeKind === PrismaCalendarDayScopeKind.BATCH_GROUP &&
        d.batchGroup === (batchGroup as any)
      ) {
        return true;
      }
      if (
        d.scopeKind === PrismaCalendarDayScopeKind.BATCHES &&
        d.batchIds.includes(batchId)
      ) {
        return true;
      }
      return false;
    });

    if (applicable.length === 0) {
      return null;
    }

    // Holidays and NO_CLASSES take precedence over shortened day
    const holidayDay = applicable.find(
      (d) =>
        d.type === PrismaCalendarDayType.HOLIDAY ||
        d.type === PrismaCalendarDayType.NO_CLASSES,
    );

    if (holidayDay) {
      return {
        isHoliday: true,
        isShortened: false,
        cancelReason: CancelReason.HOLIDAY,
      };
    }

    // Shortened day
    const shortenedDays = applicable.filter(
      (d) => d.type === PrismaCalendarDayType.SHORTENED && d.shortenedAfterPeriod !== null,
    );

    if (shortenedDays.length > 0) {
      // Pick the earliest cutoff
      const minCutoff = Math.min(...shortenedDays.map((d) => d.shortenedAfterPeriod!));
      return {
        isHoliday: false,
        isShortened: true,
        shortenedAfterPeriod: minCutoff,
        cancelReason: CancelReason.SHORTENED_DAY,
      };
    }

    return null;
  }
}
