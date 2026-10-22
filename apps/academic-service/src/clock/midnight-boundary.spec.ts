import { DateTime } from 'luxon';
import { of } from 'rxjs';
import { ClockService, IST_TIMEZONE } from './clock.service';
import { ErrorCode, LectureStatus } from '@xconnect/contracts';
import { AttendanceMarkingService } from '../attendance/attendance-marking.service';

/**
 * Mockable ClockService that allows freezing or advancing the instant in tests.
 */
class ControllableClockService extends ClockService {
  private currentInstant: DateTime;

  constructor(initialIsoOrDt: string | DateTime) {
    super();
    this.currentInstant =
      typeof initialIsoOrDt === 'string'
        ? DateTime.fromISO(initialIsoOrDt, { zone: IST_TIMEZONE })
        : initialIsoOrDt.setZone(IST_TIMEZONE);
  }

  setInstant(isoOrDt: string | DateTime) {
    this.currentInstant =
      typeof isoOrDt === 'string'
        ? DateTime.fromISO(isoOrDt, { zone: IST_TIMEZONE })
        : isoOrDt.setZone(IST_TIMEZONE);
  }

  override now(): Date {
    return this.currentInstant.toJSDate();
  }

  override nowIst(): DateTime {
    return this.currentInstant;
  }

  override todayIst(): string {
    return this.currentInstant.toFormat('yyyy-MM-dd');
  }
}

