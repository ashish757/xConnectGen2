import { RpcException } from '@nestjs/microservices';
import { of } from 'rxjs';
import { DateTime } from 'luxon';
import {
  ActorContext,
  AttendanceRecordStatus,
  AttendanceState,
  CatalogRosterResponse,
  ErrorCode,
  SlotKind,
  LectureStatus,
  Role,
  SubGroup,
} from '@xconnect/contracts';
import { TeacherLectureService } from './teacher-lecture.service';
import { TeacherLectureController } from './teacher-lecture.controller';
import { PrismaService } from '../prisma/prisma.service';
import { ClockService } from '../clock/clock.service';
import { AttendancePolicyService } from './attendance-policy.service';

describe('TeacherLectureService & Controller (A10)', () => {
  let service: TeacherLectureService;
  let controller: TeacherLectureController;
  let prisma: any;
  let clock: any;
  let policyService: any;
  let userClient: any;

  const teacherActor: ActorContext = {
    userId: '11111111-1111-1111-1111-111111111111',
    role: Role.TEACHER,
  };

  const otherTeacherActor: ActorContext = {
    userId: '22222222-2222-2222-2222-222222222222',
    role: Role.TEACHER,
  };

  const mockRosterResponse: CatalogRosterResponse = {
    total: 3,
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
      {
        studentId: 'student-3',
        admissionNumber: 'ADM003',
        name: 'Student Three',
        subGroup: null as any,
      },
    ],
  };

  beforeEach(() => {
    prisma = {
      lecture: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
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

    userClient = {
      send: jest.fn().mockReturnValue(of(mockRosterResponse)),
    };

    service = new TeacherLectureService(
      prisma as unknown as PrismaService,
      clock as unknown as ClockService,
      policyService as unknown as AttendancePolicyService,
      userClient,
    );

    const mockMarkingService = {} as any;
    controller = new TeacherLectureController(service, mockMarkingService);
  });

  describe('getLecturesToday', () => {
    it('returns today lectures in time order with correct attendance state', async () => {
      const mockLectures = [
        {
          id: 'lec-1',
          batchId: 'batch-1',
          batchCode: 'CS101',
          batchGroup: 'GROUP_A',
          subGroupKey: 'ALL',
          subGroup: null,
          lectureDate: new Date('2026-10-21T00:00:00.000Z'),
          periodNumber: 1,
          durationPeriods: 1,
          startsAt: new Date('2026-10-21T09:00:00.000Z'),
          endsAt: new Date('2026-10-21T09:50:00.000Z'),
          subjectId: 'sub-1',
          subjectCode: 'CS101',
          subjectName: 'Computer Science',
          teacherId: teacherActor.userId,
          teacherName: 'Prof. Davis',
          room: '101',
          kind: SlotKind.LECTURE,
          status: LectureStatus.SCHEDULED,
          cancelReason: null,
          attendanceSession: null,
        },
      ];
      prisma.lecture.findMany.mockResolvedValue(mockLectures);

      const result = await service.getLecturesToday(teacherActor);
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('lec-1');
      expect(result[0].attendanceState).toBe(AttendanceState.UNMARKED);
      expect(result[0].editableUntil).toBeNull();
      expect(prisma.lecture.findMany).toHaveBeenCalledWith({
        where: {
          teacherId: teacherActor.userId,
          lectureDate: new Date('2026-10-21T00:00:00.000Z'),
          status: { not: LectureStatus.CANCELLED },
        },
        include: { attendanceSession: true },
        orderBy: [{ periodNumber: 'asc' }],
      });
    });
  });

  describe('getLecturesPending', () => {
    it('returns past scheduled lectures without session within backdating window', async () => {
      const mockLectures = [
        {
          id: 'lec-old',
          batchId: 'batch-1',
          batchCode: 'CS101',
          batchGroup: 'GROUP_A',
          subGroupKey: 'ALL',
          subGroup: null,
          lectureDate: new Date('2026-10-15T00:00:00.000Z'),
          periodNumber: 2,
          durationPeriods: 1,
          startsAt: new Date('2026-10-15T10:00:00.000Z'),
          endsAt: new Date('2026-10-15T10:50:00.000Z'),
          subjectId: 'sub-1',
          subjectCode: 'CS101',
          subjectName: 'Computer Science',
          teacherId: teacherActor.userId,
          teacherName: 'Prof. Davis',
          room: '101',
          kind: SlotKind.LECTURE,
          status: LectureStatus.SCHEDULED,
          cancelReason: null,
          attendanceSession: null,
        },
      ];
      prisma.lecture.findMany.mockResolvedValue(mockLectures);

      const result = await service.getLecturesPending(teacherActor);
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('lec-old');
      expect(result[0].attendanceState).toBe(AttendanceState.UNMARKED);
      expect(prisma.lecture.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            teacherId: teacherActor.userId,
            status: LectureStatus.SCHEDULED,
            attendanceSession: null,
          }),
        }),
      );
    });
  });

  describe('getLecturesRange', () => {
    it('validates date format and range bounds', async () => {
      await expect(
        service.getLecturesRange(teacherActor, {
          fromDate: 'invalid-date',
          toDate: '2026-10-21',
        }),
      ).rejects.toThrow(RpcException);

      await expect(
        service.getLecturesRange(teacherActor, {
          fromDate: '2026-10-25',
          toDate: '2026-10-21',
        }),
      ).rejects.toThrow(RpcException);

      await expect(
        service.getLecturesRange(teacherActor, {
          fromDate: '2026-09-01',
          toDate: '2026-10-21',
        }),
      ).rejects.toThrow(RpcException);
    });

    it('returns lectures within valid range', async () => {
      prisma.lecture.findMany.mockResolvedValue([]);
      const result = await service.getLecturesRange(teacherActor, {
        fromDate: '2026-10-10',
        toDate: '2026-10-20',
      });
      expect(result).toEqual([]);
      expect(prisma.lecture.findMany).toHaveBeenCalled();
    });
  });

  describe('getLectureRoster & State Computation', () => {
    const baseLecture = {
      id: 'lec-100',
      batchId: 'batch-1',
      batchCode: 'CS101',
      batchGroup: 'GROUP_A',
      subGroupKey: 'ALL',
      subGroup: null,
      lectureDate: new Date('2026-10-21T00:00:00.000Z'),
      periodNumber: 1,
      durationPeriods: 1,
      startsAt: new Date('2026-10-21T09:00:00.000Z'),
      endsAt: new Date('2026-10-21T09:50:00.000Z'),
      subjectId: 'sub-1',
      subjectCode: 'CS101',
      subjectName: 'Computer Science',
      teacherId: teacherActor.userId,
      teacherName: 'Prof. Davis',
      room: '101',
      kind: SlotKind.LECTURE,
      status: LectureStatus.SCHEDULED,
      cancelReason: null,
      attendanceSession: null,
    };

    it('throws NOT_FOUND if lecture does not exist', async () => {
      prisma.lecture.findUnique.mockResolvedValue(null);
      await expect(
        service.getLectureRoster(teacherActor, 'non-existent'),
      ).rejects.toThrow(RpcException);
    });

    it('throws NOT_FOUND if lecture belongs to another teacher', async () => {
      prisma.lecture.findUnique.mockResolvedValue(baseLecture);
      await expect(
        service.getLectureRoster(otherTeacherActor, baseLecture.id),
      ).rejects.toThrow(
        expect.objectContaining({
          error: expect.objectContaining({
            code: ErrorCode.NOT_FOUND,
          }),
        }),
      );
    });

    it('throws LECTURE_CANCELLED if lecture is cancelled', async () => {
      prisma.lecture.findUnique.mockResolvedValue({
        ...baseLecture,
        status: LectureStatus.CANCELLED,
        cancelReason: 'Teacher on leave',
      });
      await expect(
        service.getLectureRoster(teacherActor, baseLecture.id),
      ).rejects.toThrow(
        expect.objectContaining({
          error: expect.objectContaining({
            code: ErrorCode.LECTURE_CANCELLED,
          }),
        }),
      );
    });

    it('throws FUTURE_DATE if lecture is in the future', async () => {
      prisma.lecture.findUnique.mockResolvedValue({
        ...baseLecture,
        lectureDate: new Date('2026-10-25T00:00:00.000Z'),
      });
      await expect(
        service.getLectureRoster(teacherActor, baseLecture.id),
      ).rejects.toThrow(
        expect.objectContaining({
          error: expect.objectContaining({
            code: ErrorCode.FUTURE_DATE,
          }),
        }),
      );
    });

    it('returns all students for whole-batch lecture (subGroupKey ALL)', async () => {
      prisma.lecture.findUnique.mockResolvedValue(baseLecture);
      const res = await service.getLectureRoster(teacherActor, baseLecture.id);

      expect(res.roster).toHaveLength(3);
      expect(res.unassignedStudentsWarningCount).toBe(0);
      expect(res.session).toBeNull();
      expect(res.lecture.attendanceState).toBe(AttendanceState.UNMARKED);
    });

    it('filters students for G1 lab and counts unassigned students', async () => {
      prisma.lecture.findUnique.mockResolvedValue({
        ...baseLecture,
        subGroupKey: 'G1',
        subGroup: SubGroup.G1,
        kind: SlotKind.LAB,
      });

      const res = await service.getLectureRoster(teacherActor, baseLecture.id);

      // Only student-1 is in GROUP_1
      expect(res.roster).toHaveLength(1);
      expect(res.roster[0].id).toBe('student-1');
      // student-3 has no subGroup -> warning count = 1
      expect(res.unassignedStudentsWarningCount).toBe(1);
    });

    it('returns MARKED_EDITABLE with editableUntil when marked today before midnight IST', async () => {
      // First marked at 2026-10-21T05:00:00.000Z (which is 10:30 IST today)
      const session = {
        id: 'sess-1',
        version: 1,
        firstMarkedAt: new Date('2026-10-21T05:00:00.000Z'),
        lastEditedAt: new Date('2026-10-21T05:00:00.000Z'),
        records: [
          { studentId: 'student-1', status: AttendanceRecordStatus.PRESENT },
          { studentId: 'student-2', status: AttendanceRecordStatus.ABSENT },
          { studentId: 'student-3', status: AttendanceRecordStatus.PRESENT },
        ],
      };

      prisma.lecture.findUnique.mockResolvedValue({
        ...baseLecture,
        attendanceSession: session,
      });

      const res = await service.getLectureRoster(teacherActor, baseLecture.id);
      expect(res.session).toBeDefined();
      expect(res.session?.version).toBe(1);
      expect(res.session?.editableUntil).toBeDefined();
      expect(res.lecture.attendanceState).toBe(AttendanceState.MARKED_EDITABLE);
      expect(res.roster[0].status).toBe(AttendanceRecordStatus.PRESENT);
      expect(res.roster[1].status).toBe(AttendanceRecordStatus.ABSENT);
    });

    it('returns LOCKED when marked on an earlier day (past midnight IST of marking day)', async () => {
      // First marked yesterday 2026-10-20T10:00:00.000Z
      const session = {
        id: 'sess-1',
        version: 1,
        firstMarkedAt: new Date('2026-10-20T10:00:00.000Z'),
        lastEditedAt: new Date('2026-10-20T10:00:00.000Z'),
        records: [],
      };

      prisma.lecture.findUnique.mockResolvedValue({
        ...baseLecture,
        attendanceSession: session,
      });

      const res = await service.getLectureRoster(teacherActor, baseLecture.id);
      expect(res.session).toBeDefined();
      expect(res.session?.editableUntil).toBeNull();
      expect(res.lecture.attendanceState).toBe(AttendanceState.LOCKED);
    });
  });

  describe('TeacherLectureController delegation', () => {
    it('delegates getLecturesToday', async () => {
      const spy = jest.spyOn(service, 'getLecturesToday').mockResolvedValue([]);
      await controller.getLecturesToday(teacherActor);
      expect(spy).toHaveBeenCalledWith(teacherActor);
    });

    it('delegates getLecturesPending', async () => {
      const spy = jest.spyOn(service, 'getLecturesPending').mockResolvedValue([]);
      await controller.getLecturesPending(teacherActor);
      expect(spy).toHaveBeenCalledWith(teacherActor);
    });

    it('delegates getLecturesRange', async () => {
      const dto = { fromDate: '2026-10-01', toDate: '2026-10-10' };
      const spy = jest.spyOn(service, 'getLecturesRange').mockResolvedValue([]);
      await controller.getLecturesRange(dto, teacherActor);
      expect(spy).toHaveBeenCalledWith(teacherActor, dto);
    });

    it('delegates getLectureRoster with lectureId', async () => {
      const spy = jest.spyOn(service, 'getLectureRoster').mockResolvedValue({} as any);
      await controller.getLectureRoster({ lectureId: 'lec-1' }, teacherActor);
      expect(spy).toHaveBeenCalledWith(teacherActor, 'lec-1');
    });

    it('delegates getLectureRoster with id', async () => {
      const spy = jest.spyOn(service, 'getLectureRoster').mockResolvedValue({} as any);
      await controller.getLectureRoster({ id: 'lec-2' }, teacherActor);
      expect(spy).toHaveBeenCalledWith(teacherActor, 'lec-2');
    });

    it('throws VALIDATION_FAILED when lectureId and id are missing', async () => {
      await expect(
        controller.getLectureRoster({} as any, teacherActor),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('getStatusForStudent and getStatusesForLecture (Task A15)', () => {
    it('throws LECTURE_NOT_FOUND when lecture is missing', async () => {
      prisma.lecture.findUnique.mockResolvedValue(null);

      await expect(
        service.getStatusForStudent('missing-lec', 'student-1'),
      ).rejects.toThrow(RpcException);

      await expect(
        service.getStatusesForLecture('missing-lec'),
      ).rejects.toThrow(RpcException);
    });

    it('returns UNMARKED status and UNMARKED sessionState when lecture has no session', async () => {
      prisma.lecture.findUnique.mockResolvedValue({
        id: 'lec-1',
        attendanceSession: null,
      });

      const res = await service.getStatusForStudent('lec-1', 'student-1');
      expect(res.status).toBe('UNMARKED');
      expect(res.sessionState).toBe('UNMARKED');

      const allRes = await service.getStatusesForLecture('lec-1');
      expect(allRes.sessionState).toBe('UNMARKED');
      expect(allRes.statuses).toEqual({});
    });

    it('returns student status and MARKED sessionState when within edit window', async () => {
      const nowIST = DateTime.fromISO('2026-10-21T14:00:00', { zone: 'Asia/Kolkata' });
      clock.nowIst.mockReturnValue(nowIST);

      prisma.lecture.findUnique.mockResolvedValue({
        id: 'lec-1',
        attendanceSession: {
          id: 'sess-1',
          firstMarkedAt: new Date('2026-10-21T06:00:00.000Z'),
          records: [
            { studentId: 'student-1', status: 'PRESENT' },
            { studentId: 'student-2', status: 'ABSENT' },
          ],
        },
      });

      const res = await service.getStatusForStudent('lec-1', 'student-1');
      expect(res.status).toBe('PRESENT');
      expect(res.sessionState).toBe('MARKED');

      const allRes = await service.getStatusesForLecture('lec-1');
      expect(allRes.sessionState).toBe('MARKED');
      expect(allRes.statuses).toEqual({
        'student-1': 'PRESENT',
        'student-2': 'ABSENT',
      });
    });

    it('returns FINAL sessionState when past midnight IST of marking day', async () => {
      const nowIST = DateTime.fromISO('2026-10-22T08:00:00', { zone: 'Asia/Kolkata' });
      clock.nowIst.mockReturnValue(nowIST);

      prisma.lecture.findUnique.mockResolvedValue({
        id: 'lec-1',
        attendanceSession: {
          id: 'sess-1',
          firstMarkedAt: new Date('2026-10-21T06:00:00.000Z'), // marked yesterday
          records: [
            { studentId: 'student-1', status: 'ABSENT' },
          ],
        },
      });

      const res = await service.getStatusForStudent('lec-1', 'student-1');
      expect(res.status).toBe('ABSENT');
      expect(res.sessionState).toBe('FINAL');

      const allRes = await service.getStatusesForLecture('lec-1');
      expect(allRes.sessionState).toBe('FINAL');
      expect(allRes.statuses['student-1']).toBe('ABSENT');
    });
  });
});
