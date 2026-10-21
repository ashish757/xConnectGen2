import { AuditService } from './audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditAction, ErrorCode, Role } from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';

describe('AuditService', () => {
  let auditService: AuditService;
  let prisma: {
    auditEntry: {
      create: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
    };
    $transaction: jest.Mock;
  };

  const mockActor = {
    userId: '11111111-1111-1111-1111-111111111111',
    role: Role.SUPER_ADMIN,
  };

  beforeEach(() => {
    prisma = {
      auditEntry: {
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
      },
      $transaction: jest.fn(async (cb) => {
        if (typeof cb === 'function') {
          return cb(prisma);
        }
        return Promise.all(cb);
      }),
    };
    auditService = new AuditService(prisma as unknown as PrismaService);
  });

  describe('record', () => {
    it('should mask sensitive info and persist entry via prisma client', async () => {
      const now = new Date();
      prisma.auditEntry.create.mockImplementation(async ({ data }) => ({
        id: 'audit-entry-1',
        occurredAt: now,
        ...data,
      }));

      const result = await auditService.record({
        actor: mockActor,
        action: 'SUBJECT_CREATED',
        entityType: 'Subject',
        entityId: 'sub-uuid-1',
        summary: 'Created subject with phone 9876543210 and password secret123',
      });

      expect(prisma.auditEntry.create).toHaveBeenCalledTimes(1);
      expect(result.summary).toContain('[redacted]');
      expect(result.summary).not.toContain('secret123');
    });
  });

  describe('list', () => {
    it('should list audit entries with pagination and filters', async () => {
      const now = new Date();
      prisma.auditEntry.count.mockResolvedValue(1);
      prisma.auditEntry.findMany.mockResolvedValue([
        {
          id: 'audit-1',
          occurredAt: now,
          actorId: mockActor.userId,
          actorRole: mockActor.role,
          action: 'SUBJECT_CREATED',
          entityType: 'Subject',
          entityId: 'sub-1',
          summary: 'Created subject',
          changes: null,
        },
      ]);

      const res = await auditService.list({
        actor: mockActor,
        actorId: mockActor.userId,
        entityType: 'Subject',
        page: 1,
        pageSize: 10,
      });

      expect(res.total).toBe(1);
      expect(res.items.length).toBe(1);
      expect(res.items[0].id).toBe('audit-1');
    });
  });

  describe('get', () => {
    it('should return entry if found', async () => {
      const now = new Date();
      prisma.auditEntry.findUnique.mockResolvedValue({
        id: 'audit-1',
        occurredAt: now,
        actorId: mockActor.userId,
        actorRole: mockActor.role,
        action: 'SUBJECT_CREATED',
        entityType: 'Subject',
        entityId: 'sub-1',
        summary: 'Created subject',
        changes: null,
      });

      const res = await auditService.get('audit-1');
      expect(res.id).toBe('audit-1');
    });

    it('should throw RpcException if not found', async () => {
      prisma.auditEntry.findUnique.mockResolvedValue(null);

      await expect(auditService.get('non-existent')).rejects.toThrow(RpcException);
    });
  });
});
