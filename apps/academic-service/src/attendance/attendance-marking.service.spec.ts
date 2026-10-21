import { RpcException } from '@nestjs/microservices';
import { of } from 'rxjs';
import { DateTime } from 'luxon';
import {
  ActorContext,
  AttendanceRecordStatus,
  CatalogRosterResponse,
  ErrorCode,
  LectureStatus,
  Role,
  SlotKind,
  SubGroup,
} from '@xconnect/contracts';
import { AttendanceMarkingService } from './attendance-marking.service';
import { PrismaService } from '../prisma/prisma.service';
import { ClockService } from '../clock/clock.service';
import { AuditService } from '../audit/audit.service';
import { AttendancePolicyService } from './attendance-policy.service';

describe('AttendanceMarkingService (Task A11)', () => {
  let service: AttendanceMarkingService;
  let prisma: any;
  let clock: any;
  let policyService: any;
  let auditService: any;
  let userClient: any;
  let notifier: any;

  const teacherActor: ActorContext = {
    userId: '11111111-1111-1111-1111-111111111111',
    role: Role.TEACHER,
  };

  const adminActor: ActorContext = {
    userId: '99999999-9999-9999-9999-999999999999',
    role: Role.SUPER_ADMIN,
  };

  const mockRosterResponse: CatalogRosterResponse = {
    total: 2,
    students: [
      {
        studentId: 'student-1',
        admissionNumber: 'ADM001',
        name: 'Student One',
        subGroup: SubGroup.G1,
      },
      {
        studentId: 'student-2',
        admissionNumber: 'ADM002',
        name: 'Student Two',
        subGroup: SubGroup.G2,
      },
    ],
  };

  const baseLecture = {
    id: 'lec-100',
    batchId: 'batch-1',
    batchCode: 'CS101',
    batchGroup: 'GROUP_1',
    subGroupKey: 'ALL',
    subGroup: null,
    lectureDate: new Date('2026-10-21T00:00:00.000Z'),
    periodNumber: 1,
    durationPeriods: 1,
    startsAt: new Date('2026-10-21T03:30:00.000Z'),
    endsAt: new Date('2026-10-21T04:20:00.000Z'),
    subjectId: 'sub-1',
    subjectCode: 'CS101',
    subjectName: 'Computer Science',
    teacherId: teacherActor.userId,
    teacherName: 'Prof. Davis',
    room: '101',
    kind: SlotKind.LECTURE,
    status: LectureStatus.SCHEDULED,
    attendanceSession: null,
  };

  beforeEach(() => {
    prisma = {
      lecture: {
        findUnique: jest.fn(),
      },
      attendanceSession: {
        findUnique: jest.fn(),
        create: jest.fn().mockImplementation(async (args) => ({ id: 'session-1', ...args.data })),
        update: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
      attendanceRecord: {
        createMany: jest.fn(),
        upsert: jest.fn(),
      },
      attendanceEdit: {
        create: jest.fn(),
        findMany: jest.fn(),
      },
      $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(prisma)),
    };

    clock = {
      timezone: 'Asia/Kolkata',
      nowIst: jest.fn().mockReturnValue(
        DateTime.fromISO('2026-10-21T10:00:00.000', { zone: 'Asia/Kolkata' }),
      ),
      now: jest.fn().mockReturnValue(new Date('2026-10-21T04:30:00.000Z')),
    };

    policyService = {
      getPolicy: jest.fn().mockResolvedValue({
        id: 'default-policy',
        exemptExcludedFromTotal: true,
        leaveCountsAsPresent: false,
        minimumPercentage: 75,
        maxBackdateDays: 30,
      }),
    };

    auditService = {
      record: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    };

    userClient = {
      send: jest.fn().mockReturnValue(of(mockRosterResponse)),
    };

    notifier = {
      notifyAttendanceChanged: jest.fn().mockResolvedValue(undefined),
    };

    service = new AttendanceMarkingService(
      prisma as unknown as PrismaService,
      clock as unknown as ClockService,
      policyService as unknown as AttendancePolicyService,
      auditService as unknown as AuditService,
      userClient,
      notifier,
    );
  });

  describe('markTeacherAttendance', () => {
    it('marks attendance on lecture day and sets editableUntil to end of marked day IST', async () => {
      prisma.lecture.findUnique.mockResolvedValue(baseLecture);
      const createdSession = {
        id: 'session-1',
        lectureId: baseLecture.id,
        batchId: baseLecture.batchId,
        subGroupKey: 'ALL',
        lectureDate: baseLecture.lectureDate,
        subjectCode: 'CS101',
        subjectName: 'Computer Science',
        periodNumber: 1,
        markedByTeacherId: teacherActor.userId,
        firstMarkedAt: new Date('2026-10-21T04:30:00.000Z'),
        lastEditedAt: new Date('2026-10-21T04:30:00.000Z'),
        version: 1,
        records: [
          { id: 'rec-1', studentId: 'student-1', status: AttendanceRecordStatus.PRESENT },
          { id: 'rec-2', studentId: 'student-2', status: AttendanceRecordStatus.ABSENT },
        ],
      };
      prisma.attendanceSession.findUniqueOrThrow.mockResolvedValue(createdSession);

      const res = await service.markTeacherAttendance(teacherActor, {
        lectureId: baseLecture.id,
        records: [
          { studentId: 'student-1', status: AttendanceRecordStatus.PRESENT },
          { studentId: 'student-2', status: AttendanceRecordStatus.ABSENT },
        ],
      });

      expect(res.id).toBe('session-1');
      expect(res.version).toBe(1);
      expect(res.editableUntil).toBeDefined();
      expect(notifier.notifyAttendanceChanged).toHaveBeenCalledWith(baseLecture.id);
    });

    it('allows marking backdated lecture within maxBackdateDays limit', async () => {
      // Lecture was on 2026-10-15 (6 days ago, limit is 30)
      const pastLecture = {
        ...baseLecture,
        lectureDate: new Date('2026-10-15T00:00:00.000Z'),
      };
      prisma.lecture.findUnique.mockResolvedValue(pastLecture);
      prisma.attendanceSession.findUniqueOrThrow.mockResolvedValue({
        ...baseLecture,
        id: 'session-past',
        firstMarkedAt: new Date('2026-10-21T04:30:00.000Z'),
        lastEditedAt: new Date('2026-10-21T04:30:00.000Z'),
        records: [],
      });

      const res = await service.markTeacherAttendance(teacherActor, {
        lectureId: pastLecture.id,
        records: [
          { studentId: 'student-1', status: AttendanceRecordStatus.PRESENT },
          { studentId: 'student-2', status: AttendanceRecordStatus.PRESENT },
        ],
      });

      expect(res.id).toBe('session-past');
    });

    it('throws TOO_OLD when lecture is older than maxBackdateDays', async () => {
      // Lecture was 40 days ago (2026-09-01)
      const tooOldLecture = {
        ...baseLecture,
        lectureDate: new Date('2026-09-01T00:00:00.000Z'),
      };
      prisma.lecture.findUnique.mockResolvedValue(tooOldLecture);

      await expect(
        service.markTeacherAttendance(teacherActor, {
          lectureId: tooOldLecture.id,
          records: [
            { studentId: 'student-1', status: AttendanceRecordStatus.PRESENT },
            { studentId: 'student-2', status: AttendanceRecordStatus.PRESENT },
          ],
        }),
      ).rejects.toThrow(
        expect.objectContaining({
          error: expect.objectContaining({ code: ErrorCode.TOO_OLD }),
        }),
      );
    });

    it('throws FUTURE_DATE for future lectures', async () => {
      const futureLecture = {
        ...baseLecture,
        lectureDate: new Date('2026-10-25T00:00:00.000Z'),
      };
      prisma.lecture.findUnique.mockResolvedValue(futureLecture);

      await expect(
        service.markTeacherAttendance(teacherActor, {
          lectureId: futureLecture.id,
          records: [
            { studentId: 'student-1', status: AttendanceRecordStatus.PRESENT },
            { studentId: 'student-2', status: AttendanceRecordStatus.PRESENT },
          ],
        }),
      ).rejects.toThrow(
        expect.objectContaining({
          error: expect.objectContaining({ code: ErrorCode.FUTURE_DATE }),
        }),
      );
    });

    it('throws LECTURE_CANCELLED for cancelled lectures', async () => {
      prisma.lecture.findUnique.mockResolvedValue({
        ...baseLecture,
        status: LectureStatus.CANCELLED,
      });

      await expect(
        service.markTeacherAttendance(teacherActor, {
          lectureId: baseLecture.id,
          records: [
            { studentId: 'student-1', status: AttendanceRecordStatus.PRESENT },
            { studentId: 'student-2', status: AttendanceRecordStatus.PRESENT },
          ],
        }),
      ).rejects.toThrow(
        expect.objectContaining({
          error: expect.objectContaining({ code: ErrorCode.LECTURE_CANCELLED }),
        }),
      );
    });

    it('throws ALREADY_MARKED if session exists', async () => {
      prisma.lecture.findUnique.mockResolvedValue({
        ...baseLecture,
        attendanceSession: { id: 'existing-sess' },
      });

      await expect(
        service.markTeacherAttendance(teacherActor, {
          lectureId: baseLecture.id,
          records: [
            { studentId: 'student-1', status: AttendanceRecordStatus.PRESENT },
            { studentId: 'student-2', status: AttendanceRecordStatus.PRESENT },
          ],
        }),
      ).rejects.toThrow(
        expect.objectContaining({
          error: expect.objectContaining({ code: ErrorCode.ALREADY_MARKED }),
        }),
      );
    });

    it('throws ROSTER_MISMATCH when student is missing', async () => {
      prisma.lecture.findUnique.mockResolvedValue(baseLecture);

      await expect(
        service.markTeacherAttendance(teacherActor, {
          lectureId: baseLecture.id,
          records: [
            // student-2 is missing
            { studentId: 'student-1', status: AttendanceRecordStatus.PRESENT },
          ],
        }),
      ).rejects.toThrow(
        expect.objectContaining({
          error: expect.objectContaining({
            code: ErrorCode.ROSTER_MISMATCH,
            details: expect.objectContaining({
              missingStudentIds: ['student-2'],
            }),
          }),
        }),
      );
    });

    it('throws ROSTER_MISMATCH when unknown student is submitted', async () => {
      prisma.lecture.findUnique.mockResolvedValue(baseLecture);

      await expect(
        service.markTeacherAttendance(teacherActor, {
          lectureId: baseLecture.id,
          records: [
            { studentId: 'student-1', status: AttendanceRecordStatus.PRESENT },
            { studentId: 'student-2', status: AttendanceRecordStatus.PRESENT },
            { studentId: 'unknown-student', status: AttendanceRecordStatus.PRESENT },
          ],
        }),
      ).rejects.toThrow(
        expect.objectContaining({
          error: expect.objectContaining({
            code: ErrorCode.ROSTER_MISMATCH,
            details: expect.objectContaining({
              unknownStudentIds: ['unknown-student'],
            }),
          }),
        }),
      );
    });

    it('ignores notifier failure and still succeeds', async () => {
      prisma.lecture.findUnique.mockResolvedValue(baseLecture);
      prisma.attendanceSession.findUniqueOrThrow.mockResolvedValue({
        ...baseLecture,
        id: 'sess-notifier-fail',
        firstMarkedAt: new Date('2026-10-21T04:30:00.000Z'),
        lastEditedAt: new Date('2026-10-21T04:30:00.000Z'),
        records: [],
      });
      notifier.notifyAttendanceChanged.mockRejectedValue(new Error('Quiz service offline'));

      const res = await service.markTeacherAttendance(teacherActor, {
        lectureId: baseLecture.id,
        records: [
          { studentId: 'student-1', status: AttendanceRecordStatus.PRESENT },
          { studentId: 'student-2', status: AttendanceRecordStatus.PRESENT },
        ],
      });

      expect(res.id).toBe('sess-notifier-fail');
    });
  });

  describe('editTeacherAttendance', () => {
    const existingSession = {
      id: 'session-1',
      lectureId: baseLecture.id,
      batchId: baseLecture.batchId,
      subGroupKey: 'ALL',
      lectureDate: baseLecture.lectureDate,
      subjectCode: 'CS101',
      subjectName: 'Computer Science',
      periodNumber: 1,
      markedByTeacherId: teacherActor.userId,
      firstMarkedAt: new Date('2026-10-21T04:30:00.000Z'), // marked today at 10:00 IST
      lastEditedAt: new Date('2026-10-21T04:30:00.000Z'),
      version: 1,
      records: [
        { id: 'rec-1', studentId: 'student-1', status: AttendanceRecordStatus.PRESENT },
        { id: 'rec-2', studentId: 'student-2', status: AttendanceRecordStatus.ABSENT },
      ],
    };

    it('edits attendance within window and increments version', async () => {
      prisma.lecture.findUnique.mockResolvedValue({
        ...baseLecture,
        attendanceSession: existingSession,
      });

      prisma.attendanceSession.findUniqueOrThrow.mockResolvedValue({
        ...existingSession,
        version: 2,
        records: [
          { id: 'rec-1', studentId: 'student-1', status: AttendanceRecordStatus.ABSENT },
          { id: 'rec-2', studentId: 'student-2', status: AttendanceRecordStatus.PRESENT },
        ],
      });

      const res = await service.editTeacherAttendance(teacherActor, {
        lectureId: baseLecture.id,
        expectedVersion: 1,
        changes: [
          { studentId: 'student-1', status: AttendanceRecordStatus.ABSENT },
          { studentId: 'student-2', status: AttendanceRecordStatus.PRESENT },
        ],
      });

      expect(res.version).toBe(2);
      expect(prisma.attendanceEdit.create).toHaveBeenCalled();
      expect(prisma.attendanceRecord.upsert).toHaveBeenCalled();
      expect(notifier.notifyAttendanceChanged).toHaveBeenCalledWith(baseLecture.id);
    });

    it('throws ATTENDANCE_LOCKED when edit window has closed (past midnight IST of marking day)', async () => {
      // First marked on 2026-10-20
      const oldSession = {
        ...existingSession,
        firstMarkedAt: new Date('2026-10-20T04:30:00.000Z'),
      };
      prisma.lecture.findUnique.mockResolvedValue({
        ...baseLecture,
        attendanceSession: oldSession,
      });

      await expect(
        service.editTeacherAttendance(teacherActor, {
          lectureId: baseLecture.id,
          expectedVersion: 1,
          changes: [{ studentId: 'student-1', status: AttendanceRecordStatus.ABSENT }],
        }),
      ).rejects.toThrow(
        expect.objectContaining({
          error: expect.objectContaining({ code: ErrorCode.ATTENDANCE_LOCKED }),
        }),
      );
    });

    it('throws VERSION_MISMATCH on concurrency conflict', async () => {
      prisma.lecture.findUnique.mockResolvedValue({
        ...baseLecture,
        attendanceSession: existingSession, // version is 1
      });

      await expect(
        service.editTeacherAttendance(teacherActor, {
          lectureId: baseLecture.id,
          expectedVersion: 2, // mismatch!
          changes: [{ studentId: 'student-1', status: AttendanceRecordStatus.ABSENT }],
        }),
      ).rejects.toThrow(
        expect.objectContaining({
          error: expect.objectContaining({
            code: ErrorCode.VERSION_MISMATCH,
            details: expect.objectContaining({
              currentVersion: 1,
              expectedVersion: 2,
            }),
          }),
        }),
      );
    });
  });

  describe('Admin overrides', () => {
    it('admin mark override requires reason', async () => {
      await expect(
        service.markAdminAttendance(adminActor, {
          lectureId: baseLecture.id,
          records: [],
          reason: '', // empty!
        }),
      ).rejects.toThrow(
        expect.objectContaining({
          error: expect.objectContaining({ code: ErrorCode.VALIDATION_FAILED }),
        }),
      );
    });

    it('admin mark override succeeds on backdated lecture beyond limit and records audit', async () => {
      // Lecture was 60 days ago
      const oldLecture = {
        ...baseLecture,
        lectureDate: new Date('2026-08-01T00:00:00.000Z'),
      };
      prisma.lecture.findUnique.mockResolvedValue(oldLecture);
      prisma.attendanceSession.findUniqueOrThrow.mockResolvedValue({
        ...oldLecture,
        id: 'admin-sess-1',
        firstMarkedAt: new Date(),
        lastEditedAt: new Date(),
        version: 1,
        records: [],
      });

      const res = await service.markAdminAttendance(adminActor, {
        lectureId: oldLecture.id,
        records: [
          { studentId: 'student-1', status: AttendanceRecordStatus.PRESENT },
          { studentId: 'student-2', status: AttendanceRecordStatus.PRESENT },
        ],
        reason: 'Office records manual sync approved by Dean',
      });

      expect(res.id).toBe('admin-sess-1');
      expect(auditService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'ATTENDANCE_MARK_OVERRIDE',
        }),
        expect.anything(),
      );
    });

    it('admin edit override succeeds past lock window with mandatory reason and records audit', async () => {
      const lockedSession = {
        id: 'sess-locked',
        lectureId: baseLecture.id,
        batchId: baseLecture.batchId,
        subGroupKey: 'ALL',
        lectureDate: baseLecture.lectureDate,
        subjectCode: 'CS101',
        subjectName: 'Computer Science',
        periodNumber: 1,
        markedByTeacherId: teacherActor.userId,
        firstMarkedAt: new Date('2026-10-01T04:30:00.000Z'), // long ago
        lastEditedAt: new Date('2026-10-01T04:30:00.000Z'),
        version: 1,
        records: [
          { id: 'rec-1', studentId: 'student-1', status: AttendanceRecordStatus.ABSENT },
        ],
      };

      prisma.lecture.findUnique.mockResolvedValue({
        ...baseLecture,
        attendanceSession: lockedSession,
      });

      prisma.attendanceSession.findUniqueOrThrow.mockResolvedValue({
        ...lockedSession,
        version: 2,
        records: [
          { id: 'rec-1', studentId: 'student-1', status: AttendanceRecordStatus.PRESENT },
        ],
      });

      const res = await service.editAdminAttendance(adminActor, {
        lectureId: baseLecture.id,
        expectedVersion: 1,
        changes: [{ studentId: 'student-1', status: AttendanceRecordStatus.PRESENT }],
        reason: 'Medical certificate approved by HoD',
      });

      expect(res.version).toBe(2);
      expect(auditService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'ATTENDANCE_EDIT_OVERRIDE',
        }),
        expect.anything(),
      );
    });
  });

  describe('getAttendanceHistory', () => {
    it('returns sorted edit logs for an attendance session', async () => {
      const mockEdits = [
        {
          id: 'edit-1',
          sessionId: 'sess-1',
          studentId: 'student-1',
          oldStatus: AttendanceRecordStatus.ABSENT,
          newStatus: AttendanceRecordStatus.PRESENT,
          changedBy: adminActor.userId,
          changedByRole: Role.SUPER_ADMIN,
          reason: 'Medical certificate',
          changedAt: new Date('2026-10-21T06:00:00.000Z'),
        },
      ];

      prisma.attendanceSession.findUnique.mockResolvedValue({
        id: 'sess-1',
        edits: mockEdits,
      });

      const history = await service.getAttendanceHistory(adminActor, 'lec-100');
      expect(history).toHaveLength(1);
      expect(history[0].newStatus).toBe(AttendanceRecordStatus.PRESENT);
      expect(history[0].reason).toBe('Medical certificate');
    });
  });
});
