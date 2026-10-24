import { TeacherService } from './teacher.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AUTH_PATTERNS,
  ErrorCode,
  ProvisioningStatus,
  Role,
  UserStatus,
} from '@xconnect/contracts';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { Logger } from '@nestjs/common';
import { of, throwError } from 'rxjs';

describe('TeacherService', () => {
  let service: TeacherService;
  let prisma: {
    teacher: {
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
      count: jest.Mock;
      findMany: jest.Mock;
    };
  };
  let authClient: {
    send: jest.Mock;
  };

  const mockActor = {
    userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    role: Role.SUPER_ADMIN,
  };

  const sampleTeacher = {
    id: 'teacher-1',
    name: 'Dr. Jane Smith',
    email: 'janesmith@college.edu',
    employeeId: 'EMP001',
    phone: '9876543210',
    departmentId: 'dept-1',
    status: UserStatus.ACTIVE,
    provisioningStatus: ProvisioningStatus.PENDING,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    prisma = {
      teacher: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
      },
      department: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'dept-1',
          name: 'Computer Science',
          status: 'ACTIVE',
        }),
      },
    } as any;
    authClient = {
      send: jest.fn(),
    };
    service = new TeacherService(
      prisma as unknown as PrismaService,
      authClient as unknown as ClientProxy,
    );
  });

  describe('create', () => {
    it('should create teacher as PENDING, generate 14-char temp password, call auth, mark PROVISIONED, and return temp password once without logging it', async () => {
      const logSpy = jest.spyOn(Logger.prototype, 'log');
      const errorSpy = jest.spyOn(Logger.prototype, 'error');

      prisma.teacher.findFirst.mockResolvedValue(null);
      prisma.teacher.create.mockResolvedValue(sampleTeacher);
      authClient.send.mockReturnValue(of({ success: true }));
      prisma.teacher.update.mockResolvedValue({
        ...sampleTeacher,
        provisioningStatus: ProvisioningStatus.PROVISIONED,
      });

      const result = await service.create({
        actor: mockActor,
        name: 'Dr. Jane Smith',
        email: 'janesmith@college.edu',
        employeeId: 'EMP001',
        phone: '9876543210',
        departmentId: 'dept-1',
      });

      // Step 1: Created as PENDING
      expect(prisma.teacher.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            email: 'janesmith@college.edu',
            provisioningStatus: ProvisioningStatus.PENDING,
          }),
        }),
      );

      // Temporary password is 14 chars with no ambiguous chars
      expect(result.temporaryPassword).toBeDefined();
      expect(result.temporaryPassword).toHaveLength(14);
      expect(result.temporaryPassword).toMatch(
        /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz]{14}$/,
      );

      // Auth called with the generated password
      expect(authClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.CREDENTIAL.CREATE,
        {
          userId: 'teacher-1',
          loginIdentifier: 'janesmith@college.edu',
          role: Role.TEACHER,
          initialPassword: result.temporaryPassword,
          recoveryEmail: 'janesmith@college.edu',
          mustResetPassword: true,
        },
      );

      // Marked PROVISIONED
      expect(prisma.teacher.update).toHaveBeenCalledWith({
        where: { id: 'teacher-1' },
        data: { provisioningStatus: ProvisioningStatus.PROVISIONED },
        include: {
          department: {
            select: { id: true, code: true, name: true },
          },
        },
      });

      expect(result.teacher.id).toBe('teacher-1');
      expect(result.teacher.provisioningStatus).toBe(
        ProvisioningStatus.PROVISIONED,
      );

      // Verify the temporary password was NEVER logged
      const loggedMessages = [
        ...logSpy.mock.calls.map((c) => String(c[0])),
        ...errorSpy.mock.calls.map((c) => String(c[0])),
      ];
      for (const msg of loggedMessages) {
        expect(msg).not.toContain(result.temporaryPassword);
      }

      logSpy.mockRestore();
      errorSpy.mockRestore();
    });

    it('should use provided temporaryPassword when provided and not return it in response', async () => {
      prisma.teacher.findFirst.mockResolvedValue(null);
      prisma.teacher.create.mockResolvedValue(sampleTeacher);
      authClient.send.mockReturnValue(of({ success: true }));
      prisma.teacher.update.mockResolvedValue({
        ...sampleTeacher,
        provisioningStatus: ProvisioningStatus.PROVISIONED,
      });

      const result = await service.create({
        actor: mockActor,
        name: 'Dr. Jane Smith',
        email: 'janesmith@college.edu',
        departmentId: 'dept-1',
        temporaryPassword: 'ProvidedPassword123!',
      });

      expect(authClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.CREDENTIAL.CREATE,
        expect.objectContaining({
          initialPassword: 'ProvidedPassword123!',
        }),
      );
      expect(result.temporaryPassword).toBeUndefined();
    });

    it('should cleanup by deleting PENDING profile if auth-service returns CONFLICT', async () => {
      prisma.teacher.findFirst.mockResolvedValue(null);
      prisma.teacher.create.mockResolvedValue(sampleTeacher);
      authClient.send.mockReturnValue(
        throwError(() => ({
          code: ErrorCode.CONFLICT,
          message: 'Credential conflict',
        })),
      );
      prisma.teacher.delete.mockResolvedValue(sampleTeacher);

      await expect(
        service.create({
          actor: mockActor,
          name: 'Dr. Jane Smith',
          email: 'janesmith@college.edu',
          departmentId: 'dept-1',
        }),
      ).rejects.toThrow(RpcException);

      expect(prisma.teacher.delete).toHaveBeenCalledWith({
        where: { id: 'teacher-1' },
      });
      expect(prisma.teacher.update).not.toHaveBeenCalled();
    });

    it('should leave profile PENDING and throw PROVISIONING_FAILED if auth-service fails', async () => {
      prisma.teacher.findFirst.mockResolvedValue(null);
      prisma.teacher.create.mockResolvedValue(sampleTeacher);
      authClient.send.mockReturnValue(
        throwError(() => new Error('Connection refused')),
      );

      try {
        await service.create({
          actor: mockActor,
          name: 'Dr. Jane Smith',
          email: 'janesmith@college.edu',
          departmentId: 'dept-1',
        });
        fail('Expected RpcException');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.PROVISIONING_FAILED);
      }

      expect(prisma.teacher.delete).not.toHaveBeenCalled();
      expect(prisma.teacher.update).not.toHaveBeenCalled();
    });

    it('should throw CONFLICT on duplicate email or employeeId', async () => {
      prisma.teacher.findFirst.mockResolvedValue({
        id: 'existing',
        email: 'janesmith@college.edu',
        employeeId: 'EMP001',
      });

      try {
        await service.create({
          actor: mockActor,
          name: 'Jane',
          email: 'janesmith@college.edu',
          employeeId: 'EMP002',
          departmentId: 'dept-1',
        });
        fail('Expected RpcException');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.CONFLICT);
      }
    });
  });

  describe('provision', () => {
    it('should retry provisioning for PENDING teacher with new 14-char temp password and update to PROVISIONED', async () => {
      prisma.teacher.findUnique.mockResolvedValue({
        ...sampleTeacher,
        provisioningStatus: ProvisioningStatus.PENDING,
      });
      authClient.send.mockReturnValue(of({ success: true }));
      prisma.teacher.update.mockResolvedValue({
        ...sampleTeacher,
        provisioningStatus: ProvisioningStatus.PROVISIONED,
      });

      const result = await service.provision('teacher-1');

      expect(result.temporaryPassword).toBeDefined();
      expect(result.temporaryPassword).toHaveLength(14);
      expect(authClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.CREDENTIAL.CREATE,
        {
          userId: 'teacher-1',
          loginIdentifier: 'janesmith@college.edu',
          role: Role.TEACHER,
          initialPassword: result.temporaryPassword,
          recoveryEmail: 'janesmith@college.edu',
          mustResetPassword: true,
        },
      );
      expect(prisma.teacher.update).toHaveBeenCalledWith({
        where: { id: 'teacher-1' },
        data: { provisioningStatus: ProvisioningStatus.PROVISIONED },
      });
      expect(result.teacher.provisioningStatus).toBe(
        ProvisioningStatus.PROVISIONED,
      );
    });

    it('should be idempotent: return unchanged without calling auth if already PROVISIONED', async () => {
      prisma.teacher.findUnique.mockResolvedValue({
        ...sampleTeacher,
        provisioningStatus: ProvisioningStatus.PROVISIONED,
      });

      const result = await service.provision('teacher-1');

      expect(authClient.send).not.toHaveBeenCalled();
      expect(prisma.teacher.update).not.toHaveBeenCalled();
      expect(result.temporaryPassword).toBeUndefined();
      expect(result.teacher.provisioningStatus).toBe(
        ProvisioningStatus.PROVISIONED,
      );
    });
  });

  describe('update', () => {
    it('should call auth-service first when email changes, then update profile', async () => {
      prisma.teacher.findUnique.mockResolvedValue(sampleTeacher);
      prisma.teacher.findFirst.mockResolvedValue(null);
      authClient.send.mockReturnValue(of({ success: true }));
      prisma.teacher.update.mockResolvedValue({
        ...sampleTeacher,
        email: 'newemail@college.edu',
      });

      const result = await service.update({
        actor: mockActor,
        id: 'teacher-1',
        email: 'newemail@college.edu',
      });

      expect(authClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.CREDENTIAL.UPDATE_IDENTIFIER,
        {
          userId: 'teacher-1',
          loginIdentifier: 'newemail@college.edu',
        },
      );
      expect(authClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.CREDENTIAL.UPDATE_RECOVERY_EMAIL,
        {
          userId: 'teacher-1',
          recoveryEmail: 'newemail@college.edu',
        },
      );
      expect(prisma.teacher.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'teacher-1' },
          data: { email: 'newemail@college.edu' },
        }),
      );
      expect(result.email).toBe('newemail@college.edu');
    });

    it('update ordering: failure in auth-service leaves profile unchanged in Prisma', async () => {
      prisma.teacher.findUnique.mockResolvedValue(sampleTeacher);
      prisma.teacher.findFirst.mockResolvedValue(null);
      authClient.send.mockReturnValue(
        throwError(() => ({
          code: ErrorCode.CONFLICT,
          message: 'Email already used',
        })),
      );

      await expect(
        service.update({
          actor: mockActor,
          id: 'teacher-1',
          email: 'newemail@college.edu',
        }),
      ).rejects.toBeDefined();

      expect(prisma.teacher.update).not.toHaveBeenCalled();
    });
  });

  describe('setStatus', () => {
    it('should call auth.credential.set-status before updating profile', async () => {
      prisma.teacher.findUnique.mockResolvedValue({
        ...sampleTeacher,
        status: UserStatus.ACTIVE,
      });
      authClient.send.mockReturnValue(of({ success: true }));
      prisma.teacher.update.mockResolvedValue({
        ...sampleTeacher,
        status: UserStatus.INACTIVE,
      });

      const result = await service.setStatus('teacher-1', UserStatus.INACTIVE);

      expect(authClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.CREDENTIAL.SET_STATUS,
        {
          userId: 'teacher-1',
          status: UserStatus.INACTIVE,
        },
      );
      expect(prisma.teacher.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'teacher-1' },
          data: { status: UserStatus.INACTIVE },
        }),
      );
      expect(result.status).toBe(UserStatus.INACTIVE);
    });

    it('should leave profile unchanged if auth set-status fails', async () => {
      prisma.teacher.findUnique.mockResolvedValue({
        ...sampleTeacher,
        status: UserStatus.ACTIVE,
      });
      authClient.send.mockReturnValue(
        throwError(() => new Error('Auth unreachable')),
      );

      await expect(
        service.setStatus('teacher-1', UserStatus.INACTIVE),
      ).rejects.toBeDefined();

      expect(prisma.teacher.update).not.toHaveBeenCalled();
    });
  });

  describe('resetCredentials', () => {
    it('should generate new 14-char temp password, call auth reset-password, return it once, and never log it', async () => {
      const logSpy = jest.spyOn(Logger.prototype, 'log');
      prisma.teacher.findUnique.mockResolvedValue(sampleTeacher);
      authClient.send.mockReturnValue(of({ success: true }));

      const result = await service.resetCredentials('teacher-1');

      expect(result.temporaryPassword).toHaveLength(14);
      expect(authClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.CREDENTIAL.RESET_PASSWORD,
        {
          userId: 'teacher-1',
          temporaryPassword: result.temporaryPassword,
        },
      );
      expect(result.teacher.id).toBe('teacher-1');

      for (const call of logSpy.mock.calls) {
        expect(String(call[0])).not.toContain(result.temporaryPassword);
      }
      logSpy.mockRestore();
    });
  });

  describe('get', () => {
    it('should throw NOT_FOUND for unknown teacher id', async () => {
      prisma.teacher.findUnique.mockResolvedValue(null);

      try {
        await service.get('missing-uuid');
        fail('Expected RpcException');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.NOT_FOUND);
      }
    });
  });

  describe('getOptions', () => {
    it('should return light teacher options without email or phone, defaulting to active', async () => {
      prisma.teacher.findMany.mockResolvedValue([
        {
          id: 't-1',
          name: 'Alice Smith',
          departmentId: 'd-1',
          status: UserStatus.ACTIVE,
          department: { id: 'd-1', code: 'CSE', name: 'Computer Science' },
        },
      ]);

      const result = await service.getOptions({ actor: mockActor });

      expect(prisma.teacher.findMany).toHaveBeenCalledWith({
        where: { status: 'ACTIVE' },
        take: 500,
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          shortCode: true,
          departmentId: true,
          status: true,
          department: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
        },
      });

      expect(result).toEqual([
        {
          id: 't-1',
          name: 'Alice Smith',
          departmentId: 'd-1',
          department: { id: 'd-1', code: 'CSE', name: 'Computer Science' },
          status: UserStatus.ACTIVE,
        },
      ]);
      expect((result[0] as any).email).toBeUndefined();
      expect((result[0] as any).phone).toBeUndefined();
    });

    it('should include inactive teachers when requested, filter by department and name search', async () => {
      prisma.teacher.findMany.mockResolvedValue([
        {
          id: 't-2',
          name: 'Bob Jones',
          departmentId: 'd-2',
          status: UserStatus.INACTIVE,
          department: { id: 'd-2', code: 'ME', name: 'Mechanical' },
        },
      ]);

      const result = await service.getOptions({
        actor: mockActor,
        includeInactive: true,
        departmentId: 'd-2',
        search: 'bob',
        limit: 100,
      });

      expect(prisma.teacher.findMany).toHaveBeenCalledWith({
        where: {
          departmentId: 'd-2',
          OR: [
            { name: { contains: 'bob', mode: 'insensitive' } },
            { shortCode: { contains: 'bob', mode: 'insensitive' } },
          ],
        },
        take: 100,
        orderBy: { name: 'asc' },
        select: expect.any(Object),
      });

      expect(result[0].name).toBe('Bob Jones');
      expect(result[0].status).toBe(UserStatus.INACTIVE);
    });

    it('should cap the limit at 500', async () => {
      prisma.teacher.findMany.mockResolvedValue([]);

      await service.getOptions({
        actor: mockActor,
        limit: 9999,
      });

      expect(prisma.teacher.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 500,
        }),
      );
    });
  });
});
