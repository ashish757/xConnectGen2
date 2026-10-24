import { of } from 'rxjs';
import { RpcException } from '@nestjs/microservices';
import {
  BatchGroup,
  CancelReason,
  DEFAULT_DAY_SETTINGS,
  ErrorCode,
  LectureSource,
  LectureStatus,
  Role,
  SlotKind,
} from '@xconnect/contracts';
import { OverrideService } from './override.service';

describe('OverrideService', () => {
  let service: OverrideService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockClock: any;
  let mockDaySettingsService: any;
  let mockLectureService: any;
  let mockLectureGenService: any;
  let mockUserClient: any;
  let mockAttendanceChecker: any;

  const actor = {
    userId: '11111111-1111-4111-8111-111111111111',
    role: Role.SUPER_ADMIN,
  };

  const sampleLecture = {
    id: 'lec-1',
    batchId: 'batch-1',
    batchCode: 'ME202',
    batchGroup: BatchGroup.GROUP_1,
    subGroupKey: 'ALL',
    subGroup: null,
    lectureDate: new Date('2026-10-21T00:00:00.000Z'),
    periodNumber: 1,
    durationPeriods: 1,
    startsAt: new Date('2026-10-21T03:20:00.000Z'),
    endsAt: new Date('2026-10-21T04:10:00.000Z'),
    subjectId: 'sub-1',
    subjectCode: 'ME101',
    subjectName: 'Thermodynamics',
    teacherId: 'teacher-1',
    teacherName: 'Prof. Davis',
    room: 'Room 301',
    kind: SlotKind.LECTURE,
    status: LectureStatus.SCHEDULED,
    cancelReason: null,
    source: LectureSource.TEMPLATE,
    timetableId: 'tt-1',
    slotId: 'slot-1',
    version: 1,
    createdAt: new Date('2026-10-20T00:00:00.000Z'),
    updatedAt: new Date('2026-10-20T00:00:00.000Z'),
  };

  const sampleLecture2 = {
    ...sampleLecture,
    id: 'lec-2',
    periodNumber: 2,
    startsAt: new Date('2026-10-21T04:10:00.000Z'),
    endsAt: new Date('2026-10-21T05:00:00.000Z'),
    teacherId: 'teacher-2',
    teacherName: 'Prof. Miller',
  };

  const mockPeriods = [
    { periodNumber: 1, startTime: '08:50', endTime: '09:40', lunchAfter: false },
    { periodNumber: 2, startTime: '09:40', endTime: '10:30', lunchAfter: false },
    { periodNumber: 3, startTime: '10:40', endTime: '11:30', lunchAfter: false },
    { periodNumber: 4, startTime: '11:30', endTime: '12:20', lunchAfter: true },
    { periodNumber: 5, startTime: '13:10', endTime: '14:00', lunchAfter: false },
    { periodNumber: 6, startTime: '14:00', endTime: '14:50', lunchAfter: false },
    { periodNumber: 7, startTime: '14:50', endTime: '15:40', lunchAfter: false },
    { periodNumber: 8, startTime: '15:40', endTime: '16:30', lunchAfter: false },
  ];

  beforeEach(() => {
    mockAudit = {
      record: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    };

    mockClock = {
      timezone: 'Asia/Kolkata',
      todayIst: jest.fn().mockReturnValue('2026-10-21'),
      istTimeToUtcInstant: jest.fn().mockImplementation((d, t) => {
        if (t === '08:50') return new Date(`${d}T03:20:00.000Z`);
        if (t === '09:40') return new Date(`${d}T04:10:00.000Z`);
        if (t === '10:30') return new Date(`${d}T05:00:00.000Z`);
        if (t === '10:40') return new Date(`${d}T05:10:00.000Z`);
        if (t === '11:30') return new Date(`${d}T06:00:00.000Z`);
        return new Date(`${d}T07:40:00.000Z`);
      }),
    };

    mockDaySettingsService = {
      getSettingsConfig: jest.fn().mockResolvedValue(DEFAULT_DAY_SETTINGS),
    };

    mockLectureService = {
      mapLectureResponse: jest.fn().mockImplementation((l) => ({
        ...l,
        lectureDate: l.lectureDate.toISOString().slice(0, 10),
        startsAt: l.startsAt.toISOString(),
        endsAt: l.endsAt.toISOString(),
        createdAt: l.createdAt.toISOString(),
        updatedAt: l.updatedAt.toISOString(),
      })),
    };

    mockLectureGenService = {
      generateForTimetable: jest.fn().mockResolvedValue({ createdCount: 4, skippedCount: 0 }),
    };

    mockUserClient = {
      send: jest.fn().mockImplementation((pattern) => {
        if (pattern === 'user.catalog.teachers.by-ids') {
          return of({ teachers: [{ id: 'teacher-2', name: 'Prof. Miller' }] });
        }
        if (pattern === 'user.catalog.batches.get') {
          return of({ id: 'batch-1', code: 'ME202', batchGroup: BatchGroup.GROUP_1 });
        }
        return of(null);
      }),
    };

    mockAttendanceChecker = {
      hasAttendanceSession: jest.fn().mockResolvedValue(false),
      hasAnyAttendanceSession: jest.fn().mockResolvedValue(new Set()),
    };

    mockPrisma = {
      lecture: {
        findUnique: jest.fn().mockResolvedValue(sampleLecture),
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }) => ({
          ...data,
          id: 'new-lec',
          version: 1,
          createdAt: new Date(),
          updatedAt: new Date(),
        })),
        update: jest.fn().mockImplementation(({ where, data }) => ({
          ...sampleLecture,
          ...data,
          version: (sampleLecture.version || 1) + 1,
        })),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      subject: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'sub-2',
          code: 'ME102',
          name: 'Fluid Mechanics',
        }),
      },
      timetable: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tt-1', lunchAfterPeriod: 4, slots: [] }),
      },
      $transaction: jest.fn((callback) => callback(mockPrisma)),
    };

    service = new OverrideService(
      mockPrisma,
      mockAudit,
      mockClock,
      mockDaySettingsService,
      mockLectureService,
      mockLectureGenService,
      mockUserClient,
      mockAttendanceChecker,
    );
  });

  describe('changeTeacher', () => {
    it('updates teacher, changes source to OVERRIDE and records audit', async () => {
      const res = await service.changeTeacher({
        actor,
        lectureId: 'lec-1',
        teacherId: 'teacher-2',
        reason: 'Sick leave substitution',
      });

      expect(res.teacherId).toBe('teacher-2');
      expect(mockPrisma.lecture.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'lec-1' },
          data: expect.objectContaining({
            teacherId: 'teacher-2',
            teacherName: 'Prof. Miller',
            source: LectureSource.OVERRIDE,
          }),
        }),
      );
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'LECTURE_TEACHER_CHANGED',
        }),
      );
    });

    it('rejects if new teacher has conflicting lecture at the same time', async () => {
      mockPrisma.lecture.findFirst.mockResolvedValue({
        id: 'conf-lec',
        startsAt: sampleLecture.startsAt,
        endsAt: sampleLecture.endsAt,
      });

      await expect(
        service.changeTeacher({
          actor,
          lectureId: 'lec-1',
          teacherId: 'teacher-2',
        }),
      ).rejects.toThrow(RpcException);
    });

    it('rejects if lecture is CANCELLED', async () => {
      mockPrisma.lecture.findUnique.mockResolvedValue({
        ...sampleLecture,
        status: LectureStatus.CANCELLED,
      });

      await expect(
        service.changeTeacher({
          actor,
          lectureId: 'lec-1',
          teacherId: 'teacher-2',
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('changeSubject', () => {
    it('updates subject and records audit', async () => {
      const res = await service.changeSubject({
        actor,
        lectureId: 'lec-1',
        subjectId: 'sub-2',
        reason: 'Syllabus alignment',
      });

      expect(res.subjectId).toBe('sub-2');
      expect(mockPrisma.lecture.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'lec-1' },
          data: expect.objectContaining({
            subjectId: 'sub-2',
            subjectCode: 'ME102',
            subjectName: 'Fluid Mechanics',
            source: LectureSource.OVERRIDE,
          }),
        }),
      );
    });
  });

  describe('swapLectures', () => {
    it('swaps periods between two lectures of the same batch', async () => {
      mockPrisma.lecture.findUnique
        .mockResolvedValueOnce(sampleLecture)
        .mockResolvedValueOnce(sampleLecture2);

      const res = await service.swapLectures({
        actor,
        lecture1Id: 'lec-1',
        lecture2Id: 'lec-2',
      });

      expect(res.lecture1).toBeDefined();
      expect(res.lecture2).toBeDefined();
      expect(mockPrisma.lecture.update).toHaveBeenCalledTimes(3); // temporary -1, then swap
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'LECTURES_SWAPPED',
        }),
      );
    });

    it('rejects swap if lectures are from different batches', async () => {
      mockPrisma.lecture.findUnique
        .mockResolvedValueOnce(sampleLecture)
        .mockResolvedValueOnce({ ...sampleLecture2, batchId: 'batch-other' });

      await expect(
        service.swapLectures({
          actor,
          lecture1Id: 'lec-1',
          lecture2Id: 'lec-2',
        }),
      ).rejects.toThrow(RpcException);
    });

    it('rejects swap if either lecture has marked attendance session', async () => {
      mockPrisma.lecture.findUnique
        .mockResolvedValueOnce(sampleLecture)
        .mockResolvedValueOnce(sampleLecture2);
      mockAttendanceChecker.hasAnyAttendanceSession.mockResolvedValue(new Set(['lec-1']));

      await expect(
        service.swapLectures({
          actor,
          lecture1Id: 'lec-1',
          lecture2Id: 'lec-2',
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('moveLecture', () => {
    it('moves lecture to free target period and recomputes times', async () => {
      const res = await service.moveLecture({
        actor,
        lectureId: 'lec-1',
        targetPeriodNumber: 3,
      });

      expect(res.periodNumber).toBe(3);
      expect(mockPrisma.lecture.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'lec-1' },
          data: expect.objectContaining({
            periodNumber: 3,
            startsAt: new Date('2026-10-21T05:10:00.000Z'),
            endsAt: new Date('2026-10-21T06:00:00.000Z'),
            source: LectureSource.OVERRIDE,
          }),
        }),
      );
    });

    it('rejects move if target period is already occupied', async () => {
      mockPrisma.lecture.findMany.mockResolvedValue([
        { id: 'lec-occupied', periodNumber: 3, subGroupKey: 'ALL' },
      ]);

      await expect(
        service.moveLecture({
          actor,
          lectureId: 'lec-1',
          targetPeriodNumber: 3,
        }),
      ).rejects.toThrow(RpcException);
    });

    it('rejects move if lecture has marked attendance session', async () => {
      mockAttendanceChecker.hasAttendanceSession.mockResolvedValue(true);

      await expect(
        service.moveLecture({
          actor,
          lectureId: 'lec-1',
          targetPeriodNumber: 3,
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('cancelLecture', () => {
    it('marks lecture CANCELLED with reason ADMIN', async () => {
      await service.cancelLecture({
        actor,
        lectureId: 'lec-1',
        reason: 'Guest speaker session',
      });

      expect(mockPrisma.lecture.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'lec-1' },
          data: expect.objectContaining({
            status: LectureStatus.CANCELLED,
            cancelReason: CancelReason.ADMIN,
            source: LectureSource.OVERRIDE,
          }),
        }),
      );
    });

    it('rejects cancellation if attendance session already exists', async () => {
      mockAttendanceChecker.hasAttendanceSession.mockResolvedValue(true);

      await expect(
        service.cancelLecture({
          actor,
          lectureId: 'lec-1',
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('addExtraLecture', () => {
    it('creates extra lecture with source EXTRA', async () => {
      const res = await service.addExtraLecture({
        actor,
        batchId: 'batch-1',
        lectureDate: '2026-10-21',
        periodNumber: 6,
        subjectId: 'sub-2',
        teacherId: 'teacher-2',
        kind: SlotKind.LECTURE,
      });

      expect(res.id).toBeDefined();
      expect(mockPrisma.lecture.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            source: LectureSource.EXTRA,
            status: LectureStatus.SCHEDULED,
            periodNumber: 6,
          }),
        }),
      );
    });

    it('rejects extra lecture if slot spans across lunch break', async () => {
      await expect(
        service.addExtraLecture({
          actor,
          batchId: 'batch-1',
          lectureDate: '2026-10-21',
          periodNumber: 4,
          durationPeriods: 2, // 4 and 5 span lunch in GROUP_1
          subjectId: 'sub-2',
          teacherId: 'teacher-2',
          kind: SlotKind.LAB,
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('revertDay', () => {
    it('deletes extras and regenerates template lectures from timetable', async () => {
      mockPrisma.lecture.findMany.mockResolvedValue([
        { ...sampleLecture, source: LectureSource.EXTRA },
      ]);

      const res = await service.revertDay({
        actor,
        batchId: 'batch-1',
        lectureDate: '2026-10-21',
      });

      expect(res.removedExtrasCount).toBe(1);
      expect(res.restoredLecturesCount).toBe(4);
      expect(mockPrisma.lecture.deleteMany).toHaveBeenCalled();
      expect(mockLectureGenService.generateForTimetable).toHaveBeenCalled();
    });

    it('rejects revert if any lecture on that date has marked attendance', async () => {
      mockPrisma.lecture.findMany.mockResolvedValue([sampleLecture]);
      mockAttendanceChecker.hasAnyAttendanceSession.mockResolvedValue(new Set(['lec-1']));

      await expect(
        service.revertDay({
          actor,
          batchId: 'batch-1',
          lectureDate: '2026-10-21',
        }),
      ).rejects.toThrow(RpcException);
    });
  });
});
