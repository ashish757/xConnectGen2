import { SecurityEventService } from './security-event.service';
import { PrismaService } from '../prisma/prisma.service';
import { SecurityEventType } from '@xconnect/contracts';

describe('SecurityEventService', () => {
  let service: SecurityEventService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      securityEvent: {
        create: jest.fn().mockResolvedValue({ id: 'event-1' }),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        deleteMany: jest.fn().mockResolvedValue({ count: 5 }),
      },
      $transaction: jest.fn().mockImplementation((fn: any) =>
        fn({
          $executeRawUnsafe: jest.fn().mockResolvedValue(1),
          securityEvent: {
            deleteMany: jest.fn().mockResolvedValue({ count: 5 }),
          },
        }),
      ),
    };

    service = new SecurityEventService(prisma as unknown as PrismaService);
  });

  describe('record', () => {
    it('sanitizes userId to null for LOGIN_FAILURE to avoid storing mistyped identifiers', async () => {
      await service.record({
        eventType: SecurityEventType.LOGIN_FAILURE,
        userId: 'some-user-or-identifier',
        ipAddress: '192.168.1.1',
        details: { reason: 'bad_password', password: 'secret-password' },
      });

      expect(prisma.securityEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          eventType: SecurityEventType.LOGIN_FAILURE,
          userId: null,
          ipAddress: '192.168.1.1',
          details: { reason: 'bad_password' }, // password stripped
        }),
      });
    });

    it('records userId for LOGIN_SUCCESS and other non-failure events', async () => {
      await service.record({
        eventType: SecurityEventType.LOGIN_SUCCESS,
        userId: 'user-123',
        ipAddress: '10.0.0.1',
        details: { role: 'STUDENT' },
      });

      expect(prisma.securityEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          eventType: SecurityEventType.LOGIN_SUCCESS,
          userId: 'user-123',
          ipAddress: '10.0.0.1',
          details: { role: 'STUDENT' },
        }),
      });
    });

    it('does not throw when prisma create fails', async () => {
      prisma.securityEvent.create.mockRejectedValueOnce(new Error('DB Error'));

      await expect(
        service.record({
          eventType: SecurityEventType.LOGIN_SUCCESS,
          userId: 'user-123',
        }),
      ).resolves.not.toThrow();
    });
  });

  describe('list', () => {
    it('applies pagination and filters', async () => {
      const mockItems = [
        {
          id: 'e1',
          eventType: 'LOGIN_SUCCESS',
          userId: 'u1',
          ipAddress: '127.0.0.1',
          userAgent: 'Mozilla',
          details: null,
          createdAt: new Date('2026-10-22T10:00:00Z'),
        },
      ];
      prisma.securityEvent.count.mockResolvedValueOnce(1);
      prisma.securityEvent.findMany.mockResolvedValueOnce(mockItems);

      const result = await service.list({
        eventType: SecurityEventType.LOGIN_SUCCESS,
        page: 2,
        pageSize: 10,
      });

      expect(result.total).toBe(1);
      expect(result.page).toBe(2);
      expect(result.pageSize).toBe(10);
      expect(result.items.length).toBe(1);
      expect(prisma.securityEvent.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { eventType: SecurityEventType.LOGIN_SUCCESS },
          skip: 10,
          take: 10,
        }),
      );
    });
  });

  describe('getSummary', () => {
    it('aggregates event counts and recent items', async () => {
      prisma.securityEvent.count
        .mockResolvedValueOnce(10) // success
        .mockResolvedValueOnce(3) // failure
        .mockResolvedValueOnce(1) // lockout
        .mockResolvedValueOnce(2) // refresh reuse
        .mockResolvedValueOnce(4); // password changed

      prisma.securityEvent.findMany.mockResolvedValueOnce([]);

      const summary = await service.getSummary();

      expect(summary.loginSuccessCount).toBe(10);
      expect(summary.loginFailureCount).toBe(3);
      expect(summary.lockoutCount).toBe(1);
      expect(summary.refreshReuseCount).toBe(2);
      expect(summary.passwordChangedCount).toBe(4);
      expect(summary.recentEvents).toEqual([]);
    });
  });

  describe('purgePastRetention', () => {
    it('sets transaction purge setting and executes deleteMany', async () => {
      const count = await service.purgePastRetention(90);
      expect(count).toBe(5);
      expect(prisma.$transaction).toHaveBeenCalled();
    });
  });
});
