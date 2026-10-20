import { AuditService } from './audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditAction, ErrorCode, Role } from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';
import { DepartmentService } from '../department/department.service';
import { StudentService } from '../student/student.service';
import { of } from 'rxjs';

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
    department?: any;
    student?: any;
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
    it('should mask sensitive information and persist entry via prisma client', async () => {
      const now = new Date();
      prisma.auditEntry.create.mockImplementation(async ({ data }) => ({
        id: 'audit-entry-1',
        occurredAt: now,
        ...data,
      }));

      const result = await auditService.record({
        actor: mockActor,
        action: AuditAction.STUDENT_CREATED,
        entityType: 'Student',
        entityId: 'student-uuid-1',
        summary: 'Created student with phone 9876543210 and email student@example.com with password secret123',
        changes: [
          { field: 'phone', from: null, to: '9876543210' },
          { field: 'email', from: null, to: 'student@example.com' },
          { field: 'temporaryPassword', from: null, to: 'supersecret' },
        ],
      });

      expect(prisma.auditEntry.create).toHaveBeenCalledTimes(1);
      const callData = prisma.auditEntry.create.mock.calls[0][0].data;

      // Sensitive fields must be masked
      expect(callData.summary).toContain('******3210');
      expect(callData.summary).toContain('s***@example.com');
      expect(callData.summary).toContain('[redacted]');
      expect(callData.summary).not.toContain('9876543210');
      expect(callData.summary).not.toContain('secret123');

      expect(callData.changes).toEqual([
        { field: 'phone', from: null, to: '******3210' },
        { field: 'email', from: null, to: 's***@example.com' },
        { field: 'temporaryPassword', from: null, to: '[redacted]' },
      ]);

      expect(result.id).toBe('audit-entry-1');
      expect(result.actorId).toBe(mockActor.userId);
      expect(result.action).toBe(AuditAction.STUDENT_CREATED);
    });

    it('should use provided transaction client tx when provided', async () => {
      const txPrisma = {
        auditEntry: {
          create: jest.fn().mockResolvedValue({
            id: 'tx-audit-1',
            occurredAt: new Date(),
            actorId: mockActor.userId,
            actorRole: mockActor.role,
            action: AuditAction.DEPARTMENT_CREATED,
            entityType: 'Department',
            entityId: 'dept-1',
            summary: 'Dept created',
            changes: null,
          }),
        },
      };

      await auditService.record(
        {
          actor: mockActor,
          action: AuditAction.DEPARTMENT_CREATED,
          entityType: 'Department',
          entityId: 'dept-1',
          summary: 'Dept created',
        },
        txPrisma as any,
      );

      expect(txPrisma.auditEntry.create).toHaveBeenCalledTimes(1);
      expect(prisma.auditEntry.create).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it('should list audit entries ordered by occurredAt DESC with pagination and filters', async () => {
      const mockItems = [
        {
          id: 'audit-1',
          occurredAt: new Date('2026-10-20T10:00:00Z'),
          actorId: mockActor.userId,
          actorRole: Role.SUPER_ADMIN,
          action: AuditAction.STUDENT_CREATED,
          entityType: 'Student',
          entityId: 'student-1',
          summary: 'Created student',
          changes: null,
        },
      ];

      prisma.auditEntry.count.mockResolvedValue(1);
      prisma.auditEntry.findMany.mockResolvedValue(mockItems);

      const result = await auditService.list({
        actor: mockActor,
        actorId: mockActor.userId,
        entityType: 'Student',
        entityId: 'student-1',
        action: AuditAction.STUDENT_CREATED,
        from: '2026-10-01T00:00:00Z',
        to: '2026-10-20T23:59:59Z',
        page: 1,
        pageSize: 10,
      });

      expect(prisma.auditEntry.count).toHaveBeenCalledWith({
        where: {
          actorId: mockActor.userId,
          entityType: 'Student',
          entityId: 'student-1',
          action: AuditAction.STUDENT_CREATED,
          occurredAt: {
            gte: new Date('2026-10-01T00:00:00Z'),
            lte: new Date('2026-10-20T23:59:59Z'),
          },
        },
      });

      expect(prisma.auditEntry.findMany).toHaveBeenCalledWith({
        where: {
          actorId: mockActor.userId,
          entityType: 'Student',
          entityId: 'student-1',
          action: AuditAction.STUDENT_CREATED,
          occurredAt: {
            gte: new Date('2026-10-01T00:00:00Z'),
            lte: new Date('2026-10-20T23:59:59Z'),
          },
        },
        skip: 0,
        take: 10,
        orderBy: { occurredAt: 'desc' },
      });

      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
      expect(result.pageSize).toBe(10);
    });

    it('should clamp pageSize to 100 max', async () => {
      prisma.auditEntry.count.mockResolvedValue(0);
      prisma.auditEntry.findMany.mockResolvedValue([]);

      await auditService.list({
        actor: mockActor,
        pageSize: 500,
      });

      expect(prisma.auditEntry.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 100,
        }),
      );
    });
  });

  describe('get', () => {
    it('should return the audit entry when found', async () => {
      const mockEntry = {
        id: 'audit-uuid-1',
        occurredAt: new Date('2026-10-20T10:00:00Z'),
        actorId: mockActor.userId,
        actorRole: Role.SUPER_ADMIN,
        action: AuditAction.BATCH_CREATED,
        entityType: 'Batch',
        entityId: 'batch-1',
        summary: 'Created batch',
        changes: null,
      };

      prisma.auditEntry.findUnique.mockResolvedValue(mockEntry);

      const result = await auditService.get('audit-uuid-1');
      expect(result.id).toBe('audit-uuid-1');
      expect(result.action).toBe(AuditAction.BATCH_CREATED);
    });

    it('should throw RpcException with NOT_FOUND if entry does not exist', async () => {
      prisma.auditEntry.findUnique.mockResolvedValue(null);

      await expect(auditService.get('non-existent-id')).rejects.toThrow(
        RpcException,
      );

      try {
        await auditService.get('non-existent-id');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.NOT_FOUND);
      }
    });
  });

  describe('Transactional atomicity & fallback', () => {
    it('should rollback transaction if audit write fails inside transactional operation', async () => {
      const mockDeptPrisma: any = {
        department: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({
            id: 'dept-123',
            name: 'Physics',
            code: 'PHY',
          }),
        },
        auditEntry: {
          create: jest.fn().mockRejectedValue(new Error('DB Trigger blocked insert or disk full')),
        },
      };
      mockDeptPrisma.$transaction = jest.fn(async (cb: (tx: any) => Promise<any>) => cb(mockDeptPrisma));

      const failingAuditService = new AuditService(mockDeptPrisma as any);
      const departmentService = new DepartmentService(
        mockDeptPrisma as any,
        failingAuditService,
      );

      await expect(
        departmentService.create({
          actor: mockActor,
          name: 'Physics',
          code: 'PHY',
        }),
      ).rejects.toThrow('DB Trigger blocked insert or disk full');

      expect(mockDeptPrisma.department.create).toHaveBeenCalled();
      expect(mockDeptPrisma.auditEntry.create).toHaveBeenCalled();
    });

    it('should not record audit if entity creation fails before audit call', async () => {
      const mockDeptPrisma: any = {
        department: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockRejectedValue(new Error('Unique constraint violation')),
        },
        auditEntry: {
          create: jest.fn(),
        },
      };
      mockDeptPrisma.$transaction = jest.fn(async (cb: (tx: any) => Promise<any>) => cb(mockDeptPrisma));

      const workingAuditService = new AuditService(mockDeptPrisma as any);
      const departmentService = new DepartmentService(
        mockDeptPrisma as any,
        workingAuditService,
      );

      await expect(
        departmentService.create({
          actor: mockActor,
          name: 'Physics',
          code: 'PHY',
        }),
      ).rejects.toThrow('Unique constraint violation');

      expect(mockDeptPrisma.auditEntry.create).not.toHaveBeenCalled();
    });

    it('should succeed with operation even if audit write fails for non-transactional operations', async () => {
      const mockStudentPrisma = {
        student: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'student-1',
            userId: 'auth-user-1',
            name: 'John Doe',
            status: 'ACTIVE',
            provisioningStatus: 'PROVISIONED',
            phone: '9876543210',
            admissionNumber: 'ADM001',
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        },
      };

      const mockAuthClient = {
        send: jest.fn().mockReturnValue(
          of({
            userId: 'auth-user-1',
          }),
        ),
      };

      const failingAudit = {
        record: jest.fn().mockRejectedValue(new Error('Audit DB unreachable')),
      };

      const studentService = new StudentService(
        mockStudentPrisma as any,
        mockAuthClient as any,
        failingAudit as any,
      );

      const result = await studentService.resetCredentials('student-1', mockActor);

      expect(result.id).toBe('student-1');
      expect(failingAudit.record).toHaveBeenCalled();
    });
  });
});
