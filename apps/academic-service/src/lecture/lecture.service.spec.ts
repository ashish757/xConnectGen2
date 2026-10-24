import { RpcException } from '@nestjs/microservices';
import {
  BatchGroup,
  CancelReason,
  ErrorCode,
  LectureSource,
  LectureStatus,
  Role,
  SlotKind,
} from '@xconnect/contracts';
import { LectureService, MAX_LECTURE_QUERY_DAYS } from './lecture.service';

describe('LectureService', () => {
  let service: LectureService;
  let prisma: any;

  const actor = {
    userId: '99999999-9999-9999-9999-999999999999',
    role: Role.SUPER_ADMIN,
  };

  const mockLecture = {
    id: 'lec-1',
    batchId: 'batch-1',
    batchCode: 'ME202',
    batchGroup: BatchGroup.GROUP_1,
    subGroupKey: 'G1',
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

  beforeEach(() => {
    prisma = {
      lecture: {
        findMany: jest.fn().mockResolvedValue([mockLecture]),
        findUnique: jest.fn().mockResolvedValue(mockLecture),
        count: jest.fn().mockResolvedValue(1),
      },
    };

    service = new LectureService(prisma);
  });

  describe('list', () => {
    it('returns paginated items with mapped responses', async () => {
      const res = await service.list({
        actor,
        fromDate: '2026-10-21',
        toDate: '2026-10-25',
        page: 1,
        pageSize: 50,
      });

      expect(res.total).toBe(1);
      expect(res.page).toBe(1);
      expect(res.pageSize).toBe(50);
      expect(res.items).toHaveLength(1);
      expect(res.items[0]).toEqual({
        id: 'lec-1',
        batchId: 'batch-1',
        batchCode: 'ME202',
        batchGroup: BatchGroup.GROUP_1,
        subGroupKey: 'G1',
        subGroup: null,
        sectionPartition: null,
        sectionCode: null,
        lectureDate: '2026-10-21',
        periodNumber: 1,
        durationPeriods: 1,
        blockId: null,
        blockIndex: null,
        blockSize: 1,
        startsAt: '2026-10-21T03:20:00.000Z',
        endsAt: '2026-10-21T04:10:00.000Z',
        subjectId: 'sub-1',
        subjectCode: 'ME101',
        subjectName: 'Thermodynamics',
        teacherId: 'teacher-1',
        teacherName: 'Prof. Davis',
        room: 'Room 301',
        roomLabel: 'Room 301',
        kind: SlotKind.LECTURE,
        status: LectureStatus.SCHEDULED,
        cancelReason: null,
        source: LectureSource.TEMPLATE,
        timetableId: 'tt-1',
        slotId: 'slot-1',
        version: 1,
        createdAt: '2026-10-20T00:00:00.000Z',
        updatedAt: '2026-10-20T00:00:00.000Z',
      });
      expect(prisma.lecture.findMany).toHaveBeenCalledWith({
        where: {
          lectureDate: {
            gte: new Date('2026-10-21T00:00:00.000Z'),
            lte: new Date('2026-10-25T00:00:00.000Z'),
          },
        },
        skip: 0,
        take: 50,
        orderBy: [
          { lectureDate: 'asc' },
          { periodNumber: 'asc' },
          { subGroupKey: 'asc' },
        ],
      });
    });

    it('filters by batchId, teacherId, and status', async () => {
      await service.list({
        actor,
        batchId: 'batch-1',
        teacherId: 'teacher-1',
        status: LectureStatus.SCHEDULED,
      });

      expect(prisma.lecture.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            batchId: 'batch-1',
            teacherId: 'teacher-1',
            status: LectureStatus.SCHEDULED,
          },
        }),
      );
    });

    it('rejects when toDate is before fromDate', async () => {
      await expect(
        service.list({
          actor,
          fromDate: '2026-10-25',
          toDate: '2026-10-20',
        }),
      ).rejects.toThrow(RpcException);

      try {
        await service.list({
          actor,
          fromDate: '2026-10-25',
          toDate: '2026-10-20',
        });
      } catch (err: any) {
        expect(err.getError()).toEqual({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'toDate cannot be before fromDate',
        });
      }
    });

    it('rejects when date range exceeds 62 days', async () => {
      await expect(
        service.list({
          actor,
          fromDate: '2026-01-01',
          toDate: '2026-03-15', // > 62 days
        }),
      ).rejects.toThrow(RpcException);

      try {
        await service.list({
          actor,
          fromDate: '2026-01-01',
          toDate: '2026-03-15',
        });
      } catch (err: any) {
        expect(err.getError()).toEqual({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Date range cannot exceed ${MAX_LECTURE_QUERY_DAYS} days`,
        });
      }
    });
  });

  describe('get', () => {
    it('returns single lecture by id', async () => {
      const res = await service.get({ actor, id: 'lec-1' });
      expect(res.id).toBe('lec-1');
      expect(prisma.lecture.findUnique).toHaveBeenCalledWith({
        where: { id: 'lec-1' },
      });
    });

    it('throws NOT_FOUND when lecture does not exist', async () => {
      prisma.lecture.findUnique.mockResolvedValue(null);

      await expect(service.get({ actor, id: 'nonexistent' })).rejects.toThrow(
        RpcException,
      );

      try {
        await service.get({ actor, id: 'nonexistent' });
      } catch (err: any) {
        expect(err.getError()).toEqual({
          code: ErrorCode.NOT_FOUND,
          message: "Lecture with id 'nonexistent' not found",
        });
      }
    });
  });

  describe('listByBatch', () => {
    it('returns lectures for batch within date range', async () => {
      const res = await service.listByBatch(
        'batch-1',
        '2026-10-21',
        '2026-10-25',
      );
      expect(res).toHaveLength(1);
      expect(prisma.lecture.findMany).toHaveBeenCalledWith({
        where: {
          batchId: 'batch-1',
          lectureDate: {
            gte: new Date('2026-10-21T00:00:00.000Z'),
            lte: new Date('2026-10-25T00:00:00.000Z'),
          },
        },
        orderBy: [
          { lectureDate: 'asc' },
          { periodNumber: 'asc' },
          { subGroupKey: 'asc' },
        ],
      });
    });

    it('rejects if range exceeds 62 days', async () => {
      await expect(
        service.listByBatch('batch-1', '2026-01-01', '2026-03-15'),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('listByTeacher', () => {
    it('returns lectures for teacher within date range', async () => {
      const res = await service.listByTeacher(
        'teacher-1',
        '2026-10-21',
        '2026-10-25',
      );
      expect(res).toHaveLength(1);
      expect(prisma.lecture.findMany).toHaveBeenCalledWith({
        where: {
          teacherId: 'teacher-1',
          lectureDate: {
            gte: new Date('2026-10-21T00:00:00.000Z'),
            lte: new Date('2026-10-25T00:00:00.000Z'),
          },
        },
        orderBy: [{ lectureDate: 'asc' }, { startsAt: 'asc' }],
      });
    });

    it('rejects if range exceeds 62 days', async () => {
      await expect(
        service.listByTeacher('teacher-1', '2026-01-01', '2026-03-15'),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('validateForQuiz', () => {
    it('throws LECTURE_NOT_FOUND if lecture does not exist', async () => {
      prisma.lecture.findUnique.mockResolvedValue(null);
      await expect(
        service.validateForQuiz('unknown-lec', {
          userId: 'teacher-1',
          role: Role.TEACHER,
        }),
      ).rejects.toThrow(RpcException);
    });

    it('throws FORBIDDEN if teacher does not own the lecture', async () => {
      prisma.lecture.findUnique.mockResolvedValue(mockLecture);
      await expect(
        service.validateForQuiz('lec-1', {
          userId: 'other-teacher',
          role: Role.TEACHER,
        }),
      ).rejects.toThrow(RpcException);
    });

    it('throws LECTURE_CANCELLED if lecture is cancelled', async () => {
      prisma.lecture.findUnique.mockResolvedValue({
        ...mockLecture,
        status: LectureStatus.CANCELLED,
      });
      await expect(
        service.validateForQuiz('lec-1', {
          userId: 'teacher-1',
          role: Role.TEACHER,
        }),
      ).rejects.toThrow(RpcException);
    });

    it('returns lecture details if teacher owns scheduled lecture', async () => {
      prisma.lecture.findUnique.mockResolvedValue(mockLecture);
      const res = await service.validateForQuiz('lec-1', {
        userId: 'teacher-1',
        role: Role.TEACHER,
      });

      expect(res).toEqual({
        lectureId: 'lec-1',
        batchId: 'batch-1',
        batchCode: 'ME202',
        subGroupKey: 'G1',
        subGroup: null,
        lectureDate: '2026-10-21',
        subjectId: 'sub-1',
        subjectCode: 'ME101',
        subjectName: 'Thermodynamics',
        periodNumber: 1,
        startsAt: '2026-10-21T03:20:00.000Z',
        endsAt: '2026-10-21T04:10:00.000Z',
        teacherId: 'teacher-1',
        teacherName: 'Prof. Davis',
        room: 'Room 301',
        status: LectureStatus.SCHEDULED,
      });
    });

    it('allows SUPER_ADMIN to validate any scheduled lecture', async () => {
      prisma.lecture.findUnique.mockResolvedValue(mockLecture);
      const res = await service.validateForQuiz('lec-1', {
        userId: 'admin-1',
        role: Role.SUPER_ADMIN,
      });
      expect(res.lectureId).toBe('lec-1');
    });
  });
});
