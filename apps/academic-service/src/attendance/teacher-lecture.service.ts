import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { DateTime } from 'luxon';
import { firstValueFrom, timeout } from 'rxjs';
import {
  ActorContext,
  AttendanceRecordStatus,
  AttendanceState,
  CatalogRosterResponse,
  ErrorCode,
  LectureAttendanceSessionState,
  LectureAttendanceStatusesResponse,
  LectureRosterResponse,
  LectureRosterStudentItem,
  LectureStatus,
  SERVICES,
  StudentLectureAttendanceStatusResponse,
  TeacherLectureItem,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { ClockService } from '../clock/clock.service';
import { AttendancePolicyService } from './attendance-policy.service';
import { TeacherLecturesRangeDto } from './dto/teacher-lectures-range.dto';

@Injectable()
export class TeacherLectureService {
  private readonly logger = new Logger(TeacherLectureService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clockService: ClockService,
    private readonly policyService: AttendancePolicyService,
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
  ) {}

  /**
   * Retrieves today's (IST) lectures for the authenticated teacher in time order.
   */
  async getLecturesToday(actor: ActorContext): Promise<TeacherLectureItem[]> {
    const nowIST = this.clockService.nowIst();
    const todayStr = nowIST.toISODate()!;
    const todayDate = new Date(`${todayStr}T00:00:00.000Z`);

    const lectures = await this.prisma.lecture.findMany({
      where: {
        teacherId: actor.userId,
        lectureDate: todayDate,
        status: { not: LectureStatus.CANCELLED },
      },
      include: {
        attendanceSession: true,
      },
      orderBy: [{ periodNumber: 'asc' }],
    });

    return lectures.map((l) => this.mapToLectureItem(l, nowIST));
  }

  /**
   * Retrieves past scheduled lectures within the backdating window that have no attendance session, oldest first.
   */
  async getLecturesPending(actor: ActorContext): Promise<TeacherLectureItem[]> {
    const policy = await this.policyService.getPolicy();
    const nowIST = this.clockService.nowIst();
    const todayStr = nowIST.toISODate()!;
    const todayDate = new Date(`${todayStr}T00:00:00.000Z`);
    const earliestStr = nowIST
      .minus({ days: policy.maxBackdateDays })
      .toISODate()!;
    const earliestDate = new Date(`${earliestStr}T00:00:00.000Z`);

    const lectures = await this.prisma.lecture.findMany({
      where: {
        teacherId: actor.userId,
        status: LectureStatus.SCHEDULED,
        lectureDate: {
          gte: earliestDate,
          lt: todayDate,
        },
        attendanceSession: null,
      },
      include: {
        attendanceSession: true,
      },
      orderBy: [{ lectureDate: 'asc' }, { periodNumber: 'asc' }],
    });

    return lectures.map((l) => this.mapToLectureItem(l, nowIST));
  }

  /**
   * Retrieves teacher's lectures for a specified date range up to 31 days.
   */
  async getLecturesRange(
    actor: ActorContext,
    dto: TeacherLecturesRangeDto,
  ): Promise<TeacherLectureItem[]> {
    const fromDt = DateTime.fromISO(dto.fromDate, {
      zone: this.clockService.timezone,
    });
    const toDt = DateTime.fromISO(dto.toDate, {
      zone: this.clockService.timezone,
    });

    if (!fromDt.isValid || !toDt.isValid) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Invalid date format (must be YYYY-MM-DD)',
      });
    }

    if (fromDt > toDt) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'fromDate cannot be after toDate',
      });
    }

    const diffDays = Math.round(toDt.diff(fromDt, 'days').days);
    if (diffDays > 31) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Date range cannot exceed 31 days',
      });
    }

    const fromDate = new Date(`${dto.fromDate}T00:00:00.000Z`);
    const toDate = new Date(`${dto.toDate}T00:00:00.000Z`);
    const nowIST = this.clockService.nowIst();

    const lectures = await this.prisma.lecture.findMany({
      where: {
        teacherId: actor.userId,
        lectureDate: {
          gte: fromDate,
          lte: toDate,
        },
        status: { not: LectureStatus.CANCELLED },
      },
      include: {
        attendanceSession: true,
      },
      orderBy: [{ lectureDate: 'asc' }, { periodNumber: 'asc' }],
    });

    return lectures.map((l) => this.mapToLectureItem(l, nowIST));
  }

  /**
   * Validates teacher ownership, non-cancelled, and non-future lecture status,
   * then fetches and filters the student roster from User Service.
   */
  async getLectureRoster(
    actor: ActorContext,
    lectureId: string,
  ): Promise<LectureRosterResponse> {
    const lecture = await this.prisma.lecture.findUnique({
      where: { id: lectureId },
      include: {
        attendanceSession: {
          include: {
            records: true,
          },
        },
      },
    });

    if (!lecture) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Lecture not found',
      });
    }

    if (lecture.teacherId !== actor.userId) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Lecture not found',
      });
    }

    if (lecture.status === LectureStatus.CANCELLED) {
      throw new RpcException({
        code: ErrorCode.LECTURE_CANCELLED,
        message: 'Lecture is cancelled',
      });
    }

    const nowIST = this.clockService.nowIst();
    const lecDateStr = lecture.lectureDate.toISOString().slice(0, 10);
    const todayStr = nowIST.toISODate()!;

    if (lecDateStr > todayStr) {
      throw new RpcException({
        code: ErrorCode.FUTURE_DATE,
        message: 'Cannot access roster for future lecture',
      });
    }

    // Fetch batch roster from User Service
    const rosterResult = await firstValueFrom(
      this.userClient
        .send<CatalogRosterResponse>(USER_CATALOG_PATTERNS.ROSTER.GET, {
          actor,
          batchId: lecture.batchId,
        })
        .pipe(timeout(5000)),
    );

    const allBatchStudents = rosterResult.students || [];

    let rosterStudents: LectureRosterStudentItem[];
    let unassignedWarningCount = 0;

    if (lecture.subGroupKey === 'ALL') {
      rosterStudents = allBatchStudents.map((s) => ({
        id: s.studentId,
        name: s.name,
        admissionNumber: s.admissionNumber,
        subGroup: s.subGroup,
      }));
    } else if (lecture.sectionCode) {
      const targetCodes = new Set(
        lecture.sectionCode.split(',').map((c: string) => c.trim().toUpperCase()),
      );
      rosterStudents = allBatchStudents
        .filter((s: any) => {
          if (s.subGroup && targetCodes.has(s.subGroup)) return true;
          return s.sections?.some(
            (sec: any) =>
              (!lecture.sectionPartition ||
                sec.partition.toUpperCase() ===
                  lecture.sectionPartition.toUpperCase()) &&
              targetCodes.has(sec.code.toUpperCase()),
          );
        })
        .map((s) => ({
          id: s.studentId,
          name: s.name,
          admissionNumber: s.admissionNumber,
          subGroup: s.subGroup,
        }));
      unassignedWarningCount = allBatchStudents.filter(
        (s: any) =>
          !s.subGroup &&
          (!s.sections || s.sections.length === 0),
      ).length;
    } else if (lecture.subGroup) {
      rosterStudents = allBatchStudents
        .filter((s) => s.subGroup === lecture.subGroup)
        .map((s) => ({
          id: s.studentId,
          name: s.name,
          admissionNumber: s.admissionNumber,
          subGroup: s.subGroup,
        }));
      unassignedWarningCount = allBatchStudents.filter((s) => !s.subGroup).length;
    } else {
      rosterStudents = allBatchStudents.map((s) => ({
        id: s.studentId,
        name: s.name,
        admissionNumber: s.admissionNumber,
        subGroup: s.subGroup,
      }));
    }

    const session = lecture.attendanceSession;
    if (session) {
      const recordMap = new Map(session.records.map((r) => [r.studentId, r.status]));
      rosterStudents.forEach((student) => {
        student.status = recordMap.get(student.id) as AttendanceRecordStatus | undefined;
      });
    }

    const lectureItem = this.mapToLectureItem(lecture, nowIST);

    return {
      lecture: lectureItem,
      roster: rosterStudents,
      session: session
        ? {
            id: session.id,
            version: session.version,
            firstMarkedAt: session.firstMarkedAt.toISOString(),
            lastEditedAt: session.lastEditedAt.toISOString(),
            editableUntil: lectureItem.editableUntil || null,
          }
        : null,
      unassignedStudentsWarningCount: unassignedWarningCount,
    };
  }

  private computeAttendanceState(
    lecture: any,
    nowIST: DateTime,
  ): { state: AttendanceState; editableUntil: string | null } {
    if (lecture.status === LectureStatus.CANCELLED) {
      return { state: AttendanceState.LOCKED, editableUntil: null };
    }

    const session = lecture.attendanceSession;
    if (session) {
      const firstMarkedAtIST = DateTime.fromJSDate(session.firstMarkedAt, {
        zone: this.clockService.timezone,
      });
      const markedDayStr = firstMarkedAtIST.toISODate()!;
      const endOfMarkedDayIST = firstMarkedAtIST.endOf('day');

      if (nowIST.toISODate() === markedDayStr && nowIST <= endOfMarkedDayIST) {
        return {
          state: AttendanceState.MARKED_EDITABLE,
          editableUntil: endOfMarkedDayIST.toUTC().toISO(),
        };
      }

      return { state: AttendanceState.LOCKED, editableUntil: null };
    }

    // No session
    const lecDateStr = lecture.lectureDate.toISOString().slice(0, 10);
    const todayStr = nowIST.toISODate()!;

    if (lecDateStr > todayStr) {
      return { state: AttendanceState.LOCKED, editableUntil: null };
    }

    return { state: AttendanceState.UNMARKED, editableUntil: null };
  }

  private mapToLectureItem(lecture: any, nowIST: DateTime): TeacherLectureItem {
    const { state, editableUntil } = this.computeAttendanceState(lecture, nowIST);
    return {
      id: lecture.id,
      batchId: lecture.batchId,
      batchCode: lecture.batchCode,
      batchGroup: lecture.batchGroup,
      subGroupKey: lecture.subGroupKey,
      subGroup: lecture.subGroup,
      lectureDate: lecture.lectureDate.toISOString().slice(0, 10),
      periodNumber: lecture.periodNumber,
      durationPeriods: lecture.durationPeriods,
      startsAt: lecture.startsAt.toISOString(),
      endsAt: lecture.endsAt.toISOString(),
      subjectId: lecture.subjectId,
      subjectCode: lecture.subjectCode,
      subjectName: lecture.subjectName,
      teacherId: lecture.teacherId,
      teacherName: lecture.teacherName,
      room: lecture.room,
      roomLabel: lecture.roomLabel || lecture.room || null,
      sectionPartition: lecture.sectionPartition || null,
      sectionCode: lecture.sectionCode || null,
      blockId: lecture.blockId || null,
      blockIndex: lecture.blockIndex || null,
      blockSize: lecture.blockSize || null,
      kind: lecture.kind,
      status: lecture.status,
      cancelReason: lecture.cancelReason,
      attendanceState: state,
      editableUntil,
    };
  }

  async getStatusForStudent(
    lectureId: string,
    studentId: string,
  ): Promise<StudentLectureAttendanceStatusResponse> {
    const lecture = await this.prisma.lecture.findUnique({
      where: { id: lectureId },
      include: {
        attendanceSession: {
          include: {
            records: {
              where: { studentId },
            },
          },
        },
      },
    });

    if (!lecture) {
      throw new RpcException({
        code: ErrorCode.LECTURE_NOT_FOUND,
        message: `Lecture with ID '${lectureId}' not found`,
      });
    }

    let sessionState = LectureAttendanceSessionState.UNMARKED;
    let studentStatus: AttendanceRecordStatus | 'UNMARKED' = 'UNMARKED';

    if (lecture.attendanceSession) {
      const session = lecture.attendanceSession;
      const nowIST = this.clockService.nowIst();
      const firstMarkedAtIST = DateTime.fromJSDate(session.firstMarkedAt, {
        zone: this.clockService.timezone,
      });
      const markedDayStr = firstMarkedAtIST.toISODate()!;
      const endOfMarkedDayIST = firstMarkedAtIST.endOf('day');

      if (nowIST.toISODate() === markedDayStr && nowIST <= endOfMarkedDayIST) {
        sessionState = LectureAttendanceSessionState.MARKED;
      } else {
        sessionState = LectureAttendanceSessionState.FINAL;
      }

      if (session.records && session.records.length > 0) {
        studentStatus = session.records[0].status as AttendanceRecordStatus;
      }
    }

    return {
      lectureId,
      studentId,
      status: studentStatus,
      sessionState,
    };
  }

  async getStatusesForLecture(
    lectureId: string,
  ): Promise<LectureAttendanceStatusesResponse> {
    const lecture = await this.prisma.lecture.findUnique({
      where: { id: lectureId },
      include: {
        attendanceSession: {
          include: {
            records: true,
          },
        },
      },
    });

    if (!lecture) {
      throw new RpcException({
        code: ErrorCode.LECTURE_NOT_FOUND,
        message: `Lecture with ID '${lectureId}' not found`,
      });
    }

    let sessionState = LectureAttendanceSessionState.UNMARKED;
    const statuses: Record<string, AttendanceRecordStatus> = {};

    if (lecture.attendanceSession) {
      const session = lecture.attendanceSession;
      const nowIST = this.clockService.nowIst();
      const firstMarkedAtIST = DateTime.fromJSDate(session.firstMarkedAt, {
        zone: this.clockService.timezone,
      });
      const markedDayStr = firstMarkedAtIST.toISODate()!;
      const endOfMarkedDayIST = firstMarkedAtIST.endOf('day');

      if (nowIST.toISODate() === markedDayStr && nowIST <= endOfMarkedDayIST) {
        sessionState = LectureAttendanceSessionState.MARKED;
      } else {
        sessionState = LectureAttendanceSessionState.FINAL;
      }

      for (const rec of session.records) {
        statuses[rec.studentId] = rec.status as AttendanceRecordStatus;
      }
    }

    return {
      lectureId,
      sessionState,
      statuses,
    };
  }
}
