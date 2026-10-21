import { RpcException } from '@nestjs/microservices';
import {
  BatchGroup,
  CalendarDayScopeKind,
  CalendarDayType,
  CancelReason,
  ErrorCode,
  LectureSource,
  LectureStatus,
  Role,
} from '@xconnect/contracts';
import { CalendarDayService } from './calendar-day.service';

describe('CalendarDayService', () => {
  let service: CalendarDayService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockAttendanceChecker: any;

  const actor = {
    userId: '11111111-1111-4111-8111-111111111111',
    role: Role.SUPER_ADMIN,
  };

  const sampleCalendarDay = {
    id: 'cd-1',
    date: new Date('2026-10-25T00:00:00.000Z'),
    type: CalendarDayType.HOLIDAY,
    scopeKind: CalendarDayScopeKind.ALL,
    batchGroup: null,
    batchIds: [],
    shortenedAfterPeriod: null,
    reason: 'Diwali Festival',
    createdBy: actor.userId,
    createdAt: new Date('2026-10-20T00:00:00.000Z'),
    updatedAt: new Date('2026-10-20T00:00:00.000Z'),
  };

  beforeEach(() => {
    mockAudit = {
      record: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    };

    mockAttendanceChecker = {
      hasAttendanceSession: jest.fn().mockResolvedValue(false),
      hasAnyAttendanceSession: jest.fn().mockResolvedValue(new Set()),
    };

    mockPrisma = {
      calendarDay: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(sampleCalendarDay),
        create: jest.fn().mockResolvedValue(sampleCalendarDay),
        delete: jest.fn().mockResolvedValue(sampleCalendarDay),
        count: jest.fn().mockResolvedValue(1),
      },
      lecture: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'lec-1', periodNumber: 1 },
          { id: 'lec-2', periodNumber: 5 },
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      $transaction: jest.fn((callback) => callback(mockPrisma)),
    };

    service = new CalendarDayService(
      mockPrisma,
      mockAudit,
      mockAttendanceChecker,
    );
  });

  describe('create', () => {
    it('creates HOLIDAY for ALL scope and cancels all matching lectures', async () => {
      const res = await service.create({
        actor,
        date: '2026-10-25',
        type: CalendarDayType.HOLIDAY,
        scopeKind: CalendarDayScopeKind.ALL,
        reason: 'Diwali Festival',
      });

      expect(res.id).toBe('cd-1');
      expect(res.date).toBe('2026-10-25');
      expect(res.type).toBe(CalendarDayType.HOLIDAY);
      expect(mockPrisma.calendarDay.create).toHaveBeenCalled();
      expect(mockPrisma.lecture.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['lec-1', 'lec-2'] } },
        data: {
          status: LectureStatus.CANCELLED,
          cancelReason: CancelReason.HOLIDAY,
        },
      });
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CALENDAR_DAY_CREATED',
          entityType: 'CALENDAR_DAY',
        }),
      );
    });

    it('creates SHORTENED day with shortenedAfterPeriod and cancels only later periods', async () => {
      mockPrisma.lecture.findMany.mockResolvedValue([{ id: 'lec-2', periodNumber: 5 }]);

      await service.create({
        actor,
        date: '2026-10-25',
        type: CalendarDayType.SHORTENED,
        scopeKind: CalendarDayScopeKind.ALL,
        shortenedAfterPeriod: 4,
      });

      expect(mockPrisma.calendarDay.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: CalendarDayType.SHORTENED,
            shortenedAfterPeriod: 4,
          }),
        }),
      );
      expect(mockPrisma.lecture.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['lec-2'] } },
        data: {
          status: LectureStatus.CANCELLED,
          cancelReason: CancelReason.SHORTENED_DAY,
        },
      });
    });

    it('rejects SHORTENED day without valid shortenedAfterPeriod', async () => {
      await expect(
        service.create({
          actor,
          date: '2026-10-25',
          type: CalendarDayType.SHORTENED,
          scopeKind: CalendarDayScopeKind.ALL,
        }),
      ).rejects.toThrow(RpcException);
    });

    it('rejects BATCH_GROUP scope without batchGroup', async () => {
      await expect(
        service.create({
          actor,
          date: '2026-10-25',
          type: CalendarDayType.HOLIDAY,
          scopeKind: CalendarDayScopeKind.BATCH_GROUP,
        }),
      ).rejects.toThrow(RpcException);
    });

    it('rejects BATCHES scope without batchIds', async () => {
      await expect(
        service.create({
          actor,
          date: '2026-10-25',
          type: CalendarDayType.HOLIDAY,
          scopeKind: CalendarDayScopeKind.BATCHES,
          batchIds: [],
        }),
      ).rejects.toThrow(RpcException);
    });

    it('rejects duplicate calendar day for the same date and scope', async () => {
      mockPrisma.calendarDay.findMany.mockResolvedValue([sampleCalendarDay]);

      await expect(
        service.create({
          actor,
          date: '2026-10-25',
          type: CalendarDayType.HOLIDAY,
          scopeKind: CalendarDayScopeKind.ALL,
        }),
      ).rejects.toThrow(RpcException);
    });

    it('blocks creation if any lecture in scope already has marked attendance session', async () => {
      mockAttendanceChecker.hasAnyAttendanceSession.mockResolvedValue(new Set(['lec-1']));

      await expect(
        service.create({
          actor,
          date: '2026-10-25',
          type: CalendarDayType.HOLIDAY,
          scopeKind: CalendarDayScopeKind.ALL,
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('remove', () => {
    it('removes calendar day and restores cancelled template lectures', async () => {
      mockPrisma.lecture.findMany.mockResolvedValue([{ id: 'lec-1' }, { id: 'lec-2' }]);

      const res = await service.remove({
        actor,
        id: 'cd-1',
      });

      expect(res.restoredLecturesCount).toBe(2);
      expect(mockPrisma.lecture.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['lec-1', 'lec-2'] } },
        data: {
          status: LectureStatus.SCHEDULED,
          cancelReason: null,
        },
      });
      expect(mockPrisma.calendarDay.delete).toHaveBeenCalledWith({
        where: { id: 'cd-1' },
      });
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CALENDAR_DAY_REMOVED',
        }),
      );
    });

    it('throws NOT_FOUND when removing non-existent calendar day', async () => {
      mockPrisma.calendarDay.findUnique.mockResolvedValue(null);

      await expect(
        service.remove({
          actor,
          id: 'non-existent',
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('getCalendarDayInfo', () => {
    it('returns holiday info when holiday exists for ALL', async () => {
      mockPrisma.calendarDay.findMany.mockResolvedValue([sampleCalendarDay]);

      const info = await service.getCalendarDayInfo(
        '2026-10-25',
        'batch-1',
        BatchGroup.GROUP_1,
      );

      expect(info).toEqual({
        isHoliday: true,
        isShortened: false,
        cancelReason: CancelReason.HOLIDAY,
      });
    });

    it('returns shortened info with min cutoff period', async () => {
      mockPrisma.calendarDay.findMany.mockResolvedValue([
        {
          id: 'cd-short',
          type: CalendarDayType.SHORTENED,
          scopeKind: CalendarDayScopeKind.ALL,
          shortenedAfterPeriod: 4,
          batchGroup: null,
          batchIds: [],
        },
      ]);

      const info = await service.getCalendarDayInfo(
        '2026-10-25',
        'batch-1',
        BatchGroup.GROUP_1,
      );

      expect(info).toEqual({
        isHoliday: false,
        isShortened: true,
        shortenedAfterPeriod: 4,
        cancelReason: CancelReason.SHORTENED_DAY,
      });
    });

    it('returns null when no matching calendar day applies', async () => {
      mockPrisma.calendarDay.findMany.mockResolvedValue([]);

      const info = await service.getCalendarDayInfo(
        '2026-10-25',
        'batch-1',
        BatchGroup.GROUP_1,
      );

      expect(info).toBeNull();
    });
  });
});
