import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import {
  BatchGroup,
  CancelReason,
  ErrorCode,
  LectureResponse,
  LectureSource,
  LectureStatus,
  OverrideAddExtraLecturePayload,
  OverrideCancelLecturePayload,
  OverrideChangeSubjectPayload,
  OverrideChangeTeacherPayload,
  OverrideMoveLecturePayload,
  OverrideRevertDayPayload,
  OverrideRevertDayResponse,
  OverrideSwapLecturesPayload,
  Role,
  SERVICES,
  SlotKind,
  SubGroup,
  USER_CATALOG_PATTERNS,
  calculatePeriodTimes,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ClockService } from '../clock/clock.service';
import { DaySettingsService } from '../day-settings/day-settings.service';
import { LectureService } from '../lecture/lecture.service';
import { LectureGenerationService } from '../lecture/lecture-generation.service';
import {
  ATTENDANCE_SESSION_CHECKER,
  IAttendanceSessionChecker,
} from '../lecture/interfaces/attendance-session-checker.interface';
import {
  CancelReason as PrismaCancelReason,
  LectureSource as PrismaLectureSource,
  LectureStatus as PrismaLectureStatus,
  SlotKind as PrismaSlotKind,
  SubGroup as PrismaSubGroup,
  TimetableStatus as PrismaTimetableStatus,
} from '../generated/prisma/client';

@Injectable()
export class OverrideService {
  private readonly logger = new Logger(OverrideService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly clockService: ClockService,
    private readonly daySettingsService: DaySettingsService,
    private readonly lectureService: LectureService,
    @Inject(forwardRef(() => LectureGenerationService))
    private readonly lectureGenService: LectureGenerationService,
    @Inject(SERVICES.USER)
    private readonly userClient: ClientProxy,
    @Inject(ATTENDANCE_SESSION_CHECKER)
    private readonly attendanceSessionChecker: IAttendanceSessionChecker,
  ) {}

