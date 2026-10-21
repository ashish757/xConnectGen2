import { RpcException } from '@nestjs/microservices';
import { Role } from '@xconnect/contracts';
import { AttendancePolicyService, DEFAULT_POLICY_ID } from './attendance-policy.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PrismaAttendanceSessionChecker } from '../lecture/interfaces/attendance-session-checker.interface';
import { AttendanceAdminController } from './attendance-admin.controller';

describe('Attendance Policy & Session Checker (Task A9)', () => {
  let policyService: AttendancePolicyService;
  let checker: PrismaAttendanceSessionChecker;
  let adminController: AttendanceAdminController;
  let mockPrisma: any;
  let mockAuditService: any;

  const mockActor = {
    userId: '11111111-1111-4111-8111-111111111111',
    role: Role.SUPER_ADMIN,
  };

  const defaultPolicyRow = {
    id: DEFAULT_POLICY_ID,
    exemptExcludedFromTotal: true,
    leaveCountsAsPresent: false,
    minimumPercentage: 75.0,
    maxBackdateDays: 30,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(() => {
    mockPrisma = {
      attendancePolicy: {
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      attendanceSession: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
      },
    };

    mockAuditService = {
      record: jest.fn().mockResolvedValue({ id: 'audit-uuid-1' }),
    };

    policyService = new AttendancePolicyService(
      mockPrisma as unknown as PrismaService,
      mockAuditService as unknown as AuditService,
    );

    checker = new PrismaAttendanceSessionChecker(
      mockPrisma as unknown as PrismaService,
    );

    const mockMarkingService = {} as any;
    adminController = new AttendanceAdminController(policyService, mockMarkingService);
  });

  describe('AttendancePolicyService', () => {
    it('getPolicy returns existing policy row if present', async () => {
      mockPrisma.attendancePolicy.findFirst.mockResolvedValue(defaultPolicyRow);

      const result = await policyService.getPolicy();
      expect(result).toEqual({
        id: DEFAULT_POLICY_ID,
        exemptExcludedFromTotal: true,
        leaveCountsAsPresent: false,
        minimumPercentage: 75,
        maxBackdateDays: 30,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
      expect(mockPrisma.attendancePolicy.create).not.toHaveBeenCalled();
    });

    it('getPolicy creates default policy if table is empty', async () => {
      mockPrisma.attendancePolicy.findFirst.mockResolvedValue(null);
      mockPrisma.attendancePolicy.create.mockResolvedValue(defaultPolicyRow);

      const result = await policyService.getPolicy();
      expect(mockPrisma.attendancePolicy.create).toHaveBeenCalledWith({
        data: {
          id: DEFAULT_POLICY_ID,
          exemptExcludedFromTotal: true,
          leaveCountsAsPresent: false,
          minimumPercentage: 75.0,
          maxBackdateDays: 30,
        },
      });
      expect(result.id).toBe(DEFAULT_POLICY_ID);
    });

    it('updatePolicy rejects minimumPercentage < 0', async () => {
      await expect(
        policyService.updatePolicy(mockActor, { minimumPercentage: -5 }),
      ).rejects.toThrow(RpcException);
    });

    it('updatePolicy rejects minimumPercentage > 100', async () => {
      await expect(
        policyService.updatePolicy(mockActor, { minimumPercentage: 105 }),
      ).rejects.toThrow(RpcException);
    });

    it('updatePolicy rejects maxBackdateDays < 1', async () => {
      await expect(
        policyService.updatePolicy(mockActor, { maxBackdateDays: 0 }),
      ).rejects.toThrow(RpcException);
    });

    it('updatePolicy rejects maxBackdateDays > 365', async () => {
      await expect(
        policyService.updatePolicy(mockActor, { maxBackdateDays: 400 }),
      ).rejects.toThrow(RpcException);
    });

    it('updatePolicy updates policy successfully and records audit entry', async () => {
      mockPrisma.attendancePolicy.findFirst.mockResolvedValue(defaultPolicyRow);

      const updatedRow = {
        ...defaultPolicyRow,
        minimumPercentage: 80.0,
        maxBackdateDays: 14,
        updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      };
      mockPrisma.attendancePolicy.update.mockResolvedValue(updatedRow);

      const result = await policyService.updatePolicy(mockActor, {
        minimumPercentage: 80.0,
        maxBackdateDays: 14,
      });

      expect(result.minimumPercentage).toBe(80);
      expect(result.maxBackdateDays).toBe(14);
      expect(mockAuditService.record).toHaveBeenCalledWith({
        actor: mockActor,
        action: 'ATTENDANCE_POLICY_UPDATE',
        entityType: 'AttendancePolicy',
        entityId: DEFAULT_POLICY_ID,
        summary: expect.stringContaining('min: 80%'),
        changes: expect.arrayContaining([
          { field: 'minimumPercentage', from: 75, to: 80 },
          { field: 'maxBackdateDays', from: 30, to: 14 },
        ]),
      });
    });
  });

  describe('PrismaAttendanceSessionChecker', () => {
    it('hasAttendanceSession returns false when session does not exist', async () => {
      mockPrisma.attendanceSession.findUnique.mockResolvedValue(null);

      const res = await checker.hasAttendanceSession('lec-uuid-1');
      expect(res).toBe(false);
      expect(mockPrisma.attendanceSession.findUnique).toHaveBeenCalledWith({
        where: { lectureId: 'lec-uuid-1' },
        select: { id: true },
      });
    });

    it('hasAttendanceSession returns true when session exists', async () => {
      mockPrisma.attendanceSession.findUnique.mockResolvedValue({ id: 'sess-uuid-1' });

      const res = await checker.hasAttendanceSession('lec-uuid-1');
      expect(res).toBe(true);
    });

    it('hasAnyAttendanceSession returns set of matching lecture IDs', async () => {
      mockPrisma.attendanceSession.findMany.mockResolvedValue([
        { lectureId: 'lec-uuid-1' },
        { lectureId: 'lec-uuid-3' },
      ]);

      const res = await checker.hasAnyAttendanceSession([
        'lec-uuid-1',
        'lec-uuid-2',
        'lec-uuid-3',
      ]);
      expect(res).toEqual(new Set(['lec-uuid-1', 'lec-uuid-3']));
    });

    it('hasAnyAttendanceSession returns empty set for empty input without DB query', async () => {
      const res = await checker.hasAnyAttendanceSession([]);
      expect(res).toEqual(new Set());
      expect(mockPrisma.attendanceSession.findMany).not.toHaveBeenCalled();
    });
  });

  describe('AttendanceAdminController', () => {
    it('getPolicy forwards to policyService.getPolicy', async () => {
      mockPrisma.attendancePolicy.findFirst.mockResolvedValue(defaultPolicyRow);

      const res = await adminController.getPolicy(mockActor);
      expect(res.minimumPercentage).toBe(75);
    });

    it('updatePolicy forwards to policyService.updatePolicy', async () => {
      mockPrisma.attendancePolicy.findFirst.mockResolvedValue(defaultPolicyRow);
      mockPrisma.attendancePolicy.update.mockResolvedValue({
        ...defaultPolicyRow,
        minimumPercentage: 85,
      });

      const res = await adminController.updatePolicy(
        { minimumPercentage: 85 },
        mockActor,
      );
      expect(res.minimumPercentage).toBe(85);
    });
  });
});
