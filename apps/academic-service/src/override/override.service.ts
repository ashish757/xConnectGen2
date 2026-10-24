import { randomUUID } from 'crypto';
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
  OverrideChangeRoomPayload,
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
  ): Promise<{ code: string; batchGroup: BatchGroup | null }> {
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

      const batchGroupEnum =
        typeof batch.batchGroup === 'string'
          ? (batch.batchGroup as BatchGroup)
          : null;
      return {
        code: batch.code,
        batchGroup: batchGroupEnum,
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

    const blockLectures = lecture.blockId
      ? await this.prisma.lecture.findMany({
          where: { blockId: lecture.blockId },
          orderBy: { periodNumber: 'asc' },
        })
      : [lecture];

    // Conflict check: Does the new teacher have an overlapping SCHEDULED lecture on this date?
    for (const sibling of blockLectures) {
      const conflict = await this.prisma.lecture.findFirst({
        where: {
          id: { notIn: blockLectures.map((l) => l.id) },
          teacherId,
          status: PrismaLectureStatus.SCHEDULED,
          lectureDate: sibling.lectureDate,
          startsAt: { lt: sibling.endsAt },
          endsAt: { gt: sibling.startsAt },
        },
      });

      if (conflict) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Teacher '${teacherName}' has a conflicting lecture on this date from ${conflict.startsAt.toISOString()} to ${conflict.endsAt.toISOString()}`,
        });
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      let res: any;
      if (blockLectures.length > 1) {
        await tx.lecture.updateMany({
          where: { id: { in: blockLectures.map((l) => l.id) } },
          data: {
            teacherId,
            teacherName,
            source:
              lecture.source === PrismaLectureSource.EXTRA
                ? PrismaLectureSource.EXTRA
                : PrismaLectureSource.OVERRIDE,
            version: { increment: 1 },
          },
        });
        res = await tx.lecture.findUnique({ where: { id: lecture.id } });
      } else {
        res = await tx.lecture.update({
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
      }

      await this.auditService.record({
        actor,
        action: 'LECTURE_TEACHER_CHANGED',
        entityType: 'LECTURE',
        entityId: lecture.id,
        summary: `Changed teacher of lecture ${lecture.id} (and ${blockLectures.length - 1} block sibling(s)) from ${lecture.teacherName} to ${teacherName}`,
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

    const blockLectures = lecture.blockId
      ? await this.prisma.lecture.findMany({
          where: { blockId: lecture.blockId },
          orderBy: { periodNumber: 'asc' },
        })
      : [lecture];

    const updated = await this.prisma.$transaction(async (tx) => {
      let res: any;
      if (blockLectures.length > 1) {
        await tx.lecture.updateMany({
          where: { id: { in: blockLectures.map((l) => l.id) } },
          data: {
            subjectId,
            subjectCode: subject.code,
            subjectName: subject.name,
            source:
              lecture.source === PrismaLectureSource.EXTRA
                ? PrismaLectureSource.EXTRA
                : PrismaLectureSource.OVERRIDE,
            version: { increment: 1 },
          },
        });
        res = await tx.lecture.findUnique({ where: { id: lecture.id } });
      } else {
        res = await tx.lecture.update({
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
      }

      await this.auditService.record({
        actor,
        action: 'LECTURE_SUBJECT_CHANGED',
        entityType: 'LECTURE',
        entityId: lecture.id,
        summary: `Changed subject of lecture ${lecture.id} (and ${blockLectures.length - 1} block sibling(s)) from ${lecture.subjectCode} to ${subject.code}`,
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

  async changeRoom(
    payload: OverrideChangeRoomPayload,
  ): Promise<LectureResponse> {
    const { actor, lectureId, reason } = payload;
    const rawRoom = (payload.roomLabel ?? payload.room ?? '').trim();
    if (rawRoom && rawRoom.length > 20) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Room label must not exceed 20 characters',
      });
    }
    const newRoom = rawRoom || null;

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
        message: 'Cannot change room on a cancelled lecture',
      });
    }

    if ((lecture.roomLabel || lecture.room || null) === newRoom) {
      return this.lectureService.mapLectureResponse(lecture);
    }

    const blockLectures = lecture.blockId
      ? await this.prisma.lecture.findMany({
          where: { blockId: lecture.blockId },
          orderBy: { periodNumber: 'asc' },
        })
      : [lecture];

    const updated = await this.prisma.$transaction(async (tx) => {
      let res: any;
      if (blockLectures.length > 1) {
        await tx.lecture.updateMany({
          where: { id: { in: blockLectures.map((l) => l.id) } },
          data: {
            room: newRoom,
            roomLabel: newRoom,
            source:
              lecture.source === PrismaLectureSource.EXTRA
                ? PrismaLectureSource.EXTRA
                : PrismaLectureSource.OVERRIDE,
            version: { increment: 1 },
          },
        });
        res = await tx.lecture.findUnique({ where: { id: lecture.id } });
      } else {
        res = await tx.lecture.update({
          where: { id: lecture.id },
          data: {
            room: newRoom,
            roomLabel: newRoom,
            source:
              lecture.source === PrismaLectureSource.EXTRA
                ? PrismaLectureSource.EXTRA
                : PrismaLectureSource.OVERRIDE,
            version: lecture.version + 1,
          },
        });
      }

      await this.auditService.record({
        actor,
        action: 'LECTURE_ROOM_CHANGED',
        entityType: 'LECTURE',
        entityId: lecture.id,
        summary: `Changed room of lecture ${lecture.id} (and ${blockLectures.length - 1} block sibling(s)) from ${lecture.roomLabel || lecture.room || 'none'} to ${newRoom || 'none'}`,
        changes: [
          { field: 'room', from: lecture.room, to: newRoom },
          { field: 'roomLabel', from: lecture.roomLabel, to: newRoom },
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

    const size1 = lec1.blockId ? lec1.blockSize : lec1.durationPeriods;
    const size2 = lec2.blockId ? lec2.blockSize : lec2.durationPeriods;

    if (size1 !== size2) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Swapping lectures with different duration periods is not supported',
      });
    }

    if (lec1.blockId && lec1.blockIndex && lec1.blockIndex !== 1) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message:
          'Cannot swap individual periods of a multi-period block; select the first period of each block',
      });
    }
    if (lec2.blockId && lec2.blockIndex && lec2.blockIndex !== 1) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message:
          'Cannot swap individual periods of a multi-period block; select the first period of each block',
      });
    }

    const b1Lectures = lec1.blockId
      ? await this.prisma.lecture.findMany({
          where: { blockId: lec1.blockId },
          orderBy: { blockIndex: 'asc' },
        })
      : [lec1];

    const b2Lectures = lec2.blockId
      ? await this.prisma.lecture.findMany({
          where: { blockId: lec2.blockId },
          orderBy: { blockIndex: 'asc' },
        })
      : [lec2];

    const allSwapIds = [...b1Lectures.map((l) => l.id), ...b2Lectures.map((l) => l.id)];

    // Attendance check
    const sessions = await this.attendanceSessionChecker.hasAnyAttendanceSession(allSwapIds);
    if (sessions.size > 0) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Cannot swap lectures that already have attendance sessions',
      });
    }

    if (lec1.subGroupKey !== lec2.subGroupKey) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Can only swap lectures with matching sub-group keys',
      });
    }

    // Teacher conflicts:
    // b1 moves to b2 times; check if lec1.teacherId is busy at b2 times
    for (let i = 0; i < b1Lectures.length; i++) {
      const targetTimeSlot = b2Lectures[i];
      const conflict1 = await this.prisma.lecture.findFirst({
        where: {
          id: { notIn: allSwapIds },
          teacherId: lec1.teacherId,
          status: PrismaLectureStatus.SCHEDULED,
          lectureDate: lec1.lectureDate,
          startsAt: { lt: targetTimeSlot.endsAt },
          endsAt: { gt: targetTimeSlot.startsAt },
        },
      });

      if (conflict1) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Teacher '${lec1.teacherName}' has a conflicting lecture at period ${targetTimeSlot.periodNumber}`,
        });
      }
    }

    // b2 moves to b1 times; check if lec2.teacherId is busy at b1 times
    for (let i = 0; i < b2Lectures.length; i++) {
      const targetTimeSlot = b1Lectures[i];
      const conflict2 = await this.prisma.lecture.findFirst({
        where: {
          id: { notIn: allSwapIds },
          teacherId: lec2.teacherId,
          status: PrismaLectureStatus.SCHEDULED,
          lectureDate: lec2.lectureDate,
          startsAt: { lt: targetTimeSlot.endsAt },
          endsAt: { gt: targetTimeSlot.startsAt },
        },
      });

      if (conflict2) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Teacher '${lec2.teacherName}' has a conflicting lecture at period ${targetTimeSlot.periodNumber}`,
        });
      }
    }

    const { updated1, updated2 } = await this.prisma.$transaction(async (tx) => {
      // Temporarily park b1 to negative periods
      for (let i = 0; i < b1Lectures.length; i++) {
        await tx.lecture.update({
          where: { id: b1Lectures[i].id },
          data: {
            periodNumber: -(100 + i),
            status: PrismaLectureStatus.CANCELLED,
          },
        });
      }

      // Move b2 to b1 times
      for (let i = 0; i < b2Lectures.length; i++) {
        await tx.lecture.update({
          where: { id: b2Lectures[i].id },
          data: {
            periodNumber: b1Lectures[i].periodNumber,
            startsAt: b1Lectures[i].startsAt,
            endsAt: b1Lectures[i].endsAt,
            source:
              b2Lectures[i].source === PrismaLectureSource.EXTRA
                ? PrismaLectureSource.EXTRA
                : PrismaLectureSource.OVERRIDE,
            version: b2Lectures[i].version + 1,
          },
        });
      }

      // Move b1 to b2 times
      for (let i = 0; i < b1Lectures.length; i++) {
        await tx.lecture.update({
          where: { id: b1Lectures[i].id },
          data: {
            periodNumber: b2Lectures[i].periodNumber,
            startsAt: b2Lectures[i].startsAt,
            endsAt: b2Lectures[i].endsAt,
            status: PrismaLectureStatus.SCHEDULED,
            source:
              b1Lectures[i].source === PrismaLectureSource.EXTRA
                ? PrismaLectureSource.EXTRA
                : PrismaLectureSource.OVERRIDE,
            version: b1Lectures[i].version + 1,
          },
        });
      }

      const res1 = await tx.lecture.findUnique({ where: { id: lec1.id } });
      const res2 = await tx.lecture.findUnique({ where: { id: lec2.id } });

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

    // If part of a block, enforce moving only from blockIndex 1, moving the entire block together
    if (lecture.blockId && lecture.blockIndex && lecture.blockIndex !== 1) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message:
          'Cannot move individual lecture of a multi-period block; blocks must be moved together starting from the first period',
      });
    }

    const duration = lecture.blockId ? lecture.blockSize : lecture.durationPeriods;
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

    // Check lunch boundary and short breaks
    if (duration > 1) {
      const shortBreaks = settings.shortBreaks || [];
      for (let p = targetPeriodNumber; p < targetPeriodNumber + duration - 1; p++) {
        if (p === lunchAfterPeriod) {
          throw new RpcException({
            code: ErrorCode.VALIDATION_FAILED,
            message: `Slot cannot span across lunch break (lunch is after period ${p})`,
          });
        }
        for (const b of shortBreaks) {
          if (p === b.afterPeriod) {
            throw new RpcException({
              code: ErrorCode.VALIDATION_FAILED,
              message: `Slot cannot span across short break (short break is after period ${p})`,
            });
          }
        }
        if (settings.breakAfterPeriod && p === settings.breakAfterPeriod) {
          throw new RpcException({
            code: ErrorCode.VALIDATION_FAILED,
            message: `Slot cannot span across short break (short break is after period ${p})`,
          });
        }
      }
    }

    const blockLectures = lecture.blockId
      ? await this.prisma.lecture.findMany({
          where: { blockId: lecture.blockId },
          orderBy: { blockIndex: 'asc' },
        })
      : [lecture];

    // Attendance check on all block lectures
    const hasAtt = lecture.blockId
      ? (await this.attendanceSessionChecker.hasAnyAttendanceSession(blockLectures.map((l) => l.id))).size > 0
      : await this.attendanceSessionChecker.hasAttendanceSession(lecture.id);
    if (hasAtt) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Cannot move lecture that already has an attendance session',
      });
    }

    const dateStr = lecture.lectureDate.toISOString().slice(0, 10);
    const targetPeriods: number[] = [];
    for (let p = targetPeriodNumber; p < targetPeriodNumber + duration; p++) {
      targetPeriods.push(p);
    }

    const existingAtTarget = await this.prisma.lecture.findMany({
      where: {
        id: { notIn: blockLectures.map((l) => l.id) },
        batchId: lecture.batchId,
        lectureDate: lecture.lectureDate,
        status: PrismaLectureStatus.SCHEDULED,
        periodNumber: { in: targetPeriods },
      },
    });

    for (const ex of existingAtTarget) {
      const isLecWhole = !lecture.sectionPartition && lecture.subGroupKey === 'ALL';
      const isExWhole = !ex.sectionPartition && ex.subGroupKey === 'ALL';

      let collides = false;
      let reason = '';

      if (isLecWhole || isExWhole) {
        collides = true;
        reason = `Target period P${ex.periodNumber} is already occupied by ${ex.subjectCode} (${ex.subGroupKey})`;
      } else {
        const part1 = lecture.sectionPartition || (lecture.subGroupKey.includes(':') ? lecture.subGroupKey.split(':')[0] : 'LAB');
        const code1 = lecture.sectionCode || (lecture.subGroupKey.includes(':') ? lecture.subGroupKey.split(':')[1] : lecture.subGroupKey);

        const part2 = ex.sectionPartition || (ex.subGroupKey.includes(':') ? ex.subGroupKey.split(':')[0] : 'LAB');
        const code2 = ex.sectionCode || (ex.subGroupKey.includes(':') ? ex.subGroupKey.split(':')[1] : ex.subGroupKey);

        if (part1 !== part2) {
          collides = true;
          reason = `Partition mismatch in target period P${ex.periodNumber}: '${part1}' vs '${part2}'`;
        } else if (code1 === code2) {
          collides = true;
          reason = `Target period P${ex.periodNumber} already has an assignment for section '${part1}:${code1}'`;
        }
      }

      if (collides) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: reason,
        });
      }
    }

    // Teacher collision check across all target periods
    for (let i = 0; i < duration; i++) {
      const targetP = targetPeriodNumber + i;
      const times = calculatePeriodTimes(targetP, settings, lunchAfterPeriod);
      const targetStartsAt = this.clockService.istTimeToUtcInstant(dateStr, times.startTime);
      const targetEndsAt = this.clockService.istTimeToUtcInstant(dateStr, times.endTime);

      const teacherConflict = await this.prisma.lecture.findFirst({
        where: {
          id: { notIn: blockLectures.map((l) => l.id) },
          teacherId: lecture.teacherId,
          status: PrismaLectureStatus.SCHEDULED,
          lectureDate: lecture.lectureDate,
          startsAt: { lt: targetEndsAt },
          endsAt: { gt: targetStartsAt },
        },
      });

      if (teacherConflict) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Teacher '${lecture.teacherName}' has a conflicting lecture from ${teacherConflict.startsAt.toISOString()} to ${teacherConflict.endsAt.toISOString()}`,
        });
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      let res: any;

      if (blockLectures.length > 1) {
        // Temporarily park all block lectures to negative period numbers to avoid unique collision
        for (let i = 0; i < blockLectures.length; i++) {
          await tx.lecture.update({
            where: { id: blockLectures[i].id },
            data: { periodNumber: -(100 + i) },
          });
        }

        for (let i = 0; i < blockLectures.length; i++) {
          const targetP = targetPeriodNumber + i;
          const times = calculatePeriodTimes(targetP, settings, lunchAfterPeriod);
          const pStartsAt = this.clockService.istTimeToUtcInstant(dateStr, times.startTime);
          const pEndsAt = this.clockService.istTimeToUtcInstant(dateStr, times.endTime);

          const r = await tx.lecture.update({
            where: { id: blockLectures[i].id },
            data: {
              periodNumber: targetP,
              startsAt: pStartsAt,
              endsAt: pEndsAt,
              source:
                blockLectures[i].source === PrismaLectureSource.EXTRA
                  ? PrismaLectureSource.EXTRA
                  : PrismaLectureSource.OVERRIDE,
              version: blockLectures[i].version + 1,
            },
          });
          if (blockLectures[i].id === lecture.id) res = r;
        }
      } else {
        const times = calculatePeriodTimes(targetPeriodNumber, settings, lunchAfterPeriod);
        const pStartsAt = this.clockService.istTimeToUtcInstant(dateStr, times.startTime);
        const pEndsAt = this.clockService.istTimeToUtcInstant(dateStr, times.endTime);

        res = await tx.lecture.update({
          where: { id: lecture.id },
          data: {
            periodNumber: targetPeriodNumber,
            startsAt: pStartsAt,
            endsAt: pEndsAt,
            source:
              lecture.source === PrismaLectureSource.EXTRA
                ? PrismaLectureSource.EXTRA
                : PrismaLectureSource.OVERRIDE,
            version: lecture.version + 1,
          },
        });
      }

      await this.auditService.record({
        actor,
        action: 'LECTURE_MOVED',
        entityType: 'LECTURE',
        entityId: lecture.id,
        summary: `Moved lecture ${lecture.id} (and ${blockLectures.length - 1} block sibling(s)) to P${targetPeriodNumber} on ${dateStr}`,
        changes: [
          { field: 'periodNumber', from: lecture.periodNumber, to: targetPeriodNumber },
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

    const blockLectures = lecture.blockId
      ? await this.prisma.lecture.findMany({
          where: { blockId: lecture.blockId },
        })
      : [lecture];

    // Attendance check on all block lectures
    const hasAtt = lecture.blockId
      ? (await this.attendanceSessionChecker.hasAnyAttendanceSession(blockLectures.map((l) => l.id))).size > 0
      : await this.attendanceSessionChecker.hasAttendanceSession(lecture.id);
    if (hasAtt) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Cannot cancel lecture that already has an attendance session',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      let res: any;
      if (blockLectures.length > 1) {
        await tx.lecture.updateMany({
          where: { id: { in: blockLectures.map((l) => l.id) } },
          data: {
            status: PrismaLectureStatus.CANCELLED,
            cancelReason: PrismaCancelReason.ADMIN,
            source:
              lecture.source === PrismaLectureSource.EXTRA
                ? PrismaLectureSource.EXTRA
                : PrismaLectureSource.OVERRIDE,
            version: { increment: 1 },
          },
        });
        res = await tx.lecture.findUnique({ where: { id: lecture.id } });
      } else {
        res = await tx.lecture.update({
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
      }

      await this.auditService.record({
        actor,
        action: 'LECTURE_CANCELLED',
        entityType: 'LECTURE',
        entityId: lecture.id,
        summary: `Cancelled lecture ${lecture.id} (P${lecture.periodNumber}, ${lecture.subjectCode}) along with ${blockLectures.length - 1} block sibling(s)`,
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
      roomLabel,
      reason,
    } = payload;

    const rawRoom = (roomLabel ?? room ?? '').trim();
    if (rawRoom && rawRoom.length > 20) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Room label must not exceed 20 characters',
      });
    }
    const roomVal = rawRoom || null;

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
      const shortBreaks = settings.shortBreaks || [];
      for (let p = periodNumber; p < periodNumber + duration - 1; p++) {
        if (p === lunchAfterPeriod) {
          throw new RpcException({
            code: ErrorCode.VALIDATION_FAILED,
            message: `Slot cannot span across lunch break (lunch is after period ${p})`,
          });
        }
        for (const b of shortBreaks) {
          if (p === b.afterPeriod) {
            throw new RpcException({
              code: ErrorCode.VALIDATION_FAILED,
              message: `Slot cannot span across short break (short break is after period ${p})`,
            });
          }
        }
        if (settings.breakAfterPeriod && p === settings.breakAfterPeriod) {
          throw new RpcException({
            code: ErrorCode.VALIDATION_FAILED,
            message: `Slot cannot span across short break (short break is after period ${p})`,
          });
        }
      }
    }

    const rawPartition = (payload.sectionPartition || '').trim().toUpperCase();
    const rawCode = (payload.sectionCode || '').trim().toUpperCase();
    let cleanSectionPartition: string | null = null;
    let cleanSectionCode: string | null = null;
    let cleanSubGroup: SubGroup | null = null;
    let subGroupKey = 'ALL';

    if (rawPartition || rawCode) {
      if (!rawPartition || !rawCode) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Both sectionPartition and sectionCode must be provided if one is present',
        });
      }
      const partitionRegex = /^[A-Z0-9-]{1,20}$/;
      const codeRegex = /^[A-Z0-9-]{1,20}$/;
      if (!partitionRegex.test(rawPartition)) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Invalid sectionPartition '${rawPartition}'. Must be 1-20 alphanumeric characters or hyphens`,
        });
      }
      if (!codeRegex.test(rawCode)) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Invalid sectionCode '${rawCode}'. Must be 1-20 alphanumeric characters or hyphens`,
        });
      }
      cleanSectionPartition = rawPartition;
      cleanSectionCode = rawCode;
      if (rawPartition === 'LAB' && (rawCode === 'G1' || rawCode === 'G2')) {
        cleanSubGroup = rawCode as SubGroup;
      }
      subGroupKey = `${rawPartition}:${rawCode}`;
    } else if (subGroup) {
      if (kind === SlotKind.LECTURE) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Lecture slots cannot have a sub-group',
        });
      }
      cleanSubGroup = subGroup as SubGroup;
      cleanSectionPartition = 'LAB';
      cleanSectionCode = subGroup;
      subGroupKey = `LAB:${subGroup}`;
    }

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
      const isLecWhole = !cleanSectionPartition && subGroupKey === 'ALL';
      const isExWhole = !ex.sectionPartition && ex.subGroupKey === 'ALL';

      let collides = false;
      let reason = '';

      if (isLecWhole || isExWhole) {
        collides = true;
        reason = `Intra-batch collision: Period P${ex.periodNumber} is already occupied by ${ex.subjectCode} (${ex.subGroupKey})`;
      } else {
        const part1 = cleanSectionPartition || (subGroupKey.includes(':') ? subGroupKey.split(':')[0] : 'LAB');
        const code1 = cleanSectionCode || (subGroupKey.includes(':') ? subGroupKey.split(':')[1] : subGroupKey);

        const part2 = ex.sectionPartition || (ex.subGroupKey.includes(':') ? ex.subGroupKey.split(':')[0] : 'LAB');
        const code2 = ex.sectionCode || (ex.subGroupKey.includes(':') ? ex.subGroupKey.split(':')[1] : ex.subGroupKey);

        if (part1 !== part2) {
          collides = true;
          reason = `Intra-batch collision on P${ex.periodNumber}: Partition mismatch '${part1}' vs '${part2}'`;
        } else if (code1 === code2) {
          collides = true;
          reason = `Intra-batch collision: Period P${ex.periodNumber} already has section '${part1}:${code1}'`;
        }
      }

      if (collides) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: reason,
        });
      }
    }

    // Teacher collision check
    for (let i = 0; i < duration; i++) {
      const pNum = periodNumber + i;
      const pTimes = calculatePeriodTimes(pNum, settings, lunchAfterPeriod);
      const pStartsAt = this.clockService.istTimeToUtcInstant(lectureDate, pTimes.startTime);
      const pEndsAt = this.clockService.istTimeToUtcInstant(lectureDate, pTimes.endTime);

      const teacherConflict = await this.prisma.lecture.findFirst({
        where: {
          teacherId,
          status: PrismaLectureStatus.SCHEDULED,
          lectureDate: new Date(`${lectureDate}T00:00:00.000Z`),
          startsAt: { lt: pEndsAt },
          endsAt: { gt: pStartsAt },
        },
      });

      if (teacherConflict) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: `Teacher '${teacherName}' has a conflicting lecture from ${teacherConflict.startsAt.toISOString()} to ${teacherConflict.endsAt.toISOString()}`,
        });
      }
    }

    const blockId = duration > 1 ? randomUUID() : null;

    const createdFirst = await this.prisma.$transaction(async (tx) => {
      let firstCreated: any = null;

      for (let i = 0; i < duration; i++) {
        const pNum = periodNumber + i;
        const pTimes = calculatePeriodTimes(pNum, settings, lunchAfterPeriod);
        const pStartsAt = this.clockService.istTimeToUtcInstant(lectureDate, pTimes.startTime);
        const pEndsAt = this.clockService.istTimeToUtcInstant(lectureDate, pTimes.endTime);

        const res = await tx.lecture.create({
          data: {
            batchId,
            batchCode: batch.code,
            batchGroup: batch.batchGroup,
            subGroupKey,
            subGroup: cleanSubGroup ? (cleanSubGroup as PrismaSubGroup) : null,
            sectionPartition: cleanSectionPartition,
            sectionCode: cleanSectionCode,
            lectureDate: new Date(`${lectureDate}T00:00:00.000Z`),
            periodNumber: pNum,
            durationPeriods: 1,
            blockId,
            blockIndex: duration > 1 ? i + 1 : null,
            blockSize: duration,
            startsAt: pStartsAt,
            endsAt: pEndsAt,
            subjectId,
            subjectCode: subject.code,
            subjectName: subject.name,
            teacherId,
            teacherName,
            room: roomVal,
            roomLabel: roomVal,
            kind: kind as PrismaSlotKind,
            status: PrismaLectureStatus.SCHEDULED,
            source: PrismaLectureSource.EXTRA,
          },
        });

        if (i === 0) firstCreated = res;
      }

      await this.auditService.record({
        actor,
        action: 'EXTRA_LECTURE_ADDED',
        entityType: 'LECTURE',
        entityId: firstCreated.id,
        summary: `Added extra ${kind} lecture (${duration} period(s)) for batch ${batch.code} starting at P${periodNumber} on ${lectureDate}`,
        changes: [
          { field: 'batchCode', to: batch.code },
          { field: 'subjectCode', to: subject.code },
          { field: 'periodNumber', to: periodNumber },
          { field: 'durationPeriods', to: duration },
          { field: 'reason', to: reason || null },
        ],
      });

      return firstCreated;
    });

    return this.lectureService.mapLectureResponse(createdFirst);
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
