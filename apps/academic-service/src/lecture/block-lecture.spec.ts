import { RpcException } from '@nestjs/microservices';
import {
  BatchGroup,
  CancelReason,
  DaySettingsConfig,
  ErrorCode,
  LectureSource,
  LectureStatus,
  DEFAULT_DAY_SETTINGS,
  Role,
  SlotKind,
  calculatePeriodTimes,
} from '@xconnect/contracts';
import { LectureGenerationService } from './lecture-generation.service';
import { OverrideService } from '../override/override.service';
import { of } from 'rxjs';

describe('Task E2: Multi-period Slots (Blocks) Unit Tests', () => {
  const settings: DaySettingsConfig = {
    ...DEFAULT_DAY_SETTINGS,
    lecturesPerDay: 8,
    lectureMinutes: 50,
    lunchMinutes: 40,
    shortBreaks: [{ afterPeriod: 2, durationMinutes: 10 }],
    firstLectureStart: '08:50',
  };

  const actor = {
    userId: 'admin-1',
    roles: [Role.SUPER_ADMIN],
    role: Role.SUPER_ADMIN,
  };

  describe('1. Lecture Generation for Multi-Period Slot', () => {
    let genService: LectureGenerationService;
    let mockPrisma: any;
    let createdLectures: any[];

    beforeEach(() => {
      createdLectures = [];
      mockPrisma = {
        lecture: {
          findMany: jest.fn().mockResolvedValue([]),
          create: jest.fn().mockImplementation(({ data }) => {
            const row = { id: `lec-${createdLectures.length + 1}`, ...data };
            createdLectures.push(row);
            return Promise.resolve(row);
          }),
        },
        timetable: {
          update: jest.fn().mockResolvedValue({}),
        },
        $queryRaw: jest.fn().mockResolvedValue([]),
      };

      const mockDaySettingsService: any = {
        getSettingsConfig: jest.fn().mockResolvedValue(settings),
      };

      const mockClock: any = {
        timezone: 'Asia/Kolkata',
        todayIst: () => '2026-10-26',
        istTimeToUtcInstant: (dateStr: string, istTime: string) =>
          new Date(`${dateStr}T${istTime}:00.000Z`),
      };

      const mockAudit: any = { record: jest.fn().mockResolvedValue({}) };

      genService = new LectureGenerationService(
        mockPrisma,
        mockClock,
        mockAudit,
        mockDaySettingsService,
      );
    });

    it('expands a 2-period lab slot into 2 lectures sharing one blockId with blockIndex 1 and 2', async () => {
      const timetable = {
        id: 'tt-cse14',
        status: 'ACTIVE',
        batchId: 'batch-cse14',
        batchCode: 'CSE14',
        batchGroup: BatchGroup.GROUP_1,
        effectiveFrom: new Date('2026-10-26T00:00:00.000Z'),
        effectiveTo: new Date('2026-10-26T00:00:00.000Z'),
        lunchAfterPeriod: 4,
        slots: [
          {
            id: 'slot-lab-1',
            dayOfWeek: 1, // Monday
            periodNumber: 1,
            durationPeriods: 2,
            subGroupKey: 'G1',
            subjectId: 'sub-oops-lab',
            subjectCode: 'CS201L',
            subjectName: 'OOPS Lab',
            teacherId: 'teacher-sh',
            teacherName: 'Dr. Sharma',
            room: 'Lab 2',
            kind: SlotKind.LAB,
          },
        ],
      };

      const res = await genService.generateForTimetable(
        timetable,
        '2026-10-26',
        '2026-10-26',
      );

      expect(res.createdCount).toBe(2);
      expect(createdLectures).toHaveLength(2);

      const [lec1, lec2] = createdLectures;

      // Both must share the exact same non-null blockId
      expect(lec1.blockId).toBeDefined();
      expect(lec1.blockId).toBeTruthy();
      expect(lec2.blockId).toBe(lec1.blockId);

      // Block indexing
      expect(lec1.blockIndex).toBe(1);
      expect(lec1.blockSize).toBe(2);
      expect(lec1.periodNumber).toBe(1);
      expect(lec1.durationPeriods).toBe(1);

      expect(lec2.blockIndex).toBe(2);
      expect(lec2.blockSize).toBe(2);
      expect(lec2.periodNumber).toBe(2);
      expect(lec2.durationPeriods).toBe(1);

      // Distinct times: Period 1: 08:50 - 09:40; Period 2: 09:40 - 10:30
      const p1Times = calculatePeriodTimes(1, settings, 4);
      const p2Times = calculatePeriodTimes(2, settings, 4);
      expect(p1Times.startTime).toBe('08:50');
      expect(p1Times.endTime).toBe('09:40');
      expect(p2Times.startTime).toBe('09:40');
      expect(p2Times.endTime).toBe('10:30');
    });
  });

  describe('2. Override Integrity on Multi-Period Blocks', () => {
    let overrideService: OverrideService;
    let mockPrisma: any;
    let blockLec1: any;
    let blockLec2: any;
    let mockAttendanceChecker: any;

    beforeEach(() => {
      const blockId = 'block-uuid-123';
      blockLec1 = {
        id: 'lec-1',
        blockId,
        blockIndex: 1,
        blockSize: 2,
        batchId: 'batch-cse14',
        batchCode: 'CSE14',
        batchGroup: BatchGroup.GROUP_1,
        subGroupKey: 'G1',
        lectureDate: new Date('2026-10-26T00:00:00.000Z'),
        periodNumber: 1,
        durationPeriods: 1,
        startsAt: new Date('2026-10-26T08:50:00.000Z'),
        endsAt: new Date('2026-10-26T09:40:00.000Z'),
        subjectId: 'sub-1',
        subjectCode: 'CS201L',
        subjectName: 'OOPS Lab',
        teacherId: 'teacher-1',
        teacherName: 'Dr. Sharma',
        room: 'Lab 2',
        kind: SlotKind.LAB,
        status: LectureStatus.SCHEDULED,
        source: LectureSource.TEMPLATE,
        version: 1,
      };

      blockLec2 = {
        ...blockLec1,
        id: 'lec-2',
        blockIndex: 2,
        periodNumber: 2,
        startsAt: new Date('2026-10-26T09:40:00.000Z'),
        endsAt: new Date('2026-10-26T10:30:00.000Z'),
      };

      mockAttendanceChecker = {
        hasAttendanceSession: jest.fn().mockResolvedValue(false),
        hasAnyAttendanceSession: jest.fn().mockResolvedValue(new Set()),
      };

      mockPrisma = {
        lecture: {
          findUnique: jest.fn().mockImplementation(({ where }) => {
            if (where.id === 'lec-1') return Promise.resolve(blockLec1);
            if (where.id === 'lec-2') return Promise.resolve(blockLec2);
            return Promise.resolve(null);
          }),
          findFirst: jest.fn().mockResolvedValue(null),
          findMany: jest.fn().mockImplementation(({ where }) => {
            if (where.blockId === blockId) return Promise.resolve([blockLec1, blockLec2]);
            return Promise.resolve([]);
          }),
          update: jest.fn().mockImplementation(({ where, data }) => {
            const base = where.id === 'lec-1' ? blockLec1 : blockLec2;
            return Promise.resolve({ ...base, ...data });
          }),
          updateMany: jest.fn().mockResolvedValue({ count: 2 }),
        },
        timetable: {
          findFirst: jest.fn().mockResolvedValue({ lunchAfterPeriod: 4 }),
        },
        $transaction: jest.fn((callback) => callback(mockPrisma)),
      };

      const mockDaySettingsService: any = {
        getSettingsConfig: jest.fn().mockResolvedValue(settings),
      };

      const mockClock: any = {
        timezone: 'Asia/Kolkata',
        todayIst: () => '2026-10-26',
        istTimeToUtcInstant: (dateStr: string, istTime: string) =>
          new Date(`${dateStr}T${istTime}:00.000Z`),
      };

      const mockAudit: any = { record: jest.fn().mockResolvedValue({}) };
      const mockUserClient: any = {
        send: jest.fn().mockReturnValue(of({ teachers: [{ id: 'teacher-2', name: 'Dr. Roy' }] })),
      };

      const mockLectureService: any = {
        mapLectureResponse: (l: any) => ({
          id: l.id,
          periodNumber: l.periodNumber,
          blockId: l.blockId,
          blockIndex: l.blockIndex,
          blockSize: l.blockSize,
          status: l.status,
        }),
      };

      overrideService = new OverrideService(
        mockPrisma,
        mockAudit,
        mockClock,
        mockDaySettingsService,
        mockLectureService,
        {} as any,
        mockUserClient,
        mockAttendanceChecker,
      );
    });

    it('refuses to move a non-first period of a block (moving half of a block)', async () => {
      await expect(
        overrideService.moveLecture({
          actor,
          lectureId: 'lec-2', // blockIndex = 2
          targetPeriodNumber: 5,
        }),
      ).rejects.toThrow(RpcException);

      try {
        await overrideService.moveLecture({
          actor,
          lectureId: 'lec-2',
          targetPeriodNumber: 5,
        });
      } catch (err: any) {
        expect(err.error.code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.error.message).toContain('blocks must be moved together');
      }
    });

    it('refuses to move a block across a short break boundary (P2 has break after it)', async () => {
      // Period 2 has a short break after it; a 2-period slot starting at period 2 would span P2 and P3 across the break!
      await expect(
        overrideService.moveLecture({
          actor,
          lectureId: 'lec-1', // blockIndex = 1, size = 2
          targetPeriodNumber: 2, // Would cover P2 and P3 (spans short break after P2)
        }),
      ).rejects.toThrow(RpcException);

      try {
        await overrideService.moveLecture({
          actor,
          lectureId: 'lec-1',
          targetPeriodNumber: 2,
        });
      } catch (err: any) {
        expect(err.error.code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.error.message).toContain('short break');
      }
    });

    it('refuses to move a block across the lunch break (P4 has lunch after it)', async () => {
      // Period 4 has lunch after it; a 2-period slot starting at P4 would span P4 and P5 across lunch!
      await expect(
        overrideService.moveLecture({
          actor,
          lectureId: 'lec-1',
          targetPeriodNumber: 4,
        }),
      ).rejects.toThrow(RpcException);

      try {
        await overrideService.moveLecture({
          actor,
          lectureId: 'lec-1',
          targetPeriodNumber: 4,
        });
      } catch (err: any) {
        expect(err.error.code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.error.message).toContain('lunch break');
      }
    });

    it('cancels all lectures of the block together when cancelLecture is called on any sibling', async () => {
      await overrideService.cancelLecture({
        actor,
        lectureId: 'lec-1',
        reason: 'Lab equipment maintenance',
      });

      expect(mockPrisma.lecture.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['lec-1', 'lec-2'] } },
        data: expect.objectContaining({
          status: LectureStatus.CANCELLED,
          cancelReason: CancelReason.ADMIN,
        }),
      });
    });
  });
});
