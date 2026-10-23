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
        findFirst: jest.fn(),
        create: jest.fn(),
      },
      bellPeriod: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      $queryRaw: jest.fn().mockResolvedValue([
        { id: '4050de98-707b-405c-98be-9b3c17a46b9e', name: 'Group 1' },
      ]),
      $transaction: jest.fn((callback) => callback(mockPrisma)),
    };

    service = new BellScheduleService(mockPrisma, mockAudit, clockService);
  });

  describe('get', () => {
    it('returns mapped schedule when found', async () => {
      mockPrisma.bellSchedule.findFirst.mockResolvedValue({
        id: 'sched-1',
        batchGroup: 'GROUP_1',
        batchGroupId: '4050de98-707b-405c-98be-9b3c17a46b9e',
        batchGroupName: 'Group 1',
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
      mockPrisma.bellSchedule.findFirst.mockResolvedValue(null);

      try {
        await service.get(BatchGroup.GROUP_1);
        fail('Should have thrown NOT_FOUND');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.NOT_FOUND);
      }
    });
  });

  describe('replace', () => {
    it('rejects empty periods array', async () => {
      try {
        await service.replace({
          actor,
          batchGroup: BatchGroup.GROUP_1,
          periods: [],
        });
        fail('Should have thrown VALIDATION_FAILED');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.VALIDATION_FAILED);
      }
    });

    it('rejects non-contiguous period numbers', async () => {
      try {
        await service.replace({
          actor,
          batchGroup: BatchGroup.GROUP_1,
          periods: [
            { periodNumber: 1, startTime: '08:50', endTime: '09:40' },
            { periodNumber: 3, startTime: '09:40', endTime: '10:30' },
          ],
        });
        fail('Should have thrown VALIDATION_FAILED');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.getError().message).toContain('Period numbers must be sequential');
      }
    });

    it('rejects endTime not after startTime', async () => {
      try {
        await service.replace({
          actor,
          batchGroup: BatchGroup.GROUP_1,
          periods: [
            { periodNumber: 1, startTime: '09:40', endTime: '08:50' },
          ],
        });
        fail('Should have thrown VALIDATION_FAILED');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.getError().message).toContain('must be strictly after');
      }
    });

    it('rejects overlapping period times', async () => {
      try {
        await service.replace({
          actor,
          batchGroup: BatchGroup.GROUP_1,
          periods: [
            { periodNumber: 1, startTime: '08:50', endTime: '09:50' },
            { periodNumber: 2, startTime: '09:40', endTime: '10:30' },
          ],
        });
        fail('Should have thrown VALIDATION_FAILED');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.getError().message).toContain('overlaps with period');
      }
    });

    it('rejects multiple lunchAfter markers', async () => {
      try {
        await service.replace({
          actor,
          batchGroup: BatchGroup.GROUP_1,
          periods: [
            { periodNumber: 1, startTime: '08:50', endTime: '09:40', lunchAfter: true },
            { periodNumber: 2, startTime: '09:40', endTime: '10:30', lunchAfter: true },
          ],
        });
        fail('Should have thrown VALIDATION_FAILED');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.getError().message).toContain('Only one period can have lunchAfter');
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

      mockPrisma.bellSchedule.findFirst.mockResolvedValue({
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

  describe('copy', () => {
    it('copies schedule from source to target group and records audit', async () => {
      const sourceSchedule = {
        id: 'sched-src',
        batchGroupId: 'grp-src',
        name: 'Source Schedule',
        periods: [
          { id: 'p-1', periodNumber: 1, startTime: '08:50', endTime: '09:40', lunchAfter: false },
          { id: 'p-2', periodNumber: 2, startTime: '09:40', endTime: '10:30', lunchAfter: true },
        ],
      };

      mockPrisma.bellSchedule.findFirst
        .mockResolvedValueOnce(sourceSchedule) // source lookup
        .mockResolvedValueOnce(null); // target lookup

      mockPrisma.bellSchedule.create.mockResolvedValue({
        id: 'sched-tgt',
        batchGroupId: 'grp-tgt',
        name: 'Group Bell Schedule',
      });

      mockPrisma.bellSchedule.findUniqueOrThrow.mockResolvedValue({
        id: 'sched-tgt',
        batchGroupId: 'grp-tgt',
        name: 'Group Bell Schedule',
        createdAt: new Date(),
        updatedAt: new Date(),
        periods: sourceSchedule.periods,
      });

      const res = await service.copy({
        actor,
        sourceGroupId: 'grp-src',
        targetGroupId: 'grp-tgt',
      });

      expect(mockPrisma.bellPeriod.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({ periodNumber: 1, startTime: '08:50' }),
          expect.objectContaining({ periodNumber: 2, lunchAfter: true }),
        ]),
      });
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'BELL_SCHEDULE_COPY',
          entityType: 'BellSchedule',
        }),
        expect.anything(),
      );
      expect(res.id).toBe('sched-tgt');
    });
  });
});
