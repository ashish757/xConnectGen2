import {
  BatchGroup,
  CancelReason,
  DEFAULT_DAY_SETTINGS,
  LectureSource,
  LectureStatus,
  SlotKind,
  TimetableStatus,
} from '@xconnect/contracts';
import { ClockService } from '../clock/clock.service';
import { LectureGenerationService } from './lecture-generation.service';
import { IAttendanceSessionChecker } from './interfaces/attendance-session-checker.interface';
import { ICalendarDayChecker } from './interfaces/calendar-day-checker.interface';

describe('LectureGenerationService', () => {
  let service: LectureGenerationService;
  let prisma: any;
  let auditService: any;
  let clockService: ClockService;
  let daySettingsService: any;
  let attendanceChecker: IAttendanceSessionChecker;
  let calendarDayChecker: ICalendarDayChecker;

  const mockGroup1Periods = [
    { periodNumber: 1, startTime: '08:50', endTime: '09:40', lunchAfter: false },
    { periodNumber: 2, startTime: '09:40', endTime: '10:30', lunchAfter: false },
    { periodNumber: 3, startTime: '10:40', endTime: '11:30', lunchAfter: false },
    { periodNumber: 4, startTime: '11:30', endTime: '12:20', lunchAfter: true },
    { periodNumber: 5, startTime: '13:10', endTime: '14:00', lunchAfter: false },
    { periodNumber: 6, startTime: '14:00', endTime: '14:50', lunchAfter: false },
    { periodNumber: 7, startTime: '14:50', endTime: '15:40', lunchAfter: false },
    { periodNumber: 8, startTime: '15:40', endTime: '16:30', lunchAfter: false },
  ];

  const mockGroup2Periods = [
    { periodNumber: 1, startTime: '08:50', endTime: '09:40', lunchAfter: false },
    { periodNumber: 2, startTime: '09:40', endTime: '10:30', lunchAfter: false },
    { periodNumber: 3, startTime: '10:40', endTime: '11:30', lunchAfter: false },
    { periodNumber: 4, startTime: '11:30', endTime: '12:20', lunchAfter: false },
    { periodNumber: 5, startTime: '12:20', endTime: '13:10', lunchAfter: true },
    { periodNumber: 6, startTime: '14:00', endTime: '14:50', lunchAfter: false },
    { periodNumber: 7, startTime: '14:50', endTime: '15:40', lunchAfter: false },
    { periodNumber: 8, startTime: '15:40', endTime: '16:30', lunchAfter: false },
  ];

  beforeEach(() => {
    prisma = {
      bellSchedule: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          if (where.batchGroup === BatchGroup.GROUP_1) {
            return Promise.resolve({
              id: 'bs-1',
              batchGroup: BatchGroup.GROUP_1,
              periods: mockGroup1Periods,
            });
          }
          return Promise.resolve({
            id: 'bs-2',
            batchGroup: BatchGroup.GROUP_2,
            periods: mockGroup2Periods,
          });
        }),
      },
      lecture: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: 'lec-gen-' + Math.random(), ...data }),
        ),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: 'lec-updated', ...data }),
        ),
      },
      timetable: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
      },
    };

    auditService = {
      record: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    };

    clockService = new ClockService();

    attendanceChecker = {
      hasAttendanceSession: jest.fn().mockResolvedValue(false),
      hasAnyAttendanceSession: jest.fn().mockResolvedValue(new Set()),
    };

    calendarDayChecker = {
      getCalendarDayInfo: jest.fn().mockResolvedValue(null),
    };

    daySettingsService = {
      getSettingsConfig: jest.fn().mockResolvedValue(DEFAULT_DAY_SETTINGS),
    };

    service = new LectureGenerationService(
      prisma,
      clockService,
      auditService,
      daySettingsService,
      attendanceChecker,
      calendarDayChecker,
    );
  });

  describe('generateForTimetable: Idempotency & Weekend Skipping', () => {
    const mockTimetable = {
      id: 'tt-1',
      batchId: 'batch-1',
      batchCode: 'CSE-1',
      batchGroup: BatchGroup.GROUP_1,
      status: TimetableStatus.ACTIVE,
      effectiveFrom: new Date('2026-10-19T00:00:00.000Z'), // Monday
      effectiveTo: null,
      slots: [
        {
          id: 'slot-1',
          dayOfWeek: 1, // Monday
          periodNumber: 1,
          durationPeriods: 1,
          subjectId: 'sub-1',
          subjectCode: 'CS101',
          subjectName: 'Data Structures',
          teacherId: 'teacher-1',
          teacherName: 'Dr. Turing',
          kind: SlotKind.LECTURE,
          subGroupKey: 'ALL',
          subGroup: null,
        },
        {
          id: 'slot-2',
          dayOfWeek: 5, // Friday
          periodNumber: 2,
          durationPeriods: 1,
          subjectId: 'sub-2',
          subjectCode: 'CS102',
          subjectName: 'Algorithms',
          teacherId: 'teacher-2',
          teacherName: 'Prof. Knuth',
          kind: SlotKind.LECTURE,
          subGroupKey: 'ALL',
          subGroup: null,
        },
      ],
    };

    it('generates lectures for weekdays and skips Saturday and Sunday', async () => {
      // Range: Monday 2026-10-19 to Sunday 2026-10-25 (7 days, 5 weekdays, 2 weekend days)
      const res = await service.generateForTimetable(
        mockTimetable,
        '2026-10-19',
        '2026-10-25',
      );

      // Slot 1 is Mon (1 lec), Slot 2 is Fri (1 lec). Total created: 2.
      expect(res.createdCount).toBe(2);
      expect(res.skippedCount).toBe(0);

      // Verify no lectures were created on Saturday (2026-10-24) or Sunday (2026-10-25)
      const createCalls = prisma.lecture.create.mock.calls;
      expect(createCalls.length).toBe(2);

      const dates = createCalls.map((c: any) =>
        c[0].data.lectureDate.toISOString().slice(0, 10),
      );
      expect(dates).toContain('2026-10-19'); // Monday
      expect(dates).toContain('2026-10-23'); // Friday
      expect(dates).not.toContain('2026-10-24'); // Saturday
      expect(dates).not.toContain('2026-10-25'); // Sunday
    });

    it('is strictly idempotent: running twice creates 0 new lectures on second run', async () => {
      // First run: 2 lectures created
      await service.generateForTimetable(mockTimetable, '2026-10-19', '2026-10-25');

      // Simulate that the database now has those 2 lectures
      prisma.lecture.findMany.mockImplementation(({ where }: any) => {
        const dateStr = where.lectureDate.toISOString().slice(0, 10);
        if (dateStr === '2026-10-19') {
          return Promise.resolve([
            { id: 'lec-1', periodNumber: 1, subGroupKey: 'ALL' },
          ]);
        }
        if (dateStr === '2026-10-23') {
          return Promise.resolve([
            { id: 'lec-2', periodNumber: 2, subGroupKey: 'ALL' },
          ]);
        }
        return Promise.resolve([]);
      });

      // Second run over the exact same range
      const res2 = await service.generateForTimetable(
        mockTimetable,
        '2026-10-19',
        '2026-10-25',
      );

      expect(res2.createdCount).toBe(0);
      expect(res2.skippedCount).toBe(2);
    });
  });

  describe('IST to UTC Instant Conversion and Group 1 vs Group 2 Differences', () => {
    it('correctly converts IST period times to UTC instants', async () => {
      // Period 1 is 08:50 - 09:40 IST
      // 08:50 IST minus 05:30 = 03:20 UTC
      // 09:40 IST minus 05:30 = 04:10 UTC
      const timetable = {
        id: 'tt-1',
        batchId: 'batch-1',
        batchCode: 'CSE-1',
        batchGroup: BatchGroup.GROUP_1,
        status: TimetableStatus.ACTIVE,
        effectiveFrom: new Date('2026-10-21T00:00:00.000Z'),
        effectiveTo: null,
        slots: [
          {
            id: 'slot-1',
            dayOfWeek: 3, // Wednesday 2026-10-21
            periodNumber: 1,
            durationPeriods: 1,
            subjectId: 'sub-1',
            subjectCode: 'CS101',
            subjectName: 'Intro',
            teacherId: 't-1',
            teacherName: 'Prof. Turing',
            kind: SlotKind.LECTURE,
            subGroupKey: 'ALL',
            subGroup: null,
          },
        ],
      };

      await service.generateForTimetable(timetable, '2026-10-21', '2026-10-21');

      const created = prisma.lecture.create.mock.calls[0][0].data;
      expect(created.startsAt.toISOString()).toBe('2026-10-21T03:20:00.000Z');
      expect(created.endsAt.toISOString()).toBe('2026-10-21T04:10:00.000Z');
    });

    it('computes distinct UTC instants for Period 5 between Group 1 and Group 2', async () => {
      // Group 1: P5 is 13:10 - 14:00 IST -> 07:40 - 08:30 UTC
      const ttG1 = {
        id: 'tt-g1',
        batchId: 'b-1',
        batchCode: 'G1-Batch',
        batchGroup: BatchGroup.GROUP_1,
        lunchAfterPeriod: 4,
        status: TimetableStatus.ACTIVE,
        effectiveFrom: new Date('2026-10-21T00:00:00.000Z'),
        effectiveTo: null,
        slots: [
          {
            id: 's-1',
            dayOfWeek: 3,
            periodNumber: 5,
            durationPeriods: 1,
            subjectId: 'sub-1',
            subjectCode: 'CS101',
            subjectName: 'Intro',
            teacherId: 't-1',
            teacherName: 'Prof. Turing',
            kind: SlotKind.LECTURE,
            subGroupKey: 'ALL',
          },
        ],
      };

      // Group 2: P5 is 12:20 - 13:10 IST -> 06:50 - 07:40 UTC
      const ttG2 = {
        id: 'tt-g2',
        batchId: 'b-2',
        batchCode: 'G2-Batch',
        batchGroup: BatchGroup.GROUP_2,
        lunchAfterPeriod: 5,
        status: TimetableStatus.ACTIVE,
        effectiveFrom: new Date('2026-10-21T00:00:00.000Z'),
        effectiveTo: null,
        slots: [
          {
            id: 's-2',
            dayOfWeek: 3,
            periodNumber: 5,
            durationPeriods: 1,
            subjectId: 'sub-2',
            subjectCode: 'ME101',
            subjectName: 'Thermo',
            teacherId: 't-1',
            teacherName: 'Prof. Turing',
            kind: SlotKind.LECTURE,
            subGroupKey: 'ALL',
          },
        ],
      };

      await service.generateForTimetable(ttG1, '2026-10-21', '2026-10-21');
      await service.generateForTimetable(ttG2, '2026-10-21', '2026-10-21');

      const lecG1 = prisma.lecture.create.mock.calls[0][0].data;
      const lecG2 = prisma.lecture.create.mock.calls[1][0].data;

      // Group 1 starts at 07:40 UTC
      expect(lecG1.startsAt.toISOString()).toBe('2026-10-21T07:40:00.000Z');
      expect(lecG1.endsAt.toISOString()).toBe('2026-10-21T08:30:00.000Z');

      // Group 2 starts at 06:50 UTC
      expect(lecG2.startsAt.toISOString()).toBe('2026-10-21T06:50:00.000Z');
      expect(lecG2.endsAt.toISOString()).toBe('2026-10-21T07:40:00.000Z');

      // End of G2 matches Start of G1: perfectly non-overlapping adjacent periods!
      expect(lecG2.endsAt.toISOString()).toBe(lecG1.startsAt.toISOString());
    });
  });

  describe('applyTimetableFrom: Pattern Changes', () => {
    it('updates in place, creates missing, cancels removed, and skips OVERRIDE/EXTRA/attendance lectures', async () => {
      const timetable = {
        id: 'tt-active',
        batchId: 'batch-1',
        batchCode: 'CSE-1',
        batchGroup: BatchGroup.GROUP_1,
        status: TimetableStatus.ACTIVE,
        effectiveFrom: new Date('2026-08-01T00:00:00.000Z'),
        effectiveTo: null,
        slots: [
          // Period 1: updated slot (different teacher)
          {
            id: 'slot-1',
            dayOfWeek: 3, // Wed 2026-10-21
            periodNumber: 1,
            durationPeriods: 1,
            subjectId: 'sub-1',
            subjectCode: 'CS101',
            subjectName: 'Data Structures',
            teacherId: 'teacher-NEW',
            teacherName: 'Dr. New',
            kind: SlotKind.LECTURE,
            subGroupKey: 'ALL',
          },
          // Period 2: newly added slot
          {
            id: 'slot-2',
            dayOfWeek: 3,
            periodNumber: 2,
            durationPeriods: 1,
            subjectId: 'sub-2',
            subjectCode: 'CS102',
            subjectName: 'Algorithms',
            teacherId: 'teacher-2',
            teacherName: 'Prof. Knuth',
            kind: SlotKind.LECTURE,
            subGroupKey: 'ALL',
          },
        ],
      };

      prisma.timetable.findUnique.mockResolvedValue(timetable);

      // Existing lectures on 2026-10-21:
      // - P1: TEMPLATE lecture (should be updated in place)
      // - P3: TEMPLATE lecture (no longer in pattern -> should be CANCELLED with PATTERN_CHANGE)
      // - P4: OVERRIDE lecture (should be skipped!)
      // - P5: TEMPLATE lecture with attendance (should be skipped!)
      prisma.lecture.findMany.mockResolvedValue([
        {
          id: 'lec-p1',
          periodNumber: 1,
          subGroupKey: 'ALL',
          source: LectureSource.TEMPLATE,
          status: LectureStatus.SCHEDULED,
        },
        {
          id: 'lec-p3',
          periodNumber: 3,
          subGroupKey: 'ALL',
          source: LectureSource.TEMPLATE,
          status: LectureStatus.SCHEDULED,
        },
        {
          id: 'lec-p4-override',
          periodNumber: 4,
          subGroupKey: 'ALL',
          source: LectureSource.OVERRIDE,
          status: LectureStatus.SCHEDULED,
        },
        {
          id: 'lec-p5-att',
          periodNumber: 5,
          subGroupKey: 'ALL',
          source: LectureSource.TEMPLATE,
          status: LectureStatus.SCHEDULED,
        },
      ]);

      (attendanceChecker.hasAttendanceSession as jest.Mock).mockImplementation(
        async (id: string) => id === 'lec-p5-att',
      );

      const res = await service.applyTimetableFrom({
        actor: { userId: 'admin-1', role: 'SUPER_ADMIN' as any },
        timetableId: 'tt-active',
        fromDate: '2026-10-21',
      });

      expect(res.updatedCount).toBeGreaterThanOrEqual(1); // P1 updated
      expect(res.createdCount).toBeGreaterThanOrEqual(1); // P2 created
      expect(res.cancelledCount).toBeGreaterThanOrEqual(1); // P3 cancelled with PATTERN_CHANGE
      expect(res.skippedOverrideCount).toBeGreaterThanOrEqual(1); // P4 skipped
      expect(res.skippedAttendanceCount).toBeGreaterThanOrEqual(1); // P5 skipped
      expect(res.skippedLectures).toContain('lec-p4-override');
      expect(res.skippedLectures).toContain('lec-p5-att');

      // Verify P3 was cancelled with PATTERN_CHANGE
      expect(prisma.lecture.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'lec-p3' },
          data: expect.objectContaining({
            status: LectureStatus.CANCELLED,
            cancelReason: CancelReason.PATTERN_CHANGE,
          }),
        }),
      );
    });
  });
});