  private async fetchTeacherName(teacherId: string, actor: any): Promise<string> {
    try {
      const res = await firstValueFrom(
        this.userClient
          .send<{ teachers: { id: string; name: string }[] }>(
            USER_CATALOG_PATTERNS.TEACHERS.BY_IDS,
            {
              actor,
              teacherIds: [teacherId],
            },
          )
          .pipe(timeout(3000)),
      );

      const teacher = res?.teachers?.find((t) => t.id === teacherId);
      if (!teacher) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Teacher with id '${teacherId}' not found or inactive`,
        });
      }

      return teacher.name;
    } catch (err: any) {
      if (err instanceof RpcException) throw err;
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Teacher with id '${teacherId}' not found or user-service unavailable`,
      });
    }
  }

  private async fetchBatchInfo(
    batchId: string,
    actor: any,
  ): Promise<{ code: string; batchGroup: BatchGroup }> {
    try {
      const batch = await firstValueFrom(
        this.userClient
          .send<any>(USER_CATALOG_PATTERNS.BATCHES.GET, {
            actor,
            id: batchId,
          })
          .pipe(timeout(3000)),
      );

      if (!batch) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Batch with id '${batchId}' not found`,
        });
      }

      return {
        code: batch.code,
        batchGroup: batch.batchGroup as BatchGroup,
      };
    } catch (err: any) {
      if (err instanceof RpcException) throw err;
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with id '${batchId}' not found or user-service unavailable`,
      });
    }
  }

  async changeTeacher(
    payload: OverrideChangeTeacherPayload,
  ): Promise<LectureResponse> {
    const { actor, lectureId, teacherId, reason } = payload;

    const lecture = await this.prisma.lecture.findUnique({
      where: { id: lectureId },
    });

    if (!lecture) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Lecture with id '${lectureId}' not found`,
      });
    }

    if (lecture.status === PrismaLectureStatus.CANCELLED) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Cannot change teacher on a cancelled lecture',
      });
    }

    if (lecture.teacherId === teacherId) {
      return this.lectureService.mapLectureResponse(lecture);
    }

    const teacherName = await this.fetchTeacherName(teacherId, actor);

    // Conflict check: Does the new teacher have an overlapping SCHEDULED lecture on this date?
    const conflict = await this.prisma.lecture.findFirst({
      where: {
        id: { not: lecture.id },
        teacherId,
        status: PrismaLectureStatus.SCHEDULED,
        lectureDate: lecture.lectureDate,
        startsAt: { lt: lecture.endsAt },
        endsAt: { gt: lecture.startsAt },
      },
    });

    if (conflict) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: `Teacher '${teacherName}' has a conflicting lecture on this date from ${conflict.startsAt.toISOString()} to ${conflict.endsAt.toISOString()}`,
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.lecture.update({
        where: { id: lecture.id },
        data: {
          teacherId,
          teacherName,
          source:
            lecture.source === PrismaLectureSource.EXTRA
              ? PrismaLectureSource.EXTRA
              : PrismaLectureSource.OVERRIDE,
          version: lecture.version + 1,
        },
      });

      await this.auditService.record({
        actor,
        action: 'LECTURE_TEACHER_CHANGED',
        entityType: 'LECTURE',
        entityId: lecture.id,
        summary: `Changed teacher of lecture ${lecture.id} from ${lecture.teacherName} to ${teacherName}`,
        changes: [
          { field: 'teacherId', from: lecture.teacherId, to: teacherId },
          { field: 'teacherName', from: lecture.teacherName, to: teacherName },
          { field: 'reason', to: reason || null },
        ],
      });

      return res;
    });

    return this.lectureService.mapLectureResponse(updated);
  }

  async changeSubject(
    payload: OverrideChangeSubjectPayload,
  ): Promise<LectureResponse> {
    const { actor, lectureId, subjectId, reason } = payload;

    const lecture = await this.prisma.lecture.findUnique({
      where: { id: lectureId },
    });

    if (!lecture) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Lecture with id '${lectureId}' not found`,
      });
    }

    if (lecture.status === PrismaLectureStatus.CANCELLED) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Cannot change subject on a cancelled lecture',
      });
    }

    const subject = await this.prisma.subject.findUnique({
      where: { id: subjectId },
    });

    if (!subject) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Subject with id '${subjectId}' not found`,
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.lecture.update({
        where: { id: lecture.id },
        data: {
          subjectId,
          subjectCode: subject.code,
          subjectName: subject.name,
          source:
            lecture.source === PrismaLectureSource.EXTRA
              ? PrismaLectureSource.EXTRA
              : PrismaLectureSource.OVERRIDE,
          version: lecture.version + 1,
        },
      });

      await this.auditService.record({
        actor,
        action: 'LECTURE_SUBJECT_CHANGED',
        entityType: 'LECTURE',
        entityId: lecture.id,
        summary: `Changed subject of lecture ${lecture.id} from ${lecture.subjectCode} to ${subject.code}`,
        changes: [
          { field: 'subjectId', from: lecture.subjectId, to: subjectId },
          { field: 'subjectCode', from: lecture.subjectCode, to: subject.code },
          { field: 'reason', to: reason || null },
        ],
      });

      return res;
    });

    return this.lectureService.mapLectureResponse(updated);
  }

  async swapLectures(payload: OverrideSwapLecturesPayload): Promise<{
    lecture1: LectureResponse;
    lecture2: LectureResponse;
  }> {
    const { actor, lecture1Id, lecture2Id, reason } = payload;

    if (lecture1Id === lecture2Id) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Cannot swap a lecture with itself',
      });
    }

    const [lec1, lec2] = await Promise.all([
      this.prisma.lecture.findUnique({ where: { id: lecture1Id } }),
      this.prisma.lecture.findUnique({ where: { id: lecture2Id } }),
    ]);

    if (!lec1) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Lecture with id '${lecture1Id}' not found`,
      });
    }
    if (!lec2) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Lecture with id '${lecture2Id}' not found`,
      });
    }

    if (lec1.batchId !== lec2.batchId) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Can only swap lectures within the same batch',
      });
    }

    const d1Str = lec1.lectureDate.toISOString().slice(0, 10);
    const d2Str = lec2.lectureDate.toISOString().slice(0, 10);
    if (d1Str !== d2Str) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Can only swap lectures occurring on the exact same date',
      });
    }

    if (
      lec1.status === PrismaLectureStatus.CANCELLED ||
      lec2.status === PrismaLectureStatus.CANCELLED
    ) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Cannot swap cancelled lectures',
      });
    }

    // Attendance check
    const sessions = await this.attendanceSessionChecker.hasAnyAttendanceSession([
      lec1.id,
      lec2.id,
    ]);
    if (sessions.size > 0) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Cannot swap lectures that already have attendance sessions',
      });
    }

    if (lec1.durationPeriods !== lec2.durationPeriods) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Swapping lectures with different duration periods is not supported',
      });
    }

    if (lec1.subGroupKey !== lec2.subGroupKey) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Can only swap lectures with matching sub-group keys',
      });
    }

    // Teacher conflicts:
    // lec1 moves to lec2 time; check if lec1.teacherId is busy at lec2 time
    const conflict1 = await this.prisma.lecture.findFirst({
      where: {
        id: { notIn: [lec1.id, lec2.id] },
        teacherId: lec1.teacherId,
        status: PrismaLectureStatus.SCHEDULED,
        lectureDate: lec1.lectureDate,
        startsAt: { lt: lec2.endsAt },
        endsAt: { gt: lec2.startsAt },
      },
    });

    if (conflict1) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: `Teacher '${lec1.teacherName}' has a conflicting lecture at period ${lec2.periodNumber}`,
      });
    }

    // lec2 moves to lec1 time; check if lec2.teacherId is busy at lec1 time
    const conflict2 = await this.prisma.lecture.findFirst({
      where: {
        id: { notIn: [lec1.id, lec2.id] },
        teacherId: lec2.teacherId,
        status: PrismaLectureStatus.SCHEDULED,
        lectureDate: lec2.lectureDate,
        startsAt: { lt: lec1.endsAt },
        endsAt: { gt: lec1.startsAt },
      },
    });

    if (conflict2) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: `Teacher '${lec2.teacherName}' has a conflicting lecture at period ${lec1.periodNumber}`,
      });
    }

    const { updated1, updated2 } = await this.prisma.$transaction(async (tx) => {
      // Due to unique constraint on [batchId, lectureDate, periodNumber, subGroupKey],
      // and exclusion constraint on [teacherId, startsAt, endsAt] WHERE status = 'SCHEDULED',
      // we temporarily move lec1 to period -1 and status CANCELLED
      await tx.lecture.update({
        where: { id: lec1.id },
        data: {
          periodNumber: -1,
          status: PrismaLectureStatus.CANCELLED,
        },
      });

      const res2 = await tx.lecture.update({
        where: { id: lec2.id },
        data: {
          periodNumber: lec1.periodNumber,
          startsAt: lec1.startsAt,
          endsAt: lec1.endsAt,
          source:
            lec2.source === PrismaLectureSource.EXTRA
              ? PrismaLectureSource.EXTRA
              : PrismaLectureSource.OVERRIDE,
          version: lec2.version + 1,
        },
      });

      const res1 = await tx.lecture.update({
        where: { id: lec1.id },
        data: {
          periodNumber: lec2.periodNumber,
          startsAt: lec2.startsAt,
          endsAt: lec2.endsAt,
          status: PrismaLectureStatus.SCHEDULED,
          source:
            lec1.source === PrismaLectureSource.EXTRA
              ? PrismaLectureSource.EXTRA
              : PrismaLectureSource.OVERRIDE,
          version: lec1.version + 1,
        },
      });

      await this.auditService.record({
        actor,
        action: 'LECTURES_SWAPPED',
        entityType: 'LECTURE',
        entityId: lec1.id,
        summary: `Swapped lecture ${lec1.id} (P${lec1.periodNumber}) with lecture ${lec2.id} (P${lec2.periodNumber}) on ${d1Str}`,
        changes: [
          { field: 'lecture1Id', to: lec1.id },
          { field: 'lecture2Id', to: lec2.id },
          { field: 'date', to: d1Str },
          { field: 'reason', to: reason || null },
        ],
      });

      return { updated1: res1, updated2: res2 };
    });

    return {
      lecture1: this.lectureService.mapLectureResponse(updated1),
      lecture2: this.lectureService.mapLectureResponse(updated2),
    };
  }

  async moveLecture(payload: OverrideMoveLecturePayload): Promise<LectureResponse> {
    const { actor, lectureId, targetPeriodNumber, reason } = payload;

    const lecture = await this.prisma.lecture.findUnique({
      where: { id: lectureId },
    });

    if (!lecture) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Lecture with id '${lectureId}' not found`,
      });
    }

    if (lecture.status === PrismaLectureStatus.CANCELLED) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Cannot move a cancelled lecture',
      });
    }

    if (lecture.periodNumber === targetPeriodNumber) {
      return this.lectureService.mapLectureResponse(lecture);
    }

    // Attendance check
    const hasAtt = await this.attendanceSessionChecker.hasAttendanceSession(lecture.id);
    if (hasAtt) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Cannot move lecture that already has an attendance session',
      });
    }

    const duration = lecture.durationPeriods;
    const settings = await this.daySettingsService.getSettingsConfig();
    if (targetPeriodNumber < 1 || targetPeriodNumber + duration - 1 > settings.lecturesPerDay) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Slot exceeds max periods (target P${targetPeriodNumber} + duration ${duration} > ${settings.lecturesPerDay})`,
      });
    }

    const activeTt = await this.prisma.timetable.findFirst({
      where: {
        batchId: lecture.batchId,
        status: PrismaTimetableStatus.ACTIVE,
      },
      select: { lunchAfterPeriod: true },
    });
    const lunchAfterPeriod = activeTt?.lunchAfterPeriod || 4;

    // Check lunch boundary
    if (duration > 1) {
      for (let p = targetPeriodNumber; p < targetPeriodNumber + duration - 1; p++) {
        if (p === lunchAfterPeriod) {
          throw new RpcException({
            code: ErrorCode.VALIDATION_FAILED,
            message: `Slot cannot span across lunch break (lunch is after period ${p})`,
          });
        }
      }
    }

    const dateStr = lecture.lectureDate.toISOString().slice(0, 10);
    const startTimes = calculatePeriodTimes(targetPeriodNumber, settings, lunchAfterPeriod);
    const endTimes =
      duration > 1
        ? calculatePeriodTimes(targetPeriodNumber + duration - 1, settings, lunchAfterPeriod)
        : startTimes;
    const newStartsAt = this.clockService.istTimeToUtcInstant(dateStr, startTimes.startTime);
    const newEndsAt = this.clockService.istTimeToUtcInstant(dateStr, endTimes.endTime);

    // Intra-batch collision check at target period(s)
    const targetPeriods: number[] = [];
    for (let p = targetPeriodNumber; p < targetPeriodNumber + duration; p++) {
      targetPeriods.push(p);
    }

    const existingAtTarget = await this.prisma.lecture.findMany({
      where: {
        id: { not: lecture.id },
        batchId: lecture.batchId,
        lectureDate: lecture.lectureDate,
        status: PrismaLectureStatus.SCHEDULED,
        periodNumber: { in: targetPeriods },
      },
    });

    for (const ex of existingAtTarget) {
      const collides =
        lecture.subGroupKey === 'ALL' ||
        ex.subGroupKey === 'ALL' ||
        lecture.subGroupKey === ex.subGroupKey;

      if (collides) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Target period P${ex.periodNumber} is already occupied by ${ex.subjectCode} (${ex.subGroupKey})`,
        });
      }
    }

    // Teacher collision check
    const teacherConflict = await this.prisma.lecture.findFirst({
      where: {
        id: { not: lecture.id },
        teacherId: lecture.teacherId,
        status: PrismaLectureStatus.SCHEDULED,
        lectureDate: lecture.lectureDate,
        startsAt: { lt: newEndsAt },
        endsAt: { gt: newStartsAt },
      },
    });

    if (teacherConflict) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: `Teacher '${lecture.teacherName}' has a conflicting lecture from ${teacherConflict.startsAt.toISOString()} to ${teacherConflict.endsAt.toISOString()}`,
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.lecture.update({
        where: { id: lecture.id },
        data: {
          periodNumber: targetPeriodNumber,
          startsAt: newStartsAt,
          endsAt: newEndsAt,
          source:
            lecture.source === PrismaLectureSource.EXTRA
              ? PrismaLectureSource.EXTRA
              : PrismaLectureSource.OVERRIDE,
          version: lecture.version + 1,
        },
      });

      await this.auditService.record({
        actor,
        action: 'LECTURE_MOVED',
        entityType: 'LECTURE',
        entityId: lecture.id,
        summary: `Moved lecture ${lecture.id} from P${lecture.periodNumber} to P${targetPeriodNumber} on ${dateStr}`,
        changes: [
          { field: 'periodNumber', from: lecture.periodNumber, to: targetPeriodNumber },
          { field: 'startsAt', from: lecture.startsAt.toISOString(), to: newStartsAt.toISOString() },
          { field: 'endsAt', from: lecture.endsAt.toISOString(), to: newEndsAt.toISOString() },
          { field: 'reason', to: reason || null },
        ],
      });

      return res;
    });

    return this.lectureService.mapLectureResponse(updated);
  }

  async cancelLecture(payload: OverrideCancelLecturePayload): Promise<LectureResponse> {
    const { actor, lectureId, reason } = payload;

    const lecture = await this.prisma.lecture.findUnique({
      where: { id: lectureId },
    });

    if (!lecture) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Lecture with id '${lectureId}' not found`,
      });
    }

    if (lecture.status === PrismaLectureStatus.CANCELLED) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Lecture is already cancelled',
      });
    }

    // Attendance check
    const hasAtt = await this.attendanceSessionChecker.hasAttendanceSession(lecture.id);
    if (hasAtt) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Cannot cancel lecture that already has an attendance session',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.lecture.update({
        where: { id: lecture.id },
        data: {
          status: PrismaLectureStatus.CANCELLED,
          cancelReason: PrismaCancelReason.ADMIN,
          source:
            lecture.source === PrismaLectureSource.EXTRA
              ? PrismaLectureSource.EXTRA
              : PrismaLectureSource.OVERRIDE,
          version: lecture.version + 1,
        },
      });

      await this.auditService.record({
        actor,
        action: 'LECTURE_CANCELLED',
        entityType: 'LECTURE',
        entityId: lecture.id,
        summary: `Cancelled lecture ${lecture.id} (P${lecture.periodNumber}, ${lecture.subjectCode})`,
        changes: [
          { field: 'status', from: lecture.status, to: PrismaLectureStatus.CANCELLED },
          { field: 'cancelReason', to: PrismaCancelReason.ADMIN },
          { field: 'reason', to: reason || null },
        ],
      });

      return res;
    });

    return this.lectureService.mapLectureResponse(updated);
  }

  async addExtraLecture(
    payload: OverrideAddExtraLecturePayload,
  ): Promise<LectureResponse> {
    const {
      actor,
      batchId,
      lectureDate,
      periodNumber,
      durationPeriods,
      subjectId,
      teacherId,
      kind,
      subGroup,
      room,
      reason,
    } = payload;

    if (kind === SlotKind.LECTURE && subGroup) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Lecture slots cannot have a sub-group',
      });
    }

    const duration = durationPeriods || (kind === SlotKind.LAB ? 2 : 1);
    if (periodNumber + duration - 1 > 8) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Extra lecture exceeds 8 periods (P${periodNumber} + ${duration} > 8)`,
      });
    }

    const batch = await this.fetchBatchInfo(batchId, actor);
    const teacherName = await this.fetchTeacherName(teacherId, actor);

    const subject = await this.prisma.subject.findUnique({
      where: { id: subjectId },
    });
    if (!subject) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Subject with id '${subjectId}' not found`,
      });
    }

    const settings = await this.daySettingsService.getSettingsConfig();
    if (periodNumber < 1 || periodNumber + duration - 1 > settings.lecturesPerDay) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Invalid periods for day settings (P${periodNumber} to P${periodNumber + duration - 1} exceeds ${settings.lecturesPerDay})`,
      });
    }

    const activeTt = await this.prisma.timetable.findFirst({
      where: {
        batchId,
        status: PrismaTimetableStatus.ACTIVE,
      },
      select: { lunchAfterPeriod: true },
    });
    const lunchAfterPeriod = activeTt?.lunchAfterPeriod || 4;

    if (duration > 1) {
      for (let p = periodNumber; p < periodNumber + duration - 1; p++) {
        if (p === lunchAfterPeriod) {
          throw new RpcException({
            code: ErrorCode.VALIDATION_FAILED,
            message: `Slot cannot span across lunch break (lunch is after period ${p})`,
          });
        }
      }
    }

    const startTimes = calculatePeriodTimes(periodNumber, settings, lunchAfterPeriod);
    const endTimes =
      duration > 1
        ? calculatePeriodTimes(periodNumber + duration - 1, settings, lunchAfterPeriod)
        : startTimes;
    const startsAt = this.clockService.istTimeToUtcInstant(lectureDate, startTimes.startTime);
    const endsAt = this.clockService.istTimeToUtcInstant(lectureDate, endTimes.endTime);

    const subGroupKey = subGroup ? subGroup.toString() : 'ALL';

    // Check intra-batch collision
    const targetPeriods: number[] = [];
    for (let p = periodNumber; p < periodNumber + duration; p++) {
      targetPeriods.push(p);
    }

    const existingLectures = await this.prisma.lecture.findMany({
      where: {
        batchId,
        lectureDate: new Date(`${lectureDate}T00:00:00.000Z`),
        status: PrismaLectureStatus.SCHEDULED,
        periodNumber: { in: targetPeriods },
      },
    });

    for (const ex of existingLectures) {
      const collides =
        subGroupKey === 'ALL' || ex.subGroupKey === 'ALL' || subGroupKey === ex.subGroupKey;

      if (collides) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Intra-batch collision: Period P${ex.periodNumber} is already occupied by ${ex.subjectCode} (${ex.subGroupKey})`,
        });
      }
    }

    // Teacher collision check
    const teacherConflict = await this.prisma.lecture.findFirst({
      where: {
        teacherId,
        status: PrismaLectureStatus.SCHEDULED,
        lectureDate: new Date(`${lectureDate}T00:00:00.000Z`),
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
      },
    });

    if (teacherConflict) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: `Teacher '${teacherName}' has a conflicting lecture from ${teacherConflict.startsAt.toISOString()} to ${teacherConflict.endsAt.toISOString()}`,
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const res = await tx.lecture.create({
        data: {
          batchId,
          batchCode: batch.code,
          batchGroup: batch.batchGroup,
          subGroupKey,
          subGroup: subGroup ? (subGroup as PrismaSubGroup) : null,
          lectureDate: new Date(`${lectureDate}T00:00:00.000Z`),
          periodNumber,
          durationPeriods: duration,
          startsAt,
          endsAt,
          subjectId,
          subjectCode: subject.code,
          subjectName: subject.name,
          teacherId,
          teacherName,
          room: room || null,
          kind: kind as PrismaSlotKind,
          status: PrismaLectureStatus.SCHEDULED,
          source: PrismaLectureSource.EXTRA,
        },
      });

      await this.auditService.record({
        actor,
        action: 'EXTRA_LECTURE_ADDED',
        entityType: 'LECTURE',
        entityId: res.id,
        summary: `Added extra ${kind} lecture for batch ${batch.code} at P${periodNumber} on ${lectureDate}`,
        changes: [
          { field: 'batchCode', to: batch.code },
          { field: 'subjectCode', to: subject.code },
          { field: 'periodNumber', to: periodNumber },
          { field: 'reason', to: reason || null },
        ],
      });

      return res;
    });

    return this.lectureService.mapLectureResponse(created);
  }

  async revertDay(payload: OverrideRevertDayPayload): Promise<OverrideRevertDayResponse> {
    const { actor, batchId, lectureDate, reason } = payload;

    const dateObj = new Date(`${lectureDate}T00:00:00.000Z`);

    // Fetch existing lectures for batch on this date
    const existing = await this.prisma.lecture.findMany({
      where: {
        batchId,
        lectureDate: dateObj,
      },
    });

    if (existing.length > 0) {
      const lectureIds = existing.map((l) => l.id);
      const withAtt = await this.attendanceSessionChecker.hasAnyAttendanceSession(lectureIds);
      if (withAtt.size > 0) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Cannot revert day ${lectureDate} for batch '${batchId}': ${withAtt.size} lecture(s) already have marked attendance sessions`,
        });
      }
    }

    const extras = existing.filter((l) => l.source === PrismaLectureSource.EXTRA);

    // Delete existing lectures on that date for this batch
    await this.prisma.lecture.deleteMany({
      where: {
        batchId,
        lectureDate: dateObj,
      },
    });

    // Find active timetable for this batch on lectureDate
    const activeTt = await this.prisma.timetable.findFirst({
      where: {
        batchId,
        status: PrismaTimetableStatus.ACTIVE,
        effectiveFrom: { lte: dateObj },
        OR: [
          { effectiveTo: null },
          { effectiveTo: { gte: dateObj } },
        ],
      },
      include: { slots: true },
      orderBy: { effectiveFrom: 'desc' },
    });

    let restoredCount = 0;
    if (activeTt) {
      const genRes = await this.lectureGenService.generateForTimetable(
        activeTt,
        lectureDate,
        lectureDate,
      );
      restoredCount = genRes.createdCount;
    }

    await this.auditService.record({
      actor,
      action: 'DAY_REVERTED',
      entityType: 'TIMETABLE',
      entityId: activeTt?.id || null,
      summary: `Reverted batch ${batchId} on ${lectureDate} to weekly pattern (removed ${extras.length} extra(s), regenerated ${restoredCount} template lecture(s))`,
      changes: [
        { field: 'batchId', to: batchId },
        { field: 'lectureDate', to: lectureDate },
        { field: 'removedExtrasCount', to: extras.length },
        { field: 'restoredLecturesCount', to: restoredCount },
        { field: 'reason', to: reason || null },
      ],
    });

    return {
      batchId,
      lectureDate,
      restoredLecturesCount: restoredCount,
      removedExtrasCount: extras.length,
      message: `Reverted ${lectureDate} to weekly pattern: removed ${extras.length} extra(s), regenerated ${restoredCount} lecture(s)`,
    };
  }
}
