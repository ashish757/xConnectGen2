import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { DateTime } from 'luxon';
import { firstValueFrom, timeout } from 'rxjs';
import {
  ActorContext,
  AttendanceRecordStatus,
  CatalogTeachersByIdsResponse,
  ErrorCode,
  LectureStatus,
  Role,
  SERVICES,
  SlotKind,
  StudentAttendanceCalendarDayItem,
  StudentAttendanceCalendarPayload,
  StudentAttendanceCalendarResponse,
  StudentAttendanceListItem,
  StudentAttendanceListPayload,
  StudentAttendanceListResponse,
  StudentAttendanceSummaryPayload,
  StudentAttendanceSummaryResponse,
  StudentAttendanceSummarySubjectItem,
  StudentMeResponse,
  StudentTimetableWeekLectureItem,
  StudentTimetableWeekPayload,
  StudentTimetableWeekResponse,
  SubGroup,
  TimetableStatus,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { ClockService } from '../clock/clock.service';
import { AttendancePolicyService } from './attendance-policy.service';
import {
  calculateAttendancePercentage,
  AttendanceCounts,
} from './attendance-calculation';

@Injectable()
export class StudentAttendanceService {
  private readonly logger = new Logger(StudentAttendanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clockService: ClockService,
    private readonly policyService: AttendancePolicyService,
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
  ) {}

  /**
   * Resolves the student's batch and subGroup profile from user-service.
   */
  async resolveStudent(actor: ActorContext): Promise<StudentMeResponse> {
    if (actor.role !== Role.STUDENT) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'Only students can access student attendance endpoints',
      });
    }

    try {
      const studentInfo = await firstValueFrom(
        this.userClient
          .send<StudentMeResponse>(USER_CATALOG_PATTERNS.STUDENT.ME, { actor })
          .pipe(timeout(3000)),
      );

      if (!studentInfo || !studentInfo.batchId) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: 'Student is not assigned to a batch',
        });
      }

      return studentInfo;
    } catch (err: any) {
      if (err instanceof RpcException) throw err;
      this.logger.error(`Failed to resolve student profile: ${err.message}`);
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Unable to resolve student batch information',
      });
    }
  }

  /**
   * Calculates attendance summary for the authenticated student.
   * Driven by AttendancePolicy and supports date range / active semester resolution.
   */
  async getSummary(
    actor: ActorContext,
    payload: Omit<StudentAttendanceSummaryPayload, 'actor'>,
  ): Promise<StudentAttendanceSummaryResponse> {
    const student = await this.resolveStudent(actor);
    const policy = await this.policyService.getPolicy();

    let startDate = payload.startDate;
    let endDate = payload.endDate;

    if (startDate && endDate) {
      this.validateDateRange(startDate, endDate);
    } else {
      // Semester resolution: look up batch's active timetable effective range
      const activeTimetable = await this.prisma.timetable.findFirst({
        where: {
          batchId: student.batchId,
          status: TimetableStatus.ACTIVE,
        },
        orderBy: { effectiveFrom: 'desc' },
      });

      if (activeTimetable) {
        startDate =
          startDate ||
          DateTime.fromJSDate(activeTimetable.effectiveFrom, { zone: 'utc' }).toISODate()!;
        endDate =
          endDate ||
          (activeTimetable.effectiveTo
            ? DateTime.fromJSDate(activeTimetable.effectiveTo, { zone: 'utc' }).toISODate()!
            : this.clockService.nowIst().toISODate()!);
      } else {
        // Fallback default: past 180 days up to today
        const todayIst = this.clockService.nowIst();
        endDate = endDate || todayIst.toISODate()!;
        startDate = startDate || todayIst.minus({ days: 180 }).toISODate()!;
      }
    }

    const records = await this.prisma.attendanceRecord.findMany({
      where: {
        studentId: actor.userId,
        session: {
          lectureDate: {
            gte: new Date(`${startDate}T00:00:00.000Z`),
            lte: new Date(`${endDate}T00:00:00.000Z`),
          },
          lecture: {
            status: LectureStatus.SCHEDULED,
          },
        },
      },
      include: {
        session: true,
      },
    });

    const subjectMap = new Map<
      string,
      {
        subjectCode: string;
        subjectName: string;
        counts: AttendanceCounts;
      }
    >();

    for (const r of records) {
      let entry = subjectMap.get(r.session.subjectCode);
      if (!entry) {
        entry = {
          subjectCode: r.session.subjectCode,
          subjectName: r.session.subjectName,
          counts: { present: 0, absent: 0, exempt: 0, leave: 0 },
        };
        subjectMap.set(r.session.subjectCode, entry);
      }

      if (r.status === AttendanceRecordStatus.PRESENT) entry.counts.present++;
      else if (r.status === AttendanceRecordStatus.ABSENT) entry.counts.absent++;
      else if (r.status === AttendanceRecordStatus.EXEMPT) entry.counts.exempt++;
      else if (r.status === AttendanceRecordStatus.LEAVE) entry.counts.leave++;
    }

    const overallCounts: AttendanceCounts = {
      present: 0,
      absent: 0,
      exempt: 0,
      leave: 0,
    };
    const subjects: StudentAttendanceSummarySubjectItem[] = [];

    const sortedEntries = Array.from(subjectMap.values()).sort((a, b) =>
      a.subjectCode.localeCompare(b.subjectCode),
    );

    for (const entry of sortedEntries) {
      overallCounts.present += entry.counts.present;
      overallCounts.absent += entry.counts.absent;
      overallCounts.exempt += entry.counts.exempt;
      overallCounts.leave += entry.counts.leave;

      const calc = calculateAttendancePercentage(entry.counts, policy);
      subjects.push({
        subjectCode: entry.subjectCode,
        subjectName: entry.subjectName,
        present: entry.counts.present,
        absent: entry.counts.absent,
        exempt: entry.counts.exempt,
        leave: entry.counts.leave,
        totalCounted: calc.totalCounted,
        percentage: calc.percentage,
        belowMinimum: calc.belowMinimum,
      });
    }

    const overallCalc = calculateAttendancePercentage(overallCounts, policy);

    return {
      studentId: actor.userId,
      overallPercentage: overallCalc.percentage,
      belowMinimum: overallCalc.belowMinimum,
      minimumRequired: policy.minimumPercentage,
      subjects,
    };
  }

  /**
   * Per-day calendar of marked attendance for the specified month (YYYY-MM).
   */
  async getCalendar(
    actor: ActorContext,
    payload: Omit<StudentAttendanceCalendarPayload, 'actor'>,
  ): Promise<StudentAttendanceCalendarResponse> {
    if (actor.role !== Role.STUDENT) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'Only students can access attendance calendar',
      });
    }

    if (!payload.month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(payload.month)) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'month must be in YYYY-MM format',
      });
    }

    const monthStart = `${payload.month}-01`;
    const dt = DateTime.fromFormat(payload.month, 'yyyy-MM', { zone: 'utc' });
    const monthEnd = dt.endOf('month').toISODate()!;

    const records = await this.prisma.attendanceRecord.findMany({
      where: {
        studentId: actor.userId,
        session: {
          lectureDate: {
            gte: new Date(`${monthStart}T00:00:00.000Z`),
            lte: new Date(`${monthEnd}T00:00:00.000Z`),
          },
          lecture: {
            status: LectureStatus.SCHEDULED,
          },
        },
      },
      include: {
        session: true,
      },
      orderBy: [
        { session: { lectureDate: 'asc' } },
        { session: { periodNumber: 'asc' } },
      ],
    });

    const daysMap = new Map<
      string,
      Array<{
        lectureId: string;
        periodNumber: number;
        subjectCode: string;
        subjectName: string;
        status: AttendanceRecordStatus;
      }>
    >();

    for (const r of records) {
      const dateStr = DateTime.fromJSDate(r.session.lectureDate, {
        zone: 'utc',
      }).toISODate()!;
      let dayLectures = daysMap.get(dateStr);
      if (!dayLectures) {
        dayLectures = [];
        daysMap.set(dateStr, dayLectures);
      }
      dayLectures.push({
        lectureId: r.session.lectureId,
        periodNumber: r.session.periodNumber,
        subjectCode: r.session.subjectCode,
        subjectName: r.session.subjectName,
        status: r.status as AttendanceRecordStatus,
      });
    }

    const days: StudentAttendanceCalendarDayItem[] = Array.from(daysMap.entries())
      .sort(([d1], [d2]) => d1.localeCompare(d2))
      .map(([date, lectures]) => ({
        date,
        lectures,
      }));

    return {
      month: payload.month,
      days,
    };
  }

  /**
   * Paginated list of student's marked attendance records.
   */
  async getList(
    actor: ActorContext,
    payload: Omit<StudentAttendanceListPayload, 'actor'>,
  ): Promise<StudentAttendanceListResponse> {
    if (actor.role !== Role.STUDENT) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'Only students can access attendance records',
      });
    }

    const page = Math.max(1, payload.page || 1);
    const pageSize = Math.min(100, Math.max(1, payload.pageSize || 20));

    if (payload.startDate && payload.endDate) {
      this.validateDateRange(payload.startDate, payload.endDate);
    }

    const where: any = {
      studentId: actor.userId,
      session: {
        lecture: {
          status: LectureStatus.SCHEDULED,
        },
      },
    };

    if (payload.startDate || payload.endDate) {
      where.session.lectureDate = {};
      if (payload.startDate) {
        where.session.lectureDate.gte = new Date(
          `${payload.startDate}T00:00:00.000Z`,
        );
      }
      if (payload.endDate) {
        where.session.lectureDate.lte = new Date(
          `${payload.endDate}T00:00:00.000Z`,
        );
      }
    }

    if (payload.subjectCode) {
      where.session.subjectCode = payload.subjectCode;
    }

    const total = await this.prisma.attendanceRecord.count({ where });

    const records = await this.prisma.attendanceRecord.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        session: {
          include: {
            lecture: true,
          },
        },
      },
      orderBy: [
        { session: { lectureDate: 'desc' } },
        { session: { periodNumber: 'asc' } },
      ],
    });

    const items: StudentAttendanceListItem[] = records.map((r) => ({
      lectureId: r.session.lectureId,
      date: DateTime.fromJSDate(r.session.lectureDate, { zone: 'utc' }).toISODate()!,
      periodNumber: r.session.periodNumber,
      subjectCode: r.session.subjectCode,
      subjectName: r.session.subjectName,
      teacherName: r.session.lecture?.teacherName || 'Unknown Teacher',
      status: r.status as AttendanceRecordStatus,
    }));

    return {
      total,
      page,
      pageSize,
      items,
    };
  }

  /**
   * Student's timetable view for a week, resolving batch & subgroup from user-service
   * and teacher names from user.catalog.teachers.by-ids.
   */
  async getTimetableWeek(
    actor: ActorContext,
    payload: Omit<StudentTimetableWeekPayload, 'actor'>,
  ): Promise<StudentTimetableWeekResponse> {
    const student = await this.resolveStudent(actor);

    let monday: DateTime;
    if (payload.weekStart) {
      const parsed = DateTime.fromISO(payload.weekStart, { zone: 'Asia/Kolkata' });
      if (!parsed.isValid) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'weekStart must be a valid date in YYYY-MM-DD format',
        });
      }
      monday = parsed.startOf('week');
    } else {
      monday = this.clockService.nowIst().startOf('week');
    }

    const mondayStr = monday.toISODate()!;
    const sundayStr = monday.plus({ days: 6 }).toISODate()!;

    const sectionOrFilters: any[] = [
      { subGroupKey: 'ALL' },
      { sectionPartition: null, sectionCode: null },
    ];
    if (student.sections && student.sections.length > 0) {
      for (const sec of student.sections) {
        sectionOrFilters.push({
          sectionPartition: sec.partition,
          sectionCode: sec.code,
        });
        sectionOrFilters.push({
          subGroupKey: `${sec.partition}:${sec.code}`,
        });
        if (sec.partition === 'LAB') {
          sectionOrFilters.push({ subGroupKey: sec.code });
        }
      }
    } else if (student.subGroup) {
      sectionOrFilters.push({ subGroupKey: student.subGroup });
      sectionOrFilters.push({ subGroupKey: `LAB:${student.subGroup}` });
      sectionOrFilters.push({ sectionPartition: 'LAB', sectionCode: student.subGroup });
    }

    const lectures = await this.prisma.lecture.findMany({
      where: {
        batchId: student.batchId,
        lectureDate: {
          gte: new Date(`${mondayStr}T00:00:00.000Z`),
          lte: new Date(`${sundayStr}T00:00:00.000Z`),
        },
        OR: sectionOrFilters,
      },
      include: {
        attendanceSession: {
          include: {
            records: {
              where: {
                studentId: actor.userId,
              },
            },
          },
        },
      },
      orderBy: [{ lectureDate: 'asc' }, { periodNumber: 'asc' }],
    });

    const teacherIds = Array.from(
      new Set(lectures.map((l) => l.teacherId).filter(Boolean)),
    );
    const teacherMap = new Map<string, string>();

    if (teacherIds.length > 0) {
      try {
        const resp = await firstValueFrom(
          this.userClient
            .send<CatalogTeachersByIdsResponse>(
              USER_CATALOG_PATTERNS.TEACHERS.BY_IDS,
              { actor, teacherIds },
            )
            .pipe(timeout(3000)),
        );
        if (resp?.teachers) {
          for (const t of resp.teachers) {
            teacherMap.set(t.id, t.name);
          }
        }
      } catch (err: any) {
        this.logger.warn(
          `Failed to fetch teacher names from user-service: ${err.message}`,
        );
      }
    }

    const mappedLectures: StudentTimetableWeekLectureItem[] = lectures.map(
      (l) => {
        const studentRecord = l.attendanceSession?.records?.[0];
        const attendanceStatus = studentRecord
          ? (studentRecord.status as AttendanceRecordStatus)
          : null;

        return {
          lectureId: l.id,
          date: DateTime.fromJSDate(l.lectureDate, { zone: 'utc' }).toISODate()!,
          periodNumber: l.periodNumber,
          durationPeriods: l.durationPeriods || 1,
          blockId: l.blockId || null,
          blockIndex: l.blockIndex || null,
          blockSize: l.blockSize || null,
          startsAt: l.startsAt.toISOString(),
          endsAt: l.endsAt.toISOString(),
          subjectCode: l.subjectCode,
          subjectName: l.subjectName,
          teacherName: teacherMap.get(l.teacherId) || l.teacherName,
          room: l.room || null,
          roomLabel: l.roomLabel || l.room || null,
          kind: l.kind as SlotKind,
          subGroup: (l.subGroup as SubGroup) || null,
          sectionPartition: l.sectionPartition || null,
          sectionCode: l.sectionCode || null,
          status: l.status as LectureStatus,
          cancelReason: l.cancelReason ? String(l.cancelReason) : null,
          attendanceStatus,
        };
      },
    );

    return {
      weekStart: mondayStr,
      lectures: mappedLectures,
    };
  }

  private validateDateRange(startDate: string, endDate: string): void {
    if (startDate > endDate) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'startDate must be before or equal to endDate',
      });
    }

    const startDt = DateTime.fromISO(startDate, { zone: 'utc' });
    const endDt = DateTime.fromISO(endDate, { zone: 'utc' });
    const diffDays = endDt.diff(startDt, 'days').days;

    if (diffDays > 366) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Date range cannot exceed 366 days',
      });
    }
  }
}
