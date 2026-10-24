import { RpcException } from '@nestjs/microservices';
import { of, throwError } from 'rxjs';
import {
  ActorContext,
  AttendancePolicyDto,
  AttendanceRecordStatus,
  ErrorCode,
  LectureStatus,
  Role,
  SlotKind,
  SubGroup,
  TimetableStatus,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { StudentAttendanceService } from './student-attendance.service';
import { StudentAttendanceSummaryPayload } from '@xconnect/contracts';

describe('StudentAttendanceService', () => {
  let service: StudentAttendanceService;
  let mockPrisma: any;
  let mockClockService: any;
  let mockPolicyService: any;
  let mockUserClient: any;

  const defaultPolicy: AttendancePolicyDto = {
    id: 'default-policy',
    exemptExcludedFromTotal: true,
    leaveCountsAsPresent: false,
    minimumPercentage: 75.0,
    maxBackdateDays: 30,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const studentActor: ActorContext = {
    userId: 'student-111',
    role: Role.STUDENT,
  };

  const teacherActor: ActorContext = {
    userId: 'teacher-999',
    role: Role.TEACHER,
  };

  const sampleStudentInfo = {
    batchId: 'batch-me202',
    batchCode: 'ME202',
    batchGroup: 'GROUP_1',
    subGroup: SubGroup.G1,
  };

  beforeEach(() => {
    mockPrisma = {
      attendanceRecord: {
        findMany: jest.fn(),
        count: jest.fn(),
      },
      timetable: {
        findFirst: jest.fn(),
      },
      lecture: {
        findMany: jest.fn(),
      },
    };

    mockClockService = {
      nowIst: jest.fn().mockReturnValue({
        toISODate: () => '2026-10-21',
        minus: () => ({ toISODate: () => '2026-04-24' }),
        startOf: () => ({
          toISODate: () => '2026-10-19',
          plus: () => ({ toISODate: () => '2026-10-25' }),
        }),
      }),
    };

    mockPolicyService = {
      getPolicy: jest.fn().mockResolvedValue(defaultPolicy),
    };

    mockUserClient = {
      send: jest.fn().mockImplementation((pattern) => {
        if (pattern === USER_CATALOG_PATTERNS.STUDENT.ME) {
          return of(sampleStudentInfo);
        }
        if (pattern === USER_CATALOG_PATTERNS.TEACHERS.BY_IDS) {
          return of({
            teachers: [{ id: 'teacher-1', name: 'Dr. John Davis' }],
          });
        }
        return of({});
      }),
    };

    service = new StudentAttendanceService(
      mockPrisma,
      mockClockService,
      mockPolicyService,
      mockUserClient,
    );
  });

  describe('Authorization and Student Context', () => {
    it('throws FORBIDDEN when actor is not STUDENT', async () => {
      await expect(service.resolveStudent(teacherActor)).rejects.toThrow(RpcException);
      try {
        await service.resolveStudent(teacherActor);
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.FORBIDDEN);
      }
    });

    it('throws NOT_FOUND when student is not assigned to a batch', async () => {
      mockUserClient.send.mockReturnValueOnce(of({ batchId: null }));
      await expect(service.resolveStudent(studentActor)).rejects.toThrow(RpcException);
      try {
        await service.resolveStudent(studentActor);
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.NOT_FOUND);
      }
    });

    it('throws NOT_FOUND when user client fails to respond', async () => {
      mockUserClient.send.mockReturnValueOnce(throwError(() => new Error('Connection failed')));
      await expect(service.resolveStudent(studentActor)).rejects.toThrow(RpcException);
    });

    it('successfully resolves student batch info', async () => {
      const res = await service.resolveStudent(studentActor);
      expect(res.batchId).toBe('batch-me202');
      expect(res.subGroup).toBe(SubGroup.G1);
    });
  });

  describe('Date Range Validation', () => {
    it('throws VALIDATION_FAILED when startDate > endDate', async () => {
      await expect(
        service.getSummary(studentActor, {
          startDate: '2026-10-25',
          endDate: '2026-10-20',
        }),
      ).rejects.toThrow(RpcException);
    });

    it('throws VALIDATION_FAILED when date range exceeds 366 days', async () => {
      await expect(
        service.getSummary(studentActor, {
          startDate: '2025-01-01',
          endDate: '2026-02-01',
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('getSummary', () => {
    it('calculates summary using explicit date range and groups by subject', async () => {
      mockPrisma.attendanceRecord.findMany.mockResolvedValueOnce([
        {
          id: 'rec-1',
          status: AttendanceRecordStatus.PRESENT,
          session: {
            lectureDate: new Date('2026-10-20T00:00:00.000Z'),
            subjectCode: 'CS101',
            subjectName: 'Computer Science 1',
          },
        },
        {
          id: 'rec-2',
          status: AttendanceRecordStatus.PRESENT,
          session: {
            lectureDate: new Date('2026-10-21T00:00:00.000Z'),
            subjectCode: 'CS101',
            subjectName: 'Computer Science 1',
          },
        },
        {
          id: 'rec-3',
          status: AttendanceRecordStatus.ABSENT,
          session: {
            lectureDate: new Date('2026-10-21T00:00:00.000Z'),
            subjectCode: 'CS101',
            subjectName: 'Computer Science 1',
          },
        },
        {
          id: 'rec-4',
          status: AttendanceRecordStatus.PRESENT,
          session: {
            lectureDate: new Date('2026-10-21T00:00:00.000Z'),
            subjectCode: 'MA101',
            subjectName: 'Mathematics 1',
          },
        },
      ]);

      const payload: StudentAttendanceSummaryPayload = {
        actor: studentActor,
        startDate: '2026-10-01',
        endDate: '2026-10-21',
      };

      const res = await service.getSummary(studentActor, payload);

      expect(res.studentId).toBe(studentActor.userId);
      expect(res.subjects).toHaveLength(2);

      // CS101: 2 present, 1 absent -> 2/3 = 66.67% -> belowMinimum: true
      const cs = res.subjects.find((s) => s.subjectCode === 'CS101')!;
      expect(cs.present).toBe(2);
      expect(cs.absent).toBe(1);
      expect(cs.totalCounted).toBe(3);
      expect(cs.percentage).toBe(66.67);
      expect(cs.belowMinimum).toBe(true);

      // MA101: 1 present, 0 absent -> 1/1 = 100.0% -> belowMinimum: false
      const ma = res.subjects.find((s) => s.subjectCode === 'MA101')!;
      expect(ma.present).toBe(1);
      expect(ma.absent).toBe(0);
      expect(ma.totalCounted).toBe(1);
      expect(ma.percentage).toBe(100.0);
      expect(ma.belowMinimum).toBe(false);

      // Overall: 3 present, 1 absent -> 3/4 = 75.0% -> belowMinimum: false
      expect(res.overallPercentage).toBe(75.0);
      expect(res.belowMinimum).toBe(false);
      expect(res.minimumRequired).toBe(75.0);
    });

    it('resolves date range from active timetable when no dates are provided', async () => {
      mockPrisma.timetable.findFirst.mockResolvedValueOnce({
        id: 'tt-active',
        effectiveFrom: new Date('2026-08-01T00:00:00.000Z'),
        effectiveTo: new Date('2026-12-15T00:00:00.000Z'),
      });

      mockPrisma.attendanceRecord.findMany.mockResolvedValueOnce([]);

      const res = await service.getSummary(studentActor, {});

      expect(mockPrisma.timetable.findFirst).toHaveBeenCalledWith({
        where: { batchId: 'batch-me202', status: TimetableStatus.ACTIVE },
        orderBy: { effectiveFrom: 'desc' },
      });
      expect(res.overallPercentage).toBe(100.0);
      expect(res.belowMinimum).toBe(false);
      expect(res.subjects).toHaveLength(0);
    });

    it('always scopes the attendanceRecord query strictly to actor.userId', async () => {
      mockPrisma.attendanceRecord.findMany.mockResolvedValueOnce([]);

      await service.getSummary(studentActor, {
        startDate: '2026-10-01',
        endDate: '2026-10-21',
      });

      const callArg = mockPrisma.attendanceRecord.findMany.mock.calls[0][0];
      expect(callArg.where.studentId).toBe(studentActor.userId);
    });
  });

  describe('getCalendar', () => {
    it('throws VALIDATION_FAILED when month format is invalid', async () => {
      await expect(
        service.getCalendar(studentActor, { month: '2026-1' }),
      ).rejects.toThrow(RpcException);
      await expect(
        service.getCalendar(studentActor, { month: 'invalid' }),
      ).rejects.toThrow(RpcException);
    });

    it('returns grouped calendar days sorted by date and periodNumber', async () => {
      mockPrisma.attendanceRecord.findMany.mockResolvedValueOnce([
        {
          status: AttendanceRecordStatus.PRESENT,
          session: {
            lectureId: 'lec-1',
            lectureDate: new Date('2026-10-15T00:00:00.000Z'),
            periodNumber: 1,
            subjectCode: 'CS101',
            subjectName: 'Computer Science 1',
          },
        },
        {
          status: AttendanceRecordStatus.ABSENT,
          session: {
            lectureId: 'lec-2',
            lectureDate: new Date('2026-10-15T00:00:00.000Z'),
            periodNumber: 2,
            subjectCode: 'MA101',
            subjectName: 'Mathematics 1',
          },
        },
        {
          status: AttendanceRecordStatus.LEAVE,
          session: {
            lectureId: 'lec-3',
            lectureDate: new Date('2026-10-16T00:00:00.000Z'),
            periodNumber: 1,
            subjectCode: 'CS102',
            subjectName: 'CS Lab',
          },
        },
      ]);

      const res = await service.getCalendar(studentActor, {
        month: '2026-10',
      });

      expect(res.month).toBe('2026-10');
      expect(res.days).toHaveLength(2);
      expect(res.days[0].date).toBe('2026-10-15');
      expect(res.days[0].lectures).toHaveLength(2);
      expect(res.days[0].lectures[0].periodNumber).toBe(1);
      expect(res.days[0].lectures[0].status).toBe(AttendanceRecordStatus.PRESENT);
      expect(res.days[0].lectures[1].periodNumber).toBe(2);
      expect(res.days[0].lectures[1].status).toBe(AttendanceRecordStatus.ABSENT);
      expect(res.days[1].date).toBe('2026-10-16');
      expect(res.days[1].lectures).toHaveLength(1);
    });
  });

  describe('getList', () => {
    it('returns paginated attendance records with subject filter', async () => {
      mockPrisma.attendanceRecord.count.mockResolvedValueOnce(1);
      mockPrisma.attendanceRecord.findMany.mockResolvedValueOnce([
        {
          status: AttendanceRecordStatus.PRESENT,
          session: {
            lectureId: 'lec-10',
            lectureDate: new Date('2026-10-20T00:00:00.000Z'),
            periodNumber: 3,
            subjectCode: 'CS101',
            subjectName: 'Computer Science 1',
            lecture: {
              teacherName: 'Dr. John Davis',
            },
          },
        },
      ]);

      const res = await service.getList(studentActor, {
        subjectCode: 'CS101',
        page: 1,
        pageSize: 10,
      });

      expect(res.total).toBe(1);
      expect(res.page).toBe(1);
      expect(res.pageSize).toBe(10);
      expect(res.items).toHaveLength(1);
      expect(res.items[0].subjectCode).toBe('CS101');
      expect(res.items[0].teacherName).toBe('Dr. John Davis');
      expect(res.items[0].status).toBe(AttendanceRecordStatus.PRESENT);
    });
  });

  describe('getTimetableWeek', () => {
    it('returns week timetable filtering for student batch and subgroup, including cancelled lectures', async () => {
      mockPrisma.lecture.findMany.mockResolvedValueOnce([
        {
          id: 'lec-1',
          lectureDate: new Date('2026-10-19T00:00:00.000Z'),
          periodNumber: 1,
          startsAt: new Date('2026-10-19T09:00:00.000Z'),
          endsAt: new Date('2026-10-19T09:50:00.000Z'),
          subjectCode: 'CS101',
          subjectName: 'Computer Science 1',
          teacherId: 'teacher-1',
          teacherName: 'Davis, J.',
          kind: SlotKind.LECTURE,
          subGroup: null,
          status: LectureStatus.SCHEDULED,
          cancelReason: null,
          attendanceSession: {
            records: [
              {
                studentId: studentActor.userId,
                status: AttendanceRecordStatus.PRESENT,
              },
            ],
          },
        },
        {
          id: 'lec-2',
          lectureDate: new Date('2026-10-20T00:00:00.000Z'),
          periodNumber: 2,
          startsAt: new Date('2026-10-20T10:00:00.000Z'),
          endsAt: new Date('2026-10-20T10:50:00.000Z'),
          subjectCode: 'CS102',
          subjectName: 'CS Lab',
          teacherId: 'teacher-1',
          teacherName: 'Davis, J.',
          kind: SlotKind.LAB,
          subGroup: SubGroup.G1,
          status: LectureStatus.CANCELLED,
          cancelReason: 'HOLIDAY',
          attendanceSession: null,
        },
      ]);

      const res = await service.getTimetableWeek(studentActor, {
        weekStart: '2026-10-19',
      });

      expect(res.weekStart).toBe('2026-10-19');
      expect(res.lectures).toHaveLength(2);

      // Lecture 1: scheduled, resolved teacher name, marked present
      expect(res.lectures[0].lectureId).toBe('lec-1');
      expect(res.lectures[0].teacherName).toBe('Dr. John Davis');
      expect(res.lectures[0].attendanceStatus).toBe(AttendanceRecordStatus.PRESENT);
      expect(res.lectures[0].status).toBe(LectureStatus.SCHEDULED);

      // Lecture 2: cancelled with reason, attendanceStatus is null
      expect(res.lectures[1].lectureId).toBe('lec-2');
      expect(res.lectures[1].status).toBe(LectureStatus.CANCELLED);
      expect(res.lectures[1].cancelReason).toBe('HOLIDAY');
      expect(res.lectures[1].attendanceStatus).toBeNull();
    });

    it('queries only ALL and student specific subGroup', async () => {
      mockPrisma.lecture.findMany.mockResolvedValueOnce([]);

      await service.getTimetableWeek(studentActor, {
        weekStart: '2026-10-19',
      });

      const findCall = mockPrisma.lecture.findMany.mock.calls[0][0];
      expect(findCall.where.batchId).toBe('batch-me202');
      expect(findCall.where.OR).toEqual(
        expect.arrayContaining([
          { subGroupKey: 'ALL' },
          { subGroupKey: SubGroup.G1 },
          { sectionPartition: 'LAB', sectionCode: 'G1' },
        ]),
      );
    });

    it('queries only ALL and student specific sections when student has multiple partition sections', async () => {
      mockUserClient.send.mockReturnValueOnce(
        of({
          id: 'student-uuid-1',
          admissionNumber: '2026ME001',
          name: 'Jane Doe',
          batchId: 'batch-me202',
          batchCode: 'ME202',
          sections: [
            { partition: 'LAB', code: 'G1' },
            { partition: 'VA301', code: 'DV1' },
          ],
        }),
      );
      mockPrisma.lecture.findMany.mockResolvedValueOnce([]);

      await service.getTimetableWeek(studentActor, {
        weekStart: '2026-10-19',
      });

      const findCall = mockPrisma.lecture.findMany.mock.calls[0][0];
      expect(findCall.where.OR).toEqual(
        expect.arrayContaining([
          { subGroupKey: 'ALL' },
          { sectionPartition: 'LAB', sectionCode: 'G1' },
          { sectionPartition: 'VA301', sectionCode: 'DV1' },
        ]),
      );
    });
  });

  describe('Performance Sanity on Large Dataset', () => {
    it('processes 1,000 attendance records across 8 subjects in under 50ms', async () => {
      const largeRecordSet = [];
      const subjects = ['CS101', 'CS102', 'MA101', 'PH101', 'EE101', 'ME101', 'CH101', 'EN101'];
      const statuses = [
        AttendanceRecordStatus.PRESENT,
        AttendanceRecordStatus.PRESENT,
        AttendanceRecordStatus.PRESENT,
        AttendanceRecordStatus.ABSENT,
        AttendanceRecordStatus.EXEMPT,
      ];

      for (let i = 0; i < 1000; i++) {
        const sub = subjects[i % subjects.length];
        const status = statuses[i % statuses.length];
        largeRecordSet.push({
          id: `rec-${i}`,
          status,
          session: {
            lectureDate: new Date('2026-09-01T00:00:00.000Z'),
            subjectCode: sub,
            subjectName: `Subject ${sub}`,
          },
        });
      }

      mockPrisma.attendanceRecord.findMany.mockResolvedValueOnce(largeRecordSet);

      const startTime = performance.now();
      const res = await service.getSummary(studentActor, {
        startDate: '2026-08-01',
        endDate: '2026-10-21',
      });
      const durationMs = performance.now() - startTime;

      expect(res.subjects).toHaveLength(8);
      expect(res.overallPercentage).toBeGreaterThan(0);
      expect(durationMs).toBeLessThan(50);
    });
  });
});
