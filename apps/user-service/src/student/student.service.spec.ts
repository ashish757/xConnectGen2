import { StudentService } from './student.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AUTH_PATTERNS,
  BatchStatus,
  ErrorCode,
  ProvisioningStatus,
  Role,
  SubGroup,
  UserStatus,
} from '@xconnect/contracts';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { of, throwError } from 'rxjs';

describe('StudentService', () => {
  let service: StudentService;
  let prisma: {
    student: {
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
      count: jest.Mock;
      findMany: jest.Mock;
    };
    batch: {
      findUnique: jest.Mock;
    };
  };
  let authClient: {
    send: jest.Mock;
  };

  const mockActor = {
    userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    role: Role.SUPER_ADMIN,
  };

  const sampleStudent = {
    id: 'student-1',
    admissionNumber: '21CS001',
    name: 'John Doe',
    phone: '+91 9876543210',
    collegeEmail: 'johndoe@college.edu',
    batchId: 'batch-1',
    subGroup: SubGroup.G1,
    status: UserStatus.ACTIVE,
    provisioningStatus: ProvisioningStatus.PENDING,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    prisma = {
      student: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
      },
      batch: {
        findUnique: jest.fn(),
      },
    };
    authClient = {
      send: jest.fn(),
    };
    service = new StudentService(
      prisma as unknown as PrismaService,
      authClient as unknown as ClientProxy,
    );
  });

  describe('create', () => {
    it('should create profile as PENDING, call authClient, and update to PROVISIONED on success', async () => {
      prisma.batch.findUnique.mockResolvedValue({
        id: 'batch-1',
        code: 'CSE11',
        status: BatchStatus.ACTIVE,
      });
      prisma.student.findFirst.mockResolvedValue(null);
      prisma.student.create.mockResolvedValue(sampleStudent);
      authClient.send.mockReturnValue(of({ success: true }));
      prisma.student.update.mockResolvedValue({
        ...sampleStudent,
        provisioningStatus: ProvisioningStatus.PROVISIONED,
      });

      const result = await service.create({
        actor: mockActor,
        admissionNumber: '21CS001',
        name: 'John Doe',
        phone: '+91 9876543210',
        collegeEmail: 'johndoe@college.edu',
        batchId: 'batch-1',
        subGroup: SubGroup.G1,
      });

      // Step 1: Created as PENDING
      expect(prisma.student.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          admissionNumber: '21CS001',
          provisioningStatus: ProvisioningStatus.PENDING,
        }),
      });

      // Step 2: Auth called with last 10 digits of phone
      expect(authClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.CREDENTIAL.CREATE,
        {
          userId: 'student-1',
          loginIdentifier: '21CS001',
          role: Role.STUDENT,
          initialPassword: '9876543210',
          recoveryEmail: 'johndoe@college.edu',
          mustResetPassword: true,
        },
      );

      // Step 3: Marked PROVISIONED
      expect(prisma.student.update).toHaveBeenCalledWith({
        where: { id: 'student-1' },
        data: { provisioningStatus: ProvisioningStatus.PROVISIONED },
      });

      expect(result.id).toBe('student-1');
      expect(result.provisioningStatus).toBe(ProvisioningStatus.PROVISIONED);
    });

    it('should cleanup by deleting PENDING profile if auth-service returns CONFLICT', async () => {
      prisma.batch.findUnique.mockResolvedValue({
        id: 'batch-1',
        code: 'CSE11',
        status: BatchStatus.ACTIVE,
      });
      prisma.student.findFirst.mockResolvedValue(null);
      prisma.student.create.mockResolvedValue(sampleStudent);
      authClient.send.mockReturnValue(
        throwError(() => ({
          code: ErrorCode.CONFLICT,
          message: 'Credential already exists',
        })),
      );
      prisma.student.delete.mockResolvedValue(sampleStudent);

      await expect(
        service.create({
          actor: mockActor,
          admissionNumber: '21CS001',
          name: 'John Doe',
          phone: '+91 9876543210',
          collegeEmail: 'johndoe@college.edu',
          batchId: 'batch-1',
        }),
      ).rejects.toThrow(RpcException);

      expect(prisma.student.delete).toHaveBeenCalledWith({
        where: { id: 'student-1' },
      });
      expect(prisma.student.update).not.toHaveBeenCalled();
    });

    it('should leave profile PENDING and throw PROVISIONING_FAILED if auth-service fails with other error', async () => {
      prisma.batch.findUnique.mockResolvedValue({
        id: 'batch-1',
        code: 'CSE11',
        status: BatchStatus.ACTIVE,
      });
      prisma.student.findFirst.mockResolvedValue(null);
      prisma.student.create.mockResolvedValue(sampleStudent);
      authClient.send.mockReturnValue(
        throwError(() => new Error('Connection timeout to auth-service')),
      );

      try {
        await service.create({
          actor: mockActor,
          admissionNumber: '21CS001',
          name: 'John Doe',
          phone: '+91 9876543210',
          collegeEmail: 'johndoe@college.edu',
          batchId: 'batch-1',
        });
        fail('Expected RpcException');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.PROVISIONING_FAILED);
      }

      // Profile is NOT deleted and NOT updated to PROVISIONED
      expect(prisma.student.delete).not.toHaveBeenCalled();
      expect(prisma.student.update).not.toHaveBeenCalled();
    });

    it('should reject student creation if batch is inactive', async () => {
      prisma.batch.findUnique.mockResolvedValue({
        id: 'batch-1',
        code: 'CSE11',
        status: BatchStatus.INACTIVE,
      });

      try {
        await service.create({
          actor: mockActor,
          admissionNumber: '21CS001',
          name: 'John Doe',
          phone: '9876543210',
          collegeEmail: 'johndoe@college.edu',
          batchId: 'batch-1',
        });
        fail('Expected RpcException');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.getError().message).toContain('not active');
      }
    });

    it('should throw CONFLICT on duplicate admission number or college email', async () => {
      prisma.batch.findUnique.mockResolvedValue({
        id: 'batch-1',
        code: 'CSE11',
        status: BatchStatus.ACTIVE,
      });
      prisma.student.findFirst.mockResolvedValue({
        id: 'existing',
        admissionNumber: '21CS001',
        collegeEmail: 'other@college.edu',
      });

      try {
        await service.create({
          actor: mockActor,
          admissionNumber: '21CS001',
          name: 'John Doe',
          phone: '9876543210',
          collegeEmail: 'johndoe@college.edu',
          batchId: 'batch-1',
        });
        fail('Expected RpcException');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.CONFLICT);
      }
    });
  });

  describe('provision', () => {
    it('should retry provisioning for PENDING student and update to PROVISIONED', async () => {
      prisma.student.findUnique.mockResolvedValue({
        ...sampleStudent,
        provisioningStatus: ProvisioningStatus.PENDING,
      });
      authClient.send.mockReturnValue(of({ success: true }));
      prisma.student.update.mockResolvedValue({
        ...sampleStudent,
        provisioningStatus: ProvisioningStatus.PROVISIONED,
      });

      const result = await service.provision('student-1');

      expect(authClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.CREDENTIAL.CREATE,
        {
          userId: 'student-1',
          loginIdentifier: '21CS001',
          role: Role.STUDENT,
          initialPassword: '9876543210',
          recoveryEmail: 'johndoe@college.edu',
          mustResetPassword: true,
        },
      );
      expect(prisma.student.update).toHaveBeenCalledWith({
        where: { id: 'student-1' },
        data: { provisioningStatus: ProvisioningStatus.PROVISIONED },
      });
      expect(result.provisioningStatus).toBe(ProvisioningStatus.PROVISIONED);
    });

    it('should be idempotent: return unchanged without calling auth if already PROVISIONED', async () => {
      prisma.student.findUnique.mockResolvedValue({
        ...sampleStudent,
        provisioningStatus: ProvisioningStatus.PROVISIONED,
      });

      const result = await service.provision('student-1');

      expect(authClient.send).not.toHaveBeenCalled();
      expect(prisma.student.update).not.toHaveBeenCalled();
      expect(result.provisioningStatus).toBe(ProvisioningStatus.PROVISIONED);
    });

    it('should throw PROVISIONING_FAILED if retry provisioning fails', async () => {
      prisma.student.findUnique.mockResolvedValue({
        ...sampleStudent,
        provisioningStatus: ProvisioningStatus.PENDING,
      });
      authClient.send.mockReturnValue(
        throwError(() => new Error('Service unavailable')),
      );

      try {
        await service.provision('student-1');
        fail('Expected RpcException');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.PROVISIONING_FAILED);
      }
      expect(prisma.student.update).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('should call auth-service first when admissionNumber changes, then update profile', async () => {
      prisma.student.findUnique.mockResolvedValue({
        ...sampleStudent,
        admissionNumber: '21CS001',
      });
      prisma.student.findFirst.mockResolvedValue(null);
      authClient.send.mockReturnValue(of({ success: true }));
      prisma.student.update.mockResolvedValue({
        ...sampleStudent,
        admissionNumber: '21CS999',
      });

      const result = await service.update({
        actor: mockActor,
        id: 'student-1',
        admissionNumber: '21CS999',
      });

      expect(authClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.CREDENTIAL.UPDATE_IDENTIFIER,
        {
          userId: 'student-1',
          loginIdentifier: '21CS999',
        },
      );
      expect(prisma.student.update).toHaveBeenCalledWith({
        where: { id: 'student-1' },
        data: { admissionNumber: '21CS999' },
      });
      expect(result.admissionNumber).toBe('21CS999');
    });

    it('should call auth-service first when collegeEmail changes', async () => {
      prisma.student.findUnique.mockResolvedValue(sampleStudent);
      prisma.student.findFirst.mockResolvedValue(null);
      authClient.send.mockReturnValue(of({ success: true }));
      prisma.student.update.mockResolvedValue({
        ...sampleStudent,
        collegeEmail: 'newemail@college.edu',
      });

      await service.update({
        actor: mockActor,
        id: 'student-1',
        collegeEmail: 'newemail@college.edu',
      });

      expect(authClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.CREDENTIAL.UPDATE_RECOVERY_EMAIL,
        {
          userId: 'student-1',
          recoveryEmail: 'newemail@college.edu',
        },
      );
    });

    it('update ordering: failure in auth-service leaves profile unchanged in Prisma', async () => {
      prisma.student.findUnique.mockResolvedValue(sampleStudent);
      prisma.student.findFirst.mockResolvedValue(null);
      authClient.send.mockReturnValue(
        throwError(() => ({
          code: ErrorCode.CONFLICT,
          message: 'Identifier taken in auth',
        })),
      );

      await expect(
        service.update({
          actor: mockActor,
          id: 'student-1',
          admissionNumber: '21CS999',
        }),
      ).rejects.toBeDefined();

      expect(prisma.student.update).not.toHaveBeenCalled();
    });
  });

  describe('setStatus', () => {
    it('should call auth.credential.set-status before updating profile in Prisma', async () => {
      prisma.student.findUnique.mockResolvedValue({
        ...sampleStudent,
        status: UserStatus.ACTIVE,
      });
      authClient.send.mockReturnValue(of({ success: true }));
      prisma.student.update.mockResolvedValue({
        ...sampleStudent,
        status: UserStatus.INACTIVE,
      });

      const result = await service.setStatus('student-1', UserStatus.INACTIVE);

      expect(authClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.CREDENTIAL.SET_STATUS,
        {
          userId: 'student-1',
          status: UserStatus.INACTIVE,
        },
      );
      expect(prisma.student.update).toHaveBeenCalledWith({
        where: { id: 'student-1' },
        data: { status: UserStatus.INACTIVE },
      });
      expect(result.status).toBe(UserStatus.INACTIVE);
    });

    it('should leave profile unchanged if auth set-status fails', async () => {
      prisma.student.findUnique.mockResolvedValue({
        ...sampleStudent,
        status: UserStatus.ACTIVE,
      });
      authClient.send.mockReturnValue(
        throwError(() => new Error('Auth service error')),
      );

      await expect(
        service.setStatus('student-1', UserStatus.INACTIVE),
      ).rejects.toBeDefined();

      expect(prisma.student.update).not.toHaveBeenCalled();
    });
  });

  describe('resetCredentials', () => {
    it('should call auth.credential.reset-password with last 10 digits of phone', async () => {
      prisma.student.findUnique.mockResolvedValue({
        ...sampleStudent,
        phone: '+91-9876543210',
      });
      authClient.send.mockReturnValue(of({ success: true }));

      const result = await service.resetCredentials('student-1');

      expect(authClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.CREDENTIAL.RESET_PASSWORD,
        {
          userId: 'student-1',
          temporaryPassword: '9876543210',
        },
      );
      expect(result.id).toBe('student-1');
    });
  });

  describe('get', () => {
    it('should throw NOT_FOUND for unknown student id', async () => {
      prisma.student.findUnique.mockResolvedValue(null);

      try {
        await service.get('missing-uuid');
        fail('Expected RpcException');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.NOT_FOUND);
      }
    });
  });
});