describe('A20 Midnight-Boundary IST Test Suite', () => {
  describe('Rule 1: Attendance Edit Lock (23:59:59 IST vs 00:00:00 IST next day)', () => {
    let clock: ControllableClockService;
    let service: AttendanceMarkingService;
    let mockPrisma: any;
    let mockPolicyService: any;

    const firstMarkedAtUtc = DateTime.fromISO('2026-10-22T14:00:00', {
      zone: IST_TIMEZONE,
    }).toJSDate();

    const mockLecture = {
      id: 'lec-1',
      batchId: 'batch-1',
      subGroupKey: 'ALL',
      teacherId: 'teacher-1',
      lectureDate: new Date('2026-10-22T00:00:00.000Z'),
      status: LectureStatus.SCHEDULED,
      attendanceSession: {
        id: 'sess-1',
        firstMarkedAt: firstMarkedAtUtc,
        version: 1,
        records: [{ studentId: 'student-1', status: 'PRESENT' }],
      },
    };

    beforeEach(() => {
      clock = new ControllableClockService('2026-10-22T23:59:59.999+05:30');
      mockPrisma = {
        lecture: {
          findUnique: jest.fn().mockResolvedValue(mockLecture),
        },
        $transaction: jest.fn().mockImplementation((fn: any) =>
          fn({
            attendanceEdit: { create: jest.fn().mockResolvedValue({}) },
            attendanceRecord: { upsert: jest.fn().mockResolvedValue({}) },
            attendanceSession: {
              update: jest.fn().mockResolvedValue({}),
              findUniqueOrThrow: jest.fn().mockResolvedValue({
                id: 'sess-1',
                lectureId: 'lec-1',
                batchId: 'batch-1',
                subGroupKey: 'ALL',
                lectureDate: new Date('2026-10-22T00:00:00.000Z'),
                subjectCode: 'CS101',
                subjectName: 'Computer Architecture',
                periodNumber: 1,
                markedByTeacherId: 'teacher-1',
                firstMarkedAt: firstMarkedAtUtc,
                lastEditedAt: firstMarkedAtUtc,
                version: 2,
                records: [{ studentId: 'student-1', status: 'ABSENT' }],
              }),
            },
          }),
        ),
      };
      mockPolicyService = {
        getPolicy: jest.fn().mockResolvedValue({ maxBackdateDays: 30 }),
      };

      const mockUserClient = {
        send: jest.fn().mockReturnValue(of({ students: [{ studentId: 'student-1', subGroup: null }] })),
      };

      service = new AttendanceMarkingService(
        mockPrisma,
        clock,
        mockPolicyService,
        null as any, // notifier
        mockUserClient as any,
      );
    });

    it('ALLOWS teacher edit at 23:59:59.999 IST on the marking day', async () => {
      clock.setInstant('2026-10-22T23:59:59.999+05:30');

      const result = await service.editTeacherAttendance(
        { userId: 'teacher-1', role: 'TEACHER' as any },
        {
          lectureId: 'lec-1',
          expectedVersion: 1,
          changes: [{ studentId: 'student-1', status: 'ABSENT' as any }],
        },
      );

      expect(result).toBeDefined();
      expect(result.id).toBe('sess-1');
    });

    it('REJECTS teacher edit with ATTENDANCE_LOCKED at 00:00:00.000 IST (1ms after midnight boundary)', async () => {
      // Step across midnight into 2026-10-23
      clock.setInstant('2026-10-23T00:00:00.000+05:30');

      await expect(
        service.editTeacherAttendance(
          { userId: 'teacher-1', role: 'TEACHER' as any },
          {
            lectureId: 'lec-1',
            expectedVersion: 1,
            changes: [{ studentId: 'student-1', status: 'ABSENT' as any }],
          },
        ),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.ATTENDANCE_LOCKED,
          message: 'Attendance edit window has closed',
        }),
      });
    });
  });

  describe('Rule 2: Late Marking 30-Day Window at Midnight Boundary', () => {
    let clock: ControllableClockService;
    let service: AttendanceMarkingService;
    let mockPrisma: any;
    let mockPolicyService: any;

    // Lecture date is 2026-09-22
    const mockPastLecture = {
      id: 'lec-past',
      batchId: 'batch-1',
      subGroupKey: 'ALL',
      teacherId: 'teacher-1',
      lectureDate: new Date('2026-09-22T00:00:00.000Z'),
      status: LectureStatus.SCHEDULED,
      attendanceSession: null,
    };

    beforeEach(() => {
      clock = new ControllableClockService('2026-10-22T23:59:59.999+05:30');
      mockPrisma = {
        lecture: {
          findUnique: jest.fn().mockResolvedValue(mockPastLecture),
        },
        $transaction: jest.fn().mockImplementation((fn: any) =>
          fn({
            attendanceSession: {
              create: jest.fn().mockResolvedValue({ id: 'sess-new', records: [] }),
              findUniqueOrThrow: jest.fn().mockResolvedValue({
                id: 'sess-new',
                lectureId: 'lec-past',
                batchId: 'batch-1',
                subGroupKey: 'ALL',
                lectureDate: new Date('2026-09-22T00:00:00.000Z'),
                subjectCode: 'CS101',
                subjectName: 'Computer Architecture',
                periodNumber: 1,
                markedByTeacherId: 'teacher-1',
                firstMarkedAt: new Date(),
                lastEditedAt: new Date(),
                version: 1,
                records: [{ studentId: 'student-1', status: 'PRESENT' }],
              }),
            },
            attendanceRecord: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
          }),
        ),
      };
      mockPolicyService = {
        getPolicy: jest.fn().mockResolvedValue({ maxBackdateDays: 30 }),
      };

      const mockUserClient = {
        send: jest.fn().mockReturnValue(of({ students: [{ studentId: 'student-1', subGroup: null }] })),
      };

      service = new AttendanceMarkingService(
        mockPrisma,
        clock,
        mockPolicyService,
        null as any,
        mockUserClient as any,
      );
    });

    it('ALLOWS marking at 23:59:59.999 IST on Day 30', async () => {
      // 2026-10-22 minus 30 days = 2026-09-22 (exactly on boundary)
      clock.setInstant('2026-10-22T23:59:59.999+05:30');

      const result = await service.markTeacherAttendance(
        { userId: 'teacher-1', role: 'TEACHER' as any },
        {
          lectureId: 'lec-past',
          records: [{ studentId: 'student-1', status: 'PRESENT' as any }],
        },
      );

      expect(result).toBeDefined();
    });

    it('REJECTS marking with TOO_OLD at 00:00:00.000 IST (Day 31)', async () => {
      // Crossing midnight: 2026-10-23 minus 30 days = 2026-09-23. 2026-09-22 is now 31 days old!
      clock.setInstant('2026-10-23T00:00:00.000+05:30');

      await expect(
        service.markTeacherAttendance(
          { userId: 'teacher-1', role: 'TEACHER' as any },
          {
            lectureId: 'lec-past',
            records: [{ studentId: 'student-1', status: 'PRESENT' as any }],
          },
        ),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.TOO_OLD,
          message: expect.stringContaining('Cannot backdate attendance beyond 30 days'),
        }),
      });
    });
  });

  describe('Rule 3: Quiz Date Matching with Lecture Date at Midnight Boundary', () => {
    // Helper function matching quiz.service.ts IST conversion logic
    function getIstDateString(d: Date): string {
      return DateTime.fromJSDate(d).setZone(IST_TIMEZONE).toFormat('yyyy-MM-dd');
    }

    const lectureDateString = '2026-10-22';

    it('matches lectureDate when quiz starts at 23:59:59 IST (18:29:59 UTC)', () => {
      const quizStartsAtUtc = new Date('2026-10-22T18:29:59.000Z');
      const quizIstDate = getIstDateString(quizStartsAtUtc);
      expect(quizIstDate).toBe(lectureDateString);
    });

    it('mismatches lectureDate when quiz starts at 00:00:00 IST next day (18:30:00 UTC)', () => {
      // UTC 18:30:00 is 00:00:00 IST of the next calendar day (2026-10-23)
      const quizStartsAtUtc = new Date('2026-10-22T18:30:00.000Z');
      const quizIstDate = getIstDateString(quizStartsAtUtc);
      expect(quizIstDate).toBe('2026-10-23');
      expect(quizIstDate).not.toBe(lectureDateString);
    });
  });

  describe('Rule 4: Calendar Day UTC Range Calculation at Midnight Boundary', () => {
    const clock = new ClockService();

    it('correctly maps 2026-10-22 IST calendar day to UTC bounds', () => {
      const { startUtc, endUtc } = clock.calendarDayToUtcRange('2026-10-22');

      // 2026-10-22 00:00:00 IST = 2026-10-21 18:30:00 UTC
      expect(startUtc.toISOString()).toBe('2026-10-21T18:30:00.000Z');

      // 2026-10-22 23:59:59.999 IST = 2026-10-22 18:29:59.999 UTC
      expect(endUtc.toISOString()).toBe('2026-10-22T18:29:59.999Z');
    });

    it('converts period time 08:50 IST to correct UTC instant', () => {
      const instant = clock.istTimeToUtcInstant('2026-10-22', '08:50');
      // 08:50 - 5:30 = 03:20 UTC
      expect(instant.toISOString()).toBe('2026-10-22T03:20:00.000Z');
    });
  });
});
