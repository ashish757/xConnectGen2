import { RpcException } from '@nestjs/microservices';
import { of } from 'rxjs';
import {
  ActorContext,
  AttendancePolicyDto,
  ErrorCode,
  ReportType,
  Role,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { AttendanceReportService } from './attendance-report.service';

describe('AttendanceReportService', () => {
  let service: AttendanceReportService;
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

  const teacherActor: ActorContext = {
    userId: 'teacher-111',
    role: Role.TEACHER,
  };

  const adminActor: ActorContext = {
    userId: 'admin-999',
    role: Role.SUPER_ADMIN,
  };

  const studentActor: ActorContext = {
    userId: 'student-333',
    role: Role.STUDENT,
  };

  beforeEach(() => {
    mockPrisma = {
      $queryRawUnsafe: jest.fn(),
      lecture: { count: jest.fn() },
      attendanceSession: { count: jest.fn() },
    };

    mockClockService = {
      nowIst: jest.fn().mockReturnValue({
        toISODate: () => '2026-10-21',
        minus: () => ({ toISODate: () => '2026-09-21' }),
      }),
    };

    mockPolicyService = {
      getPolicy: jest.fn().mockResolvedValue(defaultPolicy),
    };

    mockUserClient = {
      send: jest.fn().mockImplementation((pattern) => {
        if (pattern === USER_CATALOG_PATTERNS.ROSTER.GET) {
          return of({
            students: [
              {
                studentId: 'student-1',
                name: 'Alice Cooper',
                admissionNumber: 'ADM001',
              },
            ],
          });
        }
        return of({});
      }),
    };

    service = new AttendanceReportService(
      mockPrisma,
      mockClockService,
      mockPolicyService,
      mockUserClient,
    );
  });

  describe('Scope and Role Enforcement', () => {
    it('throws FORBIDDEN when STUDENT attempts to access reports', async () => {
      await expect(
        service.getLectureSummary(studentActor, {}),
      ).rejects.toThrow(RpcException);
      try {
        await service.getLectureSummary(studentActor, {});
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.FORBIDDEN);
      }
    });

    it('forces teacherId to actor.userId when TEACHER calls, ignoring requested teacherId', async () => {
      mockPrisma.$queryRawUnsafe
        .mockResolvedValueOnce([{ count: 1 }]) // count query
        .mockResolvedValueOnce([
          {
            lectureId: 'lec-1',
            lectureDate: '2026-10-21',
            periodNumber: 1,
            batchId: 'batch-1',
            batchCode: 'ME202',
            subGroupKey: 'ALL',
            subjectCode: 'CS101',
            subjectName: 'Computer Science',
            teacherId: teacherActor.userId,
            teacherName: 'Prof. Davis',
            firstMarkedAt: '2026-10-21T10:00:00Z',
            totalRecords: 10,
            presentCount: 8,
            absentCount: 2,
            exemptCount: 0,
            leaveCount: 0,
          },
        ]);

      const res = await service.getLectureSummary(teacherActor, {
        teacherId: 'other-teacher-999', // should be overridden
      });

      expect(res.items).toHaveLength(1);
      // Verify SQL params contained teacherActor.userId
      const countArgs = mockPrisma.$queryRawUnsafe.mock.calls[0];
      expect(countArgs).toContain(teacherActor.userId);
      expect(countArgs).not.toContain('other-teacher-999');
    });

    it('allows SUPER_ADMIN to query specific teacher or across all teachers', async () => {
      mockPrisma.$queryRawUnsafe
        .mockResolvedValueOnce([{ count: 0 }])
        .mockResolvedValueOnce([]);

      await service.getLectureSummary(adminActor, {
        teacherId: 'teacher-specific-456',
      });

      const countArgs = mockPrisma.$queryRawUnsafe.mock.calls[0];
      expect(countArgs).toContain('teacher-specific-456');
    });
  });

  describe('Date Range Limits', () => {
    it('throws VALIDATION_FAILED when startDate > endDate', async () => {
      await expect(
        service.getLectureSummary(teacherActor, {
          startDate: '2026-10-25',
          endDate: '2026-10-20',
        }),
      ).rejects.toThrow(RpcException);
    });

    it('throws VALIDATION_FAILED when date range exceeds 366 days', async () => {
      await expect(
        service.getLectureSummary(teacherActor, {
          startDate: '2025-01-01',
          endDate: '2026-02-01',
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('Reports SQL Aggregates', () => {
    it('getLectureSummary maps SQL aggregates and computes policy percentage', async () => {
      mockPrisma.$queryRawUnsafe
        .mockResolvedValueOnce([{ count: 1 }])
        .mockResolvedValueOnce([
          {
            lectureId: 'lec-1',
            lectureDate: '2026-10-21',
            periodNumber: 1,
            batchId: 'batch-1',
            batchCode: 'ME202',
            subGroupKey: 'ALL',
            subjectCode: 'CS101',
            subjectName: 'Computer Science',
            teacherId: teacherActor.userId,
            teacherName: 'Prof. Davis',
            firstMarkedAt: '2026-10-21T10:00:00Z',
            totalRecords: 20,
            presentCount: 15,
            absentCount: 5,
            exemptCount: 0,
            leaveCount: 0,
          },
        ]);

      const res = await service.getLectureSummary(teacherActor, {
        startDate: '2026-10-01',
        endDate: '2026-10-21',
      });

      expect(res.total).toBe(1);
      expect(res.items[0].percentage).toBe(75.0);
      expect(res.items[0].present).toBe(15);
      expect(res.items[0].absent).toBe(5);
    });

    it('getBatchSubjectSummary aggregates statistics by batch and subject', async () => {
      mockPrisma.$queryRawUnsafe
        .mockResolvedValueOnce([{ count: 1 }])
        .mockResolvedValueOnce([
          {
            batchId: 'batch-1',
            batchCode: 'ME202',
            subjectCode: 'CS101',
            subjectName: 'Computer Science',
            teacherId: teacherActor.userId,
            teacherName: 'Prof. Davis',
            markedLecturesCount: 5,
            totalStudentsCount: 100,
            presentCount: 80,
            absentCount: 20,
            exemptCount: 0,
            leaveCount: 0,
          },
        ]);

      const res = await service.getBatchSubjectSummary(teacherActor, {});

      expect(res.total).toBe(1);
      expect(res.items[0].batchCode).toBe('ME202');
      expect(res.items[0].markedLecturesCount).toBe(5);
      expect(res.items[0].averagePercentage).toBe(80.0);
    });

    it('getShortageReport returns students below minimum and attaches admission number', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
        {
          studentId: 'student-1',
          batchId: 'batch-1',
          batchCode: 'ME202',
          subjectCode: 'CS101',
          subjectName: 'Computer Science',
          teacherId: teacherActor.userId,
          teacherName: 'Prof. Davis',
          presentCount: 6,
          absentCount: 4, // 6/10 = 60.0% < 75% -> shortage
          exemptCount: 0,
          leaveCount: 0,
        },
        {
          studentId: 'student-2',
          batchId: 'batch-1',
          batchCode: 'ME202',
          subjectCode: 'CS101',
          subjectName: 'Computer Science',
          teacherId: teacherActor.userId,
          teacherName: 'Prof. Davis',
          presentCount: 9,
          absentCount: 1, // 9/10 = 90.0% -> NOT shortage
          exemptCount: 0,
          leaveCount: 0,
        },
      ]);

      const res = await service.getShortageReport(teacherActor, {});

      expect(res.total).toBe(1);
      expect(res.items[0].studentId).toBe('student-1');
      expect(res.items[0].studentName).toBe('Alice Cooper');
      expect(res.items[0].admissionNumber).toBe('ADM001');
      expect(res.items[0].percentage).toBe(60.0);
      expect(res.items[0].belowMinimum).toBe(true);
    });

    it('getUnmarkedLectures returns past scheduled lectures without session', async () => {
      mockPrisma.$queryRawUnsafe
        .mockResolvedValueOnce([{ count: 1 }])
        .mockResolvedValueOnce([
          {
            lectureId: 'lec-unmarked-1',
            lectureDate: '2026-10-20',
            periodNumber: 2,
            batchId: 'batch-1',
            batchCode: 'ME202',
            subGroupKey: 'ALL',
            subjectCode: 'CS101',
            subjectName: 'Computer Science',
            teacherId: teacherActor.userId,
            teacherName: 'Prof. Davis',
          },
        ]);

      const res = await service.getUnmarkedLectures(teacherActor, {});
      expect(res.total).toBe(1);
      expect(res.items[0].lectureId).toBe('lec-unmarked-1');
    });

    it('getLateMarkedLectures returns lectures marked after lectureDate', async () => {
      mockPrisma.$queryRawUnsafe
        .mockResolvedValueOnce([{ count: 1 }])
        .mockResolvedValueOnce([
          {
            lectureId: 'lec-late-1',
            lectureDate: '2026-10-15',
            periodNumber: 1,
            batchId: 'batch-1',
            batchCode: 'ME202',
            subGroupKey: 'ALL',
            subjectCode: 'CS101',
            subjectName: 'Computer Science',
            teacherId: teacherActor.userId,
            teacherName: 'Prof. Davis',
            firstMarkedAt: '2026-10-18T14:00:00Z',
            delayDays: 3,
          },
        ]);

      const res = await service.getLateMarkedLectures(teacherActor, {});
      expect(res.total).toBe(1);
      expect(res.items[0].delayDays).toBe(3);
    });
  });

  describe('Admin Overview Report', () => {
    it('throws FORBIDDEN when TEACHER calls getAdminOverview', async () => {
      await expect(
        service.getAdminOverview(teacherActor, {}),
      ).rejects.toThrow(RpcException);
    });

    it('returns college-wide overview when called by SUPER_ADMIN', async () => {
      mockPrisma.lecture.count.mockResolvedValueOnce(50); // total scheduled
      mockPrisma.attendanceSession.count.mockResolvedValueOnce(45); // total marked
      mockPrisma.$queryRawUnsafe
        .mockResolvedValueOnce([{ count: 4 }]) // total late marked
        .mockResolvedValueOnce([
          {
            presentCount: 380,
            absentCount: 70,
            exemptCount: 0,
            leaveCount: 0,
          },
        ]) // stats
        .mockResolvedValueOnce([
          {
            studentId: 'student-shortage-1',
            batchId: 'batch-1',
            batchCode: 'ME202',
            subjectCode: 'CS101',
            subjectName: 'CS',
            teacherId: 'teacher-1',
            teacherName: 'Davis',
            presentCount: 5,
            absentCount: 5, // 50% -> shortage
            exemptCount: 0,
            leaveCount: 0,
          },
        ]); // shortage query

      const res = await service.getAdminOverview(adminActor, {});

      expect(res.totalScheduledLectures).toBe(50);
      expect(res.totalMarkedLectures).toBe(45);
      expect(res.totalUnmarkedLectures).toBe(5);
      expect(res.totalLateMarkedLectures).toBe(4);
      expect(res.overallAttendancePercentage).toBe(84.44);
      expect(res.totalStudentsInShortage).toBe(1);
    });
  });

  describe('CSV Export and Injection Neutralization', () => {
    it('neutralizes formula injection characters (=, +, -, @) in CSV export', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
        {
          studentId: 'student-malicious',
          batchId: 'batch-1',
          batchCode: 'ME202',
          subjectCode: 'CS101',
          subjectName: 'Computer Science',
          teacherId: teacherActor.userId,
          teacherName: 'Prof. Davis',
          presentCount: 2,
          absentCount: 8,
          exemptCount: 0,
          leaveCount: 0,
        },
      ]);

      mockUserClient.send.mockReturnValueOnce(
        of({
          students: [
            {
              studentId: 'student-malicious',
              name: '=SUM(1+2)*calc',
              admissionNumber: '+9999',
            },
          ],
        }),
      );

      const res = await service.exportCsv(teacherActor, {
        reportType: ReportType.SHORTAGE,
      });

      expect(res.contentType).toBe('text/csv');
      expect(res.csvContent).toContain("'+9999");
      expect(res.csvContent).toContain("'=SUM(1+2)*calc");
      expect(res.csvContent).not.toMatch(/^[=+\-@]/m);
    });

    it('never includes phone or email in CSV headers or data', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
        {
          studentId: 'student-1',
          batchId: 'batch-1',
          batchCode: 'ME202',
          subjectCode: 'CS101',
          subjectName: 'Computer Science',
          teacherId: teacherActor.userId,
          teacherName: 'Prof. Davis',
          presentCount: 2,
          absentCount: 8,
          exemptCount: 0,
          leaveCount: 0,
        },
      ]);

      const res = await service.exportCsv(teacherActor, {
        reportType: ReportType.SHORTAGE,
      });

      const header = res.csvContent.split('\r\n')[0];
      expect(header.toLowerCase()).not.toContain('phone');
      expect(header.toLowerCase()).not.toContain('email');
    });
  });
});
