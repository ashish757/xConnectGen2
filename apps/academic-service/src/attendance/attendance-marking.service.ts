import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { DateTime } from 'luxon';
import { firstValueFrom, timeout } from 'rxjs';
import {
  ActorContext,
  AttendanceEditLogItem,
  AttendanceRecordStatus,
  AttendanceSessionResponse,
  CatalogRosterResponse,
  ErrorCode,
  LectureStatus,
  SERVICES,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { ClockService } from '../clock/clock.service';
import { AuditService } from '../audit/audit.service';
import { AttendancePolicyService } from './attendance-policy.service';
import {
  ATTENDANCE_CHANGED_NOTIFIER,
  IAttendanceChangedNotifier,
  NoopAttendanceChangedNotifier,
} from './interfaces/attendance-changed-notifier.interface';
import { MarkAttendanceDto } from './dto/mark-attendance.dto';
import { EditAttendanceDto } from './dto/edit-attendance.dto';
import { AdminMarkAttendanceDto } from './dto/admin-mark-attendance.dto';
import { AdminEditAttendanceDto } from './dto/admin-edit-attendance.dto';

@Injectable()
export class AttendanceMarkingService {
  private readonly logger = new Logger(AttendanceMarkingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clockService: ClockService,
    private readonly policyService: AttendancePolicyService,
    private readonly auditService: AuditService,
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
    @Optional()
    @Inject(ATTENDANCE_CHANGED_NOTIFIER)
    private readonly notifier: IAttendanceChangedNotifier = new NoopAttendanceChangedNotifier(),
  ) {}

  /**
   * Teacher marks attendance for a scheduled lecture.
   */
  async markTeacherAttendance(
    actor: ActorContext,
    dto: MarkAttendanceDto,
  ): Promise<AttendanceSessionResponse> {
    const lecture = await this.prisma.lecture.findUnique({
      where: { id: dto.lectureId },
      include: { attendanceSession: true },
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
        message: 'Cannot mark attendance for cancelled lecture',
      });
    }

    if (lecture.attendanceSession) {
      throw new RpcException({
        code: ErrorCode.ALREADY_MARKED,
        message: 'Attendance already marked for this lecture',
      });
    }

    const nowIST = this.clockService.nowIst();
    const todayStr = nowIST.toISODate()!;
    const lecDateStr = lecture.lectureDate.toISOString().slice(0, 10);

    if (lecDateStr > todayStr) {
      throw new RpcException({
        code: ErrorCode.FUTURE_DATE,
        message: 'Cannot mark attendance for future lecture',
      });
    }

    const policy = await this.policyService.getPolicy();
    const earliestStr = nowIST
      .minus({ days: policy.maxBackdateDays })
      .toISODate()!;

    if (lecDateStr < earliestStr) {
      throw new RpcException({
        code: ErrorCode.TOO_OLD,
        message: `Cannot backdate attendance beyond ${policy.maxBackdateDays} days`,
      });
    }

    // Fresh roster validation
    const rosterStudents = await this.fetchAndFilterRoster(actor, lecture);
    this.validateRosterCompleteness(rosterStudents, dto.records);

    const nowUtc = this.clockService.now();

    const createdSession = await this.prisma.$transaction(async (tx) => {
      const session = await tx.attendanceSession.create({
        data: {
          lectureId: lecture.id,
          batchId: lecture.batchId,
          subGroupKey: lecture.subGroupKey,
          lectureDate: lecture.lectureDate,
          subjectCode: lecture.subjectCode,
          subjectName: lecture.subjectName,
          periodNumber: lecture.periodNumber,
          markedByTeacherId: actor.userId,
          firstMarkedAt: nowUtc,
          lastEditedAt: nowUtc,
          version: 1,
        },
      });

      await tx.attendanceRecord.createMany({
        data: dto.records.map((r) => ({
          sessionId: session.id,
          studentId: r.studentId,
          status: r.status,
        })),
      });

      return tx.attendanceSession.findUniqueOrThrow({
        where: { id: session.id },
        include: { records: true },
      });
    });

    await this.safeNotify(lecture.id);

    const editableUntil = nowIST.endOf('day').toUTC().toISO();

    return this.mapSessionResponse(createdSession, editableUntil);
  }

  /**
   * Teacher edits an existing attendance session within the IST same-day edit window.
   */
  async editTeacherAttendance(
    actor: ActorContext,
    dto: EditAttendanceDto,
  ): Promise<AttendanceSessionResponse> {
    const lecture = await this.prisma.lecture.findUnique({
      where: { id: dto.lectureId },
      include: {
        attendanceSession: {
          include: { records: true },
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

    const session = lecture.attendanceSession;
    if (!session) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Attendance session not found for this lecture',
      });
    }

    // Check edit window: until 23:59:59.999 IST of firstMarkedAt date
    const firstMarkedAtIST = DateTime.fromJSDate(session.firstMarkedAt, {
      zone: this.clockService.timezone,
    });
    const markedDayStr = firstMarkedAtIST.toISODate()!;
    const endOfMarkedDayIST = firstMarkedAtIST.endOf('day');
    const nowIST = this.clockService.nowIst();

    if (nowIST.toISODate() !== markedDayStr || nowIST > endOfMarkedDayIST) {
      throw new RpcException({
        code: ErrorCode.ATTENDANCE_LOCKED,
        message: 'Attendance edit window has closed',
      });
    }

    // Optimistic concurrency check
    if (session.version !== dto.expectedVersion) {
      throw new RpcException({
        code: ErrorCode.VERSION_MISMATCH,
        message: 'Attendance version mismatch; reload before saving',
        details: {
          currentVersion: session.version,
          expectedVersion: dto.expectedVersion,
        },
      });
    }

    // Fresh roster validation: any changed student must belong to filtered roster
    const rosterStudents = await this.fetchAndFilterRoster(actor, lecture);
    const validStudentIds = new Set(rosterStudents.map((s) => s.id));
    const unknownStudentIds = dto.changes
      .map((c) => c.studentId)
      .filter((id) => !validStudentIds.has(id));

    if (unknownStudentIds.length > 0) {
      throw new RpcException({
        code: ErrorCode.ROSTER_MISMATCH,
        message: 'Changes contain students not in the active lecture roster',
        details: { unknownStudentIds },
      });
    }

    const nowUtc = this.clockService.now();
    const recordMap = new Map(session.records.map((r) => [r.studentId, r]));

    const updatedSession = await this.prisma.$transaction(async (tx) => {
      for (const change of dto.changes) {
        const existingRecord = recordMap.get(change.studentId);
        const oldStatus = existingRecord ? (existingRecord.status as AttendanceRecordStatus) : null;

        if (oldStatus !== change.status) {
          // Append-only edit entry
          await tx.attendanceEdit.create({
            data: {
              sessionId: session.id,
              studentId: change.studentId,
              oldStatus,
              newStatus: change.status,
              changedBy: actor.userId,
              changedByRole: actor.role,
              reason: change.reason || dto.reason || null,
              changedAt: nowUtc,
            },
          });

          // Upsert attendance record
          await tx.attendanceRecord.upsert({
            where: {
              sessionId_studentId: {
                sessionId: session.id,
                studentId: change.studentId,
              },
            },
            update: { status: change.status },
            create: {
              sessionId: session.id,
              studentId: change.studentId,
              status: change.status,
            },
          });
        }
      }

      await tx.attendanceSession.update({
        where: { id: session.id },
        data: {
          lastEditedAt: nowUtc,
          version: { increment: 1 },
        },
      });

      return tx.attendanceSession.findUniqueOrThrow({
        where: { id: session.id },
        include: { records: true },
      });
    });

    await this.safeNotify(lecture.id);

    const editableUntil = endOfMarkedDayIST.toUTC().toISO();

    return this.mapSessionResponse(updatedSession, editableUntil);
  }

  /**
   * Admin mark override ignoring backdating limit and lock.
   */
  async markAdminAttendance(
    actor: ActorContext,
    dto: AdminMarkAttendanceDto,
  ): Promise<AttendanceSessionResponse> {
    if (!dto.reason || typeof dto.reason !== 'string' || dto.reason.trim() === '') {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'reason is required for admin mark override',
      });
    }

    const lecture = await this.prisma.lecture.findUnique({
      where: { id: dto.lectureId },
      include: { attendanceSession: true },
    });

    if (!lecture) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Lecture not found',
      });
    }

    if (lecture.status === LectureStatus.CANCELLED) {
      throw new RpcException({
        code: ErrorCode.LECTURE_CANCELLED,
        message: 'Cannot mark attendance for cancelled lecture',
      });
    }

    if (lecture.attendanceSession) {
      throw new RpcException({
        code: ErrorCode.ALREADY_MARKED,
        message: 'Attendance already marked for this lecture',
      });
    }

    const nowIST = this.clockService.nowIst();
    const todayStr = nowIST.toISODate()!;
    const lecDateStr = lecture.lectureDate.toISOString().slice(0, 10);

    if (lecDateStr > todayStr) {
      throw new RpcException({
        code: ErrorCode.FUTURE_DATE,
        message: 'Cannot mark attendance for future lecture',
      });
    }

    // Fresh roster validation
    const rosterStudents = await this.fetchAndFilterRoster(actor, lecture);
    this.validateRosterCompleteness(rosterStudents, dto.records);

    const nowUtc = this.clockService.now();

    const createdSession = await this.prisma.$transaction(async (tx) => {
      const session = await tx.attendanceSession.create({
        data: {
          lectureId: lecture.id,
          batchId: lecture.batchId,
          subGroupKey: lecture.subGroupKey,
          lectureDate: lecture.lectureDate,
          subjectCode: lecture.subjectCode,
          subjectName: lecture.subjectName,
          periodNumber: lecture.periodNumber,
          markedByTeacherId: actor.userId,
          firstMarkedAt: nowUtc,
          lastEditedAt: nowUtc,
          version: 1,
        },
      });

      await tx.attendanceRecord.createMany({
        data: dto.records.map((r) => ({
          sessionId: session.id,
          studentId: r.studentId,
          status: r.status,
        })),
      });

      // Insert edit logs for each overridden student
      for (const r of dto.records) {
        await tx.attendanceEdit.create({
          data: {
            sessionId: session.id,
            studentId: r.studentId,
            oldStatus: null,
            newStatus: r.status,
            changedBy: actor.userId,
            changedByRole: actor.role,
            reason: dto.reason,
            changedAt: nowUtc,
          },
        });
      }

      await this.auditService.record(
        {
          actor,
          action: 'ATTENDANCE_MARK_OVERRIDE',
          entityType: 'ATTENDANCE_SESSION',
          entityId: session.id,
          summary: `Admin mark override for lecture ${lecture.id}: ${dto.reason}`,
          changes: [
            { field: 'recordCount', from: null, to: dto.records.length },
            { field: 'reason', from: null, to: dto.reason },
          ],
        },
        tx as any,
      );

      return tx.attendanceSession.findUniqueOrThrow({
        where: { id: session.id },
        include: { records: true },
      });
    });

    await this.safeNotify(lecture.id);

    return this.mapSessionResponse(createdSession, null);
  }

  /**
   * Admin edit override ignoring backdating limit and lock.
   */
  async editAdminAttendance(
    actor: ActorContext,
    dto: AdminEditAttendanceDto,
  ): Promise<AttendanceSessionResponse> {
    if (!dto.reason || typeof dto.reason !== 'string' || dto.reason.trim() === '') {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'reason is required for admin edit override',
      });
    }

    const lecture = await this.prisma.lecture.findUnique({
      where: { id: dto.lectureId },
      include: {
        attendanceSession: {
          include: { records: true },
        },
      },
    });

    if (!lecture) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Lecture not found',
      });
    }

    const session = lecture.attendanceSession;
    if (!session) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Attendance session not found for this lecture',
      });
    }

    if (session.version !== dto.expectedVersion) {
      throw new RpcException({
        code: ErrorCode.VERSION_MISMATCH,
        message: 'Attendance version mismatch; reload before saving',
        details: {
          currentVersion: session.version,
          expectedVersion: dto.expectedVersion,
        },
      });
    }

    // Fresh roster validation: changed students must belong to roster
    const rosterStudents = await this.fetchAndFilterRoster(actor, lecture);
    const validStudentIds = new Set(rosterStudents.map((s) => s.id));
    const unknownStudentIds = dto.changes
      .map((c) => c.studentId)
      .filter((id) => !validStudentIds.has(id));

    if (unknownStudentIds.length > 0) {
      throw new RpcException({
        code: ErrorCode.ROSTER_MISMATCH,
        message: 'Changes contain students not in the active lecture roster',
        details: { unknownStudentIds },
      });
    }

    const nowUtc = this.clockService.now();
    const recordMap = new Map(session.records.map((r) => [r.studentId, r]));

    const updatedSession = await this.prisma.$transaction(async (tx) => {
      for (const change of dto.changes) {
        const existingRecord = recordMap.get(change.studentId);
        const oldStatus = existingRecord ? (existingRecord.status as AttendanceRecordStatus) : null;

        if (oldStatus !== change.status) {
          await tx.attendanceEdit.create({
            data: {
              sessionId: session.id,
              studentId: change.studentId,
              oldStatus,
              newStatus: change.status,
              changedBy: actor.userId,
              changedByRole: actor.role,
              reason: dto.reason,
              changedAt: nowUtc,
            },
          });

          await tx.attendanceRecord.upsert({
            where: {
              sessionId_studentId: {
                sessionId: session.id,
                studentId: change.studentId,
              },
            },
            update: { status: change.status },
            create: {
              sessionId: session.id,
              studentId: change.studentId,
              status: change.status,
            },
          });
        }
      }

      await tx.attendanceSession.update({
        where: { id: session.id },
        data: {
          lastEditedAt: nowUtc,
          version: { increment: 1 },
        },
      });

      await this.auditService.record(
        {
          actor,
          action: 'ATTENDANCE_EDIT_OVERRIDE',
          entityType: 'ATTENDANCE_SESSION',
          entityId: session.id,
          summary: `Admin edited attendance override for lecture ${lecture.id}: ${dto.reason}`,
          changes: [
            { field: 'changesCount', from: null, to: dto.changes.length },
            { field: 'reason', from: null, to: dto.reason },
          ],
        },
        tx as any,
      );

      return tx.attendanceSession.findUniqueOrThrow({
        where: { id: session.id },
        include: { records: true },
      });
    });

    await this.safeNotify(lecture.id);

    return this.mapSessionResponse(updatedSession, null);
  }

  /**
   * Retrieves edit history for an attendance session.
   */
  async getAttendanceHistory(
    _actor: ActorContext,
    lectureId: string,
  ): Promise<AttendanceEditLogItem[]> {
    const session = await this.prisma.attendanceSession.findUnique({
      where: { lectureId },
      include: { edits: { orderBy: { changedAt: 'asc' } } },
    });

    if (!session) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Attendance session not found for lecture',
      });
    }

    return session.edits.map((e) => ({
      id: e.id,
      sessionId: e.sessionId,
      studentId: e.studentId,
      oldStatus: e.oldStatus as AttendanceRecordStatus | null,
      newStatus: e.newStatus as AttendanceRecordStatus,
      changedBy: e.changedBy,
      changedByRole: e.changedByRole,
      reason: e.reason,
      changedAt: e.changedAt.toISOString(),
    }));
  }

  private async fetchAndFilterRoster(
    actor: ActorContext,
    lecture: any,
  ): Promise<Array<{ id: string; subGroup: string | null }>> {
    const rosterResult = await firstValueFrom(
      this.userClient
        .send<CatalogRosterResponse>(USER_CATALOG_PATTERNS.ROSTER.GET, {
          actor,
          batchId: lecture.batchId,
        })
        .pipe(timeout(5000)),
    );

    const allStudents = rosterResult.students || [];

    if (lecture.subGroupKey === 'ALL') {
      return allStudents.map((s) => ({ id: s.studentId, subGroup: s.subGroup }));
    }

    if (lecture.sectionCode) {
      const targetCodes = new Set(
        lecture.sectionCode.split(',').map((c: string) => c.trim().toUpperCase()),
      );
      return allStudents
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
        .map((s) => ({ id: s.studentId, subGroup: s.subGroup }));
    }

    if (lecture.subGroup) {
      return allStudents
        .filter((s) => s.subGroup === lecture.subGroup)
        .map((s) => ({ id: s.studentId, subGroup: s.subGroup }));
    }

    return allStudents.map((s) => ({ id: s.studentId, subGroup: s.subGroup }));
  }

  private validateRosterCompleteness(
    rosterStudents: Array<{ id: string }>,
    records: Array<{ studentId: string; status: AttendanceRecordStatus }>,
  ): void {
    const expectedStudentIds = new Set(rosterStudents.map((s) => s.id));
    const submittedStudentIds = new Set(records.map((r) => r.studentId));

    if (records.length !== submittedStudentIds.size) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Duplicate student records submitted',
      });
    }

    const missingStudentIds = [...expectedStudentIds].filter(
      (id) => !submittedStudentIds.has(id),
    );
    const unknownStudentIds = [...submittedStudentIds].filter(
      (id) => !expectedStudentIds.has(id),
    );

    if (missingStudentIds.length > 0 || unknownStudentIds.length > 0) {
      throw new RpcException({
        code: ErrorCode.ROSTER_MISMATCH,
        message: 'Roster mismatch: submitted records do not match active lecture roster',
        details: { missingStudentIds, unknownStudentIds },
      });
    }
  }

  private async safeNotify(lectureId: string): Promise<void> {
    try {
      await this.notifier.notifyAttendanceChanged(lectureId);
    } catch (err) {
      this.logger.warn(`AttendanceChangedNotifier failed for lecture ${lectureId}: ${err}`);
    }
  }

  private mapSessionResponse(
    session: any,
    editableUntil: string | null,
  ): AttendanceSessionResponse {
    return {
      id: session.id,
      lectureId: session.lectureId,
      batchId: session.batchId,
      subGroupKey: session.subGroupKey,
      lectureDate: session.lectureDate.toISOString().slice(0, 10),
      subjectCode: session.subjectCode,
      subjectName: session.subjectName,
      periodNumber: session.periodNumber,
      markedByTeacherId: session.markedByTeacherId,
      firstMarkedAt: session.firstMarkedAt.toISOString(),
      lastEditedAt: session.lastEditedAt.toISOString(),
      version: session.version,
      editableUntil,
      records: (session.records || []).map((r: any) => ({
        id: r.id,
        studentId: r.studentId,
        status: r.status as AttendanceRecordStatus,
      })),
    };
  }
}
