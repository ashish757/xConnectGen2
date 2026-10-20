import { CredentialService } from './credential.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ErrorCode,
  Role,
  CredentialStatus,
} from '@xconnect/contracts';
import { hashPassword } from '../common/password.util';

describe('CredentialService', () => {
  let service: CredentialService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      credential: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        deleteMany: jest.fn(),
      },
      refreshSession: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    service = new CredentialService(mockPrisma as unknown as PrismaService);
  });

  describe('create', () => {
    it('creates a credential and returns response without hash', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue(null);
      mockPrisma.credential.create.mockImplementation(({ data }: any) =>
        Promise.resolve({
          id: 'cred-1',
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      );

      const res = await service.create({
        userId: 'user-1',
        loginIdentifier: '  Student001  ',
        role: Role.STUDENT,
        initialPassword: 'InitialP@ssword123',
        mustResetPassword: true,
      });

      expect(res.userId).toBe('user-1');
      expect(res.loginIdentifier).toBe('Student001');
      expect(res.role).toBe(Role.STUDENT);
      expect(res.mustResetPassword).toBe(true);
      expect(res.status).toBe(CredentialStatus.ACTIVE);
      expect((res as any).passwordHash).toBeUndefined();

      expect(mockPrisma.credential.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'user-1',
            loginIdentifier: 'Student001',
            loginKey: 'student001',
            mustResetPassword: true,
            status: 'ACTIVE',
          }),
        }),
      );
    });

    it('returns existing credential idempotently if same userId, loginKey, and role', async () => {
      const existingDate = new Date();
      mockPrisma.credential.findUnique.mockResolvedValue({
        id: 'cred-1',
        userId: 'user-1',
        loginIdentifier: 'Student001',
        loginKey: 'student001',
        role: Role.STUDENT,
        mustResetPassword: true,
        status: CredentialStatus.ACTIVE,
        createdAt: existingDate,
        updatedAt: existingDate,
      });

      const res = await service.create({
        userId: 'user-1',
        loginIdentifier: 'student001',
        role: Role.STUDENT,
        initialPassword: 'DifferentPassword123!',
      });

      expect(res.userId).toBe('user-1');
      expect(res.loginIdentifier).toBe('Student001');
      expect(res.role).toBe(Role.STUDENT);
      expect(mockPrisma.credential.create).not.toHaveBeenCalled();
      expect(mockPrisma.credential.update).not.toHaveBeenCalled();
    });

    it('throws CONFLICT if same userId has different loginKey or different role', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue({
        id: 'cred-1',
        userId: 'user-1',
        loginKey: 'student001',
        role: Role.STUDENT,
      });

      await expect(
        service.create({
          userId: 'user-1',
          loginIdentifier: 'different002',
          role: Role.STUDENT,
          initialPassword: 'InitialP@ssword123',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.CONFLICT }),
      });
    });

    it('throws CONFLICT if loginKey already used by another userId', async () => {
      mockPrisma.credential.findUnique
        .mockResolvedValueOnce(null) // findUnique by userId
        .mockResolvedValueOnce({
          id: 'cred-2',
          userId: 'user-2',
          loginKey: 'student001',
        }); // findUnique by loginKey

      await expect(
        service.create({
          userId: 'user-3',
          loginIdentifier: 'STUDENT001',
          role: Role.STUDENT,
          initialPassword: 'InitialP@ssword123',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.CONFLICT }),
      });
    });
  });

  describe('verify', () => {
    it('returns userId, role, and mustResetPassword on successful login', async () => {
      const hashed = await hashPassword('ValidP@ssword123');
      mockPrisma.credential.findUnique.mockResolvedValue({
        id: 'cred-1',
        userId: 'user-1',
        role: Role.STUDENT,
        loginKey: 'student001',
        passwordHash: hashed,
        status: 'ACTIVE',
        failedAttempts: 2,
        lockedUntil: null,
        mustResetPassword: true,
      });
      mockPrisma.credential.update.mockResolvedValue({});

      const res = await service.verify({
        identifier: '  STUDENT001  ',
        password: 'ValidP@ssword123',
      });

      expect(res.userId).toBe('user-1');
      expect(res.role).toBe(Role.STUDENT);
      expect(res.mustResetPassword).toBe(true);
      expect((res as any).passwordHash).toBeUndefined();

      expect(mockPrisma.credential.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'cred-1' },
          data: expect.objectContaining({
            failedAttempts: 0,
            lockedUntil: null,
          }),
        }),
      );
    });

    it('throws AUTHENTICATION_FAILED on unknown identifier with dummy hash check', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue(null);

      await expect(
        service.verify({
          identifier: 'nonexistent@college.edu',
          password: 'AnyPassword123!',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Invalid credentials',
        }),
      });
    });

    it('throws AUTHENTICATION_FAILED and increments failedAttempts on wrong password', async () => {
      const hashed = await hashPassword('CorrectPassword123');
      mockPrisma.credential.findUnique.mockResolvedValue({
        id: 'cred-1',
        userId: 'user-1',
        role: Role.STUDENT,
        loginKey: 'student001',
        passwordHash: hashed,
        status: 'ACTIVE',
        failedAttempts: 1,
        lockedUntil: null,
      });
      mockPrisma.credential.update.mockResolvedValue({});

      await expect(
        service.verify({
          identifier: 'student001',
          password: 'WrongPassword!',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Invalid credentials',
        }),
      });

      expect(mockPrisma.credential.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'cred-1' },
          data: expect.objectContaining({
            failedAttempts: 2,
            lockedUntil: null,
          }),
        }),
      );
    });

    it('sets lockedUntil on the 5th consecutive failure (lockout progression)', async () => {
      const hashed = await hashPassword('CorrectPassword123');
      mockPrisma.credential.findUnique.mockResolvedValue({
        id: 'cred-1',
        userId: 'user-1',
        role: Role.STUDENT,
        loginKey: 'student001',
        passwordHash: hashed,
        status: 'ACTIVE',
        failedAttempts: 4,
        lockedUntil: null,
      });
      mockPrisma.credential.update.mockResolvedValue({});

      await expect(
        service.verify({
          identifier: 'student001',
          password: 'WrongPassword!',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
        }),
      });

      const updateCall = mockPrisma.credential.update.mock.calls[0][0];
      expect(updateCall.data.failedAttempts).toBe(5);
      expect(updateCall.data.lockedUntil).toBeInstanceOf(Date);
      // lockedUntil should be ~1 min in future
      expect(updateCall.data.lockedUntil.getTime()).toBeGreaterThan(Date.now());
    });

    it('rejects even the correct password while account is locked', async () => {
      const hashed = await hashPassword('CorrectPassword123');
      const lockedDate = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes in the future
      mockPrisma.credential.findUnique.mockResolvedValue({
        id: 'cred-1',
        userId: 'user-1',
        role: Role.STUDENT,
        loginKey: 'student001',
        passwordHash: hashed,
        status: 'ACTIVE',
        failedAttempts: 5,
        lockedUntil: lockedDate,
      });

      await expect(
        service.verify({
          identifier: 'student001',
          password: 'CorrectPassword123',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Invalid credentials',
        }),
      });
    });

    it('throws AUTHENTICATION_FAILED if account status is INACTIVE', async () => {
      const hashed = await hashPassword('CorrectPassword123');
      mockPrisma.credential.findUnique.mockResolvedValue({
        id: 'cred-1',
        userId: 'user-1',
        role: Role.STUDENT,
        loginKey: 'student001',
        passwordHash: hashed,
        status: 'INACTIVE',
        failedAttempts: 0,
        lockedUntil: null,
      });

      await expect(
        service.verify({
          identifier: 'student001',
          password: 'CorrectPassword123',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Invalid credentials',
        }),
      });
    });
  });

  describe('reset-password', () => {
    it('successfully resets password, sets mustResetPassword true, and clears lock/attempts', async () => {
      const oldHash = await hashPassword('OldPassword123!');
      mockPrisma.credential.findUnique.mockResolvedValue({
        id: 'cred-1',
        userId: 'user-1',
        loginKey: 'student001',
        passwordHash: oldHash,
        failedAttempts: 5,
        lockedUntil: new Date(Date.now() + 60000),
      });
      mockPrisma.credential.update.mockResolvedValue({});

      const res = await service.resetPassword({
        userId: 'user-1',
        temporaryPassword: 'NewTemporaryPassword123!',
      });

      expect(res.userId).toBe('user-1');
      expect(res.mustResetPassword).toBe(true);

      expect(mockPrisma.credential.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-1' },
          data: expect.objectContaining({
            mustResetPassword: true,
            failedAttempts: 0,
            lockedUntil: null,
          }),
        }),
      );
    });

    it('throws NOT_FOUND if userId does not exist', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue(null);

      await expect(
        service.resetPassword({
          userId: 'unknown-id',
          temporaryPassword: 'NewTemporaryPassword123!',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.NOT_FOUND }),
      });
    });

    it('throws VALIDATION_FAILED if temporary password equals login identifier', async () => {
      const oldHash = await hashPassword('OldPassword123!');
      mockPrisma.credential.findUnique.mockResolvedValue({
        id: 'cred-1',
        userId: 'user-1',
        loginKey: 'student001',
        passwordHash: oldHash,
      });

      await expect(
        service.resetPassword({
          userId: 'user-1',
          temporaryPassword: 'student001',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.VALIDATION_FAILED }),
      });
    });

    it('throws VALIDATION_FAILED if temporary password equals current password', async () => {
      const oldHash = await hashPassword('SamePassword123!');
      mockPrisma.credential.findUnique.mockResolvedValue({
        id: 'cred-1',
        userId: 'user-1',
        loginKey: 'student001',
        passwordHash: oldHash,
      });

      await expect(
        service.resetPassword({
          userId: 'user-1',
          temporaryPassword: 'SamePassword123!',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.VALIDATION_FAILED }),
      });
    });
  });

  describe('changePassword', () => {
    it('successfully changes password and sets mustResetPassword false', async () => {
      const currentHash = await hashPassword('CurrentPassword123!');
      mockPrisma.credential.findUnique.mockResolvedValue({
        id: 'cred-1',
        userId: 'user-1',
        loginKey: 'teacher001',
        passwordHash: currentHash,
        mustResetPassword: true,
      });
      mockPrisma.credential.update.mockResolvedValue({});

      const res = await service.changePassword({
        userId: 'user-1',
        currentPassword: 'CurrentPassword123!',
        newPassword: 'BrandNewPassword123!',
      });

      expect(res.userId).toBe('user-1');
      expect(res.mustResetPassword).toBe(false);

      expect(mockPrisma.credential.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-1' },
          data: expect.objectContaining({
            mustResetPassword: false,
            failedAttempts: 0,
            lockedUntil: null,
          }),
        }),
      );
    });

    it('throws AUTHENTICATION_FAILED if current password is wrong', async () => {
      const currentHash = await hashPassword('CurrentPassword123!');
      mockPrisma.credential.findUnique.mockResolvedValue({
        id: 'cred-1',
        userId: 'user-1',
        loginKey: 'teacher001',
        passwordHash: currentHash,
      });

      await expect(
        service.changePassword({
          userId: 'user-1',
          currentPassword: 'WrongCurrentPassword!',
          newPassword: 'BrandNewPassword123!',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
        }),
      });
    });

    it('throws VALIDATION_FAILED if new password equals current password', async () => {
      const currentHash = await hashPassword('CurrentPassword123!');
      mockPrisma.credential.findUnique.mockResolvedValue({
        id: 'cred-1',
        userId: 'user-1',
        loginKey: 'teacher001',
        passwordHash: currentHash,
      });

      await expect(
        service.changePassword({
          userId: 'user-1',
          currentPassword: 'CurrentPassword123!',
          newPassword: 'CurrentPassword123!',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.VALIDATION_FAILED }),
      });
    });

    it('throws VALIDATION_FAILED if new password equals login identifier', async () => {
      const currentHash = await hashPassword('CurrentPassword123!');
      mockPrisma.credential.findUnique.mockResolvedValue({
        id: 'cred-1',
        userId: 'user-1',
        loginKey: 'teacher001',
        passwordHash: currentHash,
      });

      await expect(
        service.changePassword({
          userId: 'user-1',
          currentPassword: 'CurrentPassword123!',
          newPassword: 'teacher001',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.VALIDATION_FAILED }),
      });
    });
  });

  describe('setStatus', () => {
    it('updates status to INACTIVE', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'user-1',
        status: 'ACTIVE',
      });
      mockPrisma.credential.update.mockResolvedValue({
        userId: 'user-1',
        status: 'INACTIVE',
      });

      const res = await service.setStatus({
        userId: 'user-1',
        status: CredentialStatus.INACTIVE,
      });

      expect(res.status).toBe(CredentialStatus.INACTIVE);
      expect(mockPrisma.credential.update).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        data: { status: CredentialStatus.INACTIVE },
      });
    });

    it('throws NOT_FOUND for unknown userId', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue(null);

      await expect(
        service.setStatus({
          userId: 'unknown-id',
          status: CredentialStatus.INACTIVE,
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.NOT_FOUND }),
      });
    });
  });

  describe('updateIdentifier', () => {
    it('updates loginIdentifier, loginKey and revokes sessions on change', async () => {
      mockPrisma.credential.findUnique
        .mockResolvedValueOnce({
          userId: 'user-1',
          loginIdentifier: 'OldIdentifier',
          loginKey: 'oldidentifier',
        }) // findUnique for user
        .mockResolvedValueOnce(null); // findUnique for new loginKey

      await service.updateIdentifier({
        userId: 'user-1',
        loginIdentifier: 'NewIdentifier',
      });

      expect(mockPrisma.credential.update).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        data: {
          loginIdentifier: 'NewIdentifier',
          loginKey: 'newidentifier',
        },
      });

      expect(mockPrisma.refreshSession.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', revokedAt: null },
        data: expect.objectContaining({
          revokedReason: 'ADMIN',
        }),
      });
    });

    it('no-op if identifier is unchanged', async () => {
      mockPrisma.credential.findUnique
        .mockResolvedValueOnce({
          userId: 'user-1',
          loginIdentifier: 'SameIdentifier',
          loginKey: 'sameidentifier',
        })
        .mockResolvedValueOnce({
          userId: 'user-1',
          loginIdentifier: 'SameIdentifier',
          loginKey: 'sameidentifier',
        });

      await service.updateIdentifier({
        userId: 'user-1',
        loginIdentifier: 'SameIdentifier',
      });

      expect(mockPrisma.credential.update).not.toHaveBeenCalled();
      expect(mockPrisma.refreshSession.updateMany).not.toHaveBeenCalled();
    });

    it('throws CONFLICT if new loginKey is used by another user', async () => {
      mockPrisma.credential.findUnique
        .mockResolvedValueOnce({
          userId: 'user-1',
          loginIdentifier: 'OldIdentifier',
          loginKey: 'oldidentifier',
        })
        .mockResolvedValueOnce({
          userId: 'user-2',
          loginIdentifier: 'TakenIdentifier',
          loginKey: 'takenidentifier',
        });

      await expect(
        service.updateIdentifier({
          userId: 'user-1',
          loginIdentifier: 'TakenIdentifier',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.CONFLICT }),
      });
    });

    it('throws NOT_FOUND if userId does not exist', async () => {
      mockPrisma.credential.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.updateIdentifier({
          userId: 'unknown-id',
          loginIdentifier: 'NewIdentifier',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.NOT_FOUND }),
      });
    });
  });
});
