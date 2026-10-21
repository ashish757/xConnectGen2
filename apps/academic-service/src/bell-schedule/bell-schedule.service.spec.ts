import { BellScheduleService } from './bell-schedule.service';
import { ClockService } from '../clock/clock.service';
import { BatchGroup, ErrorCode, Role } from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';

describe('BellScheduleService', () => {
  let service: BellScheduleService;
  let mockPrisma: any;
  let mockAudit: any;
  let clockService: ClockService;

  const actor = {
    userId: '99999999-9999-9999-9999-999999999999',
    role: Role.SUPER_ADMIN,
  };

  beforeEach(() => {
    clockService = new ClockService();
    mockAudit = {
      record: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    };
    mockPrisma = {
      bellSchedule: {
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
      },
      bellPeriod: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      $transaction: jest.fn((callback) => callback(mockPrisma)),
    };

    service = new BellScheduleService(mockPrisma, mockAudit, clockService);
  });

  describe('get', () => {
    it('returns mapped schedule when found', async () => {
      mockPrisma.bellSchedule.findUnique.mockResolvedValue({
        id: 'sched-1',
        batchGroup: 'GROUP_1',
        name: 'Group 1 Schedule',
        createdAt: new Date('2026-10-21T00:00:00Z'),
        updatedAt: new Date('2026-10-21T00:00:00Z'),
        periods: [
          { id: 'p-1', periodNumber: 1, startTime: '08:50', endTime: '09:40', lunchAfter: false },
          { id: 'p-2', periodNumber: 2, startTime: '09:40', endTime: '10:30', lunchAfter: false },
        ],
      });

      const res = await service.get(BatchGroup.GROUP_1);
      expect(res.id).toBe('sched-1');
      expect(res.batchGroup).toBe(BatchGroup.GROUP_1);
      expect(res.periods).toHaveLength(2);
      expect(res.periods[0].periodNumber).toBe(1);
    });

    it('throws NOT_FOUND when schedule does not exist', async () => {
      mockPrisma.bellSchedule.findUnique.mockResolvedValue(null);

      await expect(service.get(BatchGroup.GROUP_1)).rejects.toThrow(RpcException);
      try {
        await service.get(BatchGroup.GROUP_1);
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.NOT_FOUND);
      }
    });
  });

  describe('replace validations', () => {
    it('rejects empty periods array', async () => {
      await expect(
        service.replace({ actor, batchGroup: BatchGroup.GROUP_1, periods: [] }),
      ).rejects.toThrow(RpcException);
    });

    it('rejects more than 10 periods', async () => {
      const periods = Array.from({ length: 11 }, (_, i) => ({
        periodNumber: i + 1,
        startTime: '08:00',
        endTime: '08:50',
      }));

      await expect(
        service.replace({ actor, batchGroup: BatchGroup.GROUP_1, periods }),
      ).rejects.toThrow(RpcException);
    });

    it('rejects non-sequential period numbers', async () => {
      const periods = [
        { periodNumber: 1, startTime: '08:50', endTime: '09:40' },
        { periodNumber: 3, startTime: '09:40', endTime: '10:30' }, // Missing 2
      ];

      await expect(
        service.replace({ actor, batchGroup: BatchGroup.GROUP_1, periods }),
      ).rejects.toThrow(RpcException);

      try {
        await service.replace({ actor, batchGroup: BatchGroup.GROUP_1, periods });
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.getError().message).toContain('Period numbers must be sequential');
      }
    });

    it('rejects period where endTime is before or equal to startTime', async () => {
      const periods = [
        { periodNumber: 1, startTime: '09:40', endTime: '08:50' },
      ];

      try {
        await service.replace({ actor, batchGroup: BatchGroup.GROUP_1, periods });
        fail('Should have thrown');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.getError().message).toContain('must be strictly after startTime');
      }
    });

    it('rejects overlapping periods', async () => {
      const periods = [
        { periodNumber: 1, startTime: '08:50', endTime: '09:40' },
        { periodNumber: 2, startTime: '09:30', endTime: '10:20' }, // Overlaps with P1
      ];

      try {
        await service.replace({ actor, batchGroup: BatchGroup.GROUP_1, periods });
        fail('Should have thrown');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.getError().message).toContain('overlaps with period');
      }
    });

    it('rejects multiple lunchAfter true periods', async () => {
      const periods = [
        { periodNumber: 1, startTime: '08:50', endTime: '09:40', lunchAfter: true },
        { periodNumber: 2, startTime: '09:40', endTime: '10:30', lunchAfter: true },
      ];

      try {
        await service.replace({ actor, batchGroup: BatchGroup.GROUP_1, periods });
        fail('Should have thrown');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.getError().message).toContain('Only one period can have lunchAfter set to true');
      }
    });

    it('successfully replaces valid contiguous periods in transaction with audit', async () => {
      const validPeriods = [
        { periodNumber: 1, startTime: '08:50', endTime: '09:40', lunchAfter: false },
        { periodNumber: 2, startTime: '09:40', endTime: '10:30', lunchAfter: false },
        { periodNumber: 3, startTime: '10:40', endTime: '11:30', lunchAfter: false },
        { periodNumber: 4, startTime: '11:30', endTime: '12:20', lunchAfter: true },
        { periodNumber: 5, startTime: '13:10', endTime: '14:00', lunchAfter: false },
      ];

      mockPrisma.bellSchedule.findUnique.mockResolvedValue({
        id: 'sched-1',
        batchGroup: 'GROUP_1',
        name: 'Group 1 Schedule',
      });
      mockPrisma.bellSchedule.findUniqueOrThrow.mockResolvedValue({
        id: 'sched-1',
        batchGroup: 'GROUP_1',
        name: 'Group 1 Schedule',
        createdAt: new Date(),
        updatedAt: new Date(),
        periods: validPeriods.map((p, idx) => ({ ...p, id: `p-${idx + 1}` })),
      });

      const res = await service.replace({
        actor,
        batchGroup: BatchGroup.GROUP_1,
        periods: validPeriods,
      });

      expect(res.periods).toHaveLength(5);
      expect(mockPrisma.bellPeriod.deleteMany).toHaveBeenCalledWith({ where: { scheduleId: 'sched-1' } });
      expect(mockPrisma.bellPeriod.createMany).toHaveBeenCalled();
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'BELL_SCHEDULE_REPLACE',
          entityType: 'BellSchedule',
          entityId: 'sched-1',
        }),
        expect.anything(),
      );
    });
  });
});
