import { ErrorCode, RevokeReason, Role } from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';
import { ConsoleMailProvider } from '../mail/console-mail.provider';
import { SmtpMailProvider } from '../mail/smtp-mail.provider';
import { hashOtp } from '../common/otp.util';
import { hashPassword } from '../common/password.util';
import { ForgotPasswordService } from './forgot-password.service';

describe('ForgotPasswordService', () => {
  let service: ForgotPasswordService;
  let mockPrisma: any;
  let mockMailProvider: any;

  beforeEach(() => {
    process.env.OTP_HMAC_SECRET = 'test-otp-hmac-secret-32-bytes-long!';
    process.env.OTP_LIFETIME_MINUTES = '10';

    mockMailProvider = {
      send: jest.fn().mockResolvedValue(undefined),
    };

    mockPrisma = {
      credential: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      passwordResetOtp: {
        count: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      refreshSession: {
        updateMany: jest.fn(),
      },
      $transaction: jest.fn((promises) => Promise.all(promises)),
    };

    service = new ForgotPasswordService(mockPrisma, mockMailProvider);
  });

  describe('processRequest (Forgot Password Request)', () => {
    it('should generate a 6-digit OTP, store it hashed, and send email to recoveryEmail', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'user-1',
        role: Role.STUDENT,
        loginIdentifier: 'STU1001',
        loginKey: 'stu1001',
        recoveryEmail: 'student@example.com',
        status: 'ACTIVE',
      });
      mockPrisma.passwordResetOtp.count.mockResolvedValue(0);
      mockPrisma.passwordResetOtp.findFirst.mockResolvedValue(null);

      await service.processRequest({ identifier: 'STU1001' });

      // Invalidate earlier OTPs
      expect(mockPrisma.passwordResetOtp.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', usedAt: null },
        data: { usedAt: expect.any(Date) },
      });

      // OTP created and stored hashed
      expect(mockPrisma.passwordResetOtp.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          otpHash: expect.any(String),
          expiresAt: expect.any(Date),
          attempts: 0,
        },
      });

      const createCall = mockPrisma.passwordResetOtp.create.mock.calls[0][0];
      expect(createCall.data.otpHash).toHaveLength(64); // SHA256 hex string

      // Mail sent
      expect(mockMailProvider.send).toHaveBeenCalledWith(
        'student@example.com',
        'Your Password Reset Verification Code',
        expect.stringMatching(/Your password reset verification code is: \d{6}/),
      );

      // Verify the generated OTP matches the stored hash
      const emailBody = mockMailProvider.send.mock.calls[0][2];
      const match = emailBody.match(/\b\d{6}\b/);
      expect(match).not.toBeNull();
      const rawOtp = match[0];
      expect(hashOtp(rawOtp)).toBe(createCall.data.otpHash);
    });

    it('should fallback to loginIdentifier for TEACHER with no recoveryEmail if it looks like an email', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'teacher-1',
        role: Role.TEACHER,
        loginIdentifier: 'prof.smith@college.edu',
        loginKey: 'prof.smith@college.edu',
        recoveryEmail: null,
        status: 'ACTIVE',
      });
      mockPrisma.passwordResetOtp.count.mockResolvedValue(0);
      mockPrisma.passwordResetOtp.findFirst.mockResolvedValue(null);

      await service.processRequest({ identifier: 'prof.smith@college.edu' });

      expect(mockMailProvider.send).toHaveBeenCalledWith(
        'prof.smith@college.edu',
        expect.any(String),
        expect.any(String),
      );
    });

    it('should do nothing for unknown account, inactive account, or wrong role without throwing', async () => {
      // 1. Unknown account
      mockPrisma.credential.findUnique.mockResolvedValue(null);
      await service.processRequest({ identifier: 'unknown@example.com' });
      expect(mockMailProvider.send).not.toHaveBeenCalled();
      expect(mockPrisma.passwordResetOtp.create).not.toHaveBeenCalled();

      // 2. Inactive account
      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'user-2',
        role: Role.STUDENT,
        loginKey: 'inactive@example.com',
        recoveryEmail: 'inactive@example.com',
        status: 'INACTIVE',
      });
      await service.processRequest({ identifier: 'inactive@example.com' });
      expect(mockMailProvider.send).not.toHaveBeenCalled();

      // 3. Wrong role
      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'admin-1',
        role: Role.SUPER_ADMIN,
        loginKey: 'admin@college.edu',
        recoveryEmail: 'admin@college.edu',
        status: 'ACTIVE',
      });
      await service.processRequest({
        identifier: 'admin@college.edu',
        allowedRoles: [Role.STUDENT, Role.TEACHER],
      });
      expect(mockMailProvider.send).not.toHaveBeenCalled();
    });

    it('should rate limit if 3 requests made within 1 hour', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'user-1',
        role: Role.STUDENT,
        loginKey: 'student@example.com',
        recoveryEmail: 'student@example.com',
        status: 'ACTIVE',
      });
      mockPrisma.passwordResetOtp.count.mockResolvedValue(3); // Already 3 in last hour

      await service.processRequest({ identifier: 'student@example.com' });

      expect(mockMailProvider.send).not.toHaveBeenCalled();
      expect(mockPrisma.passwordResetOtp.create).not.toHaveBeenCalled();
    });

    it('should rate limit if request is within 60 seconds of last request', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'user-1',
        role: Role.STUDENT,
        loginKey: 'student@example.com',
        recoveryEmail: 'student@example.com',
        status: 'ACTIVE',
      });
      mockPrisma.passwordResetOtp.count.mockResolvedValue(1);
      mockPrisma.passwordResetOtp.findFirst.mockResolvedValue({
        createdAt: new Date(Date.now() - 30 * 1000), // 30 seconds ago
      });

      await service.processRequest({ identifier: 'student@example.com' });

      expect(mockMailProvider.send).not.toHaveBeenCalled();
      expect(mockPrisma.passwordResetOtp.create).not.toHaveBeenCalled();
    });
  });

  describe('resetPassword', () => {
    const validRawOtp = '456789';
    let validOtpHash: string;
    let oldPasswordHash: string;

    beforeEach(async () => {
      validOtpHash = hashOtp(validRawOtp);
      oldPasswordHash = await hashPassword('OldSecretPass123!');
    });

    it('should reset password successfully, mark OTP used, and revoke all sessions', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'user-1',
        role: Role.STUDENT,
        loginKey: 'student@college.edu',
        passwordHash: oldPasswordHash,
        status: 'ACTIVE',
      });

      mockPrisma.passwordResetOtp.findFirst.mockResolvedValue({
        id: 'otp-id-1',
        userId: 'user-1',
        otpHash: validOtpHash,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        attempts: 0,
        usedAt: null,
      });

      await service.resetPassword({
        identifier: 'student@college.edu',
        otp: validRawOtp,
        newPassword: 'BrandNewSecurePass123!',
      });

      expect(mockPrisma.$transaction).toHaveBeenCalled();
      expect(mockPrisma.passwordResetOtp.update).toHaveBeenCalledWith({
        where: { id: 'otp-id-1' },
        data: { usedAt: expect.any(Date) },
      });
      expect(mockPrisma.credential.update).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        data: {
          passwordHash: expect.any(String),
          mustResetPassword: false,
          failedAttempts: 0,
          lockedUntil: null,
        },
      });
      expect(mockPrisma.refreshSession.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', revokedAt: null },
        data: {
          revokedAt: expect.any(Date),
          revokedReason: RevokeReason.PASSWORD_CHANGED,
        },
      });
    });

    it('should increment attempts and throw INVALID_OR_EXPIRED_CODE on wrong OTP', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'user-1',
        role: Role.STUDENT,
        loginKey: 'student@college.edu',
        passwordHash: oldPasswordHash,
        status: 'ACTIVE',
      });

      mockPrisma.passwordResetOtp.findFirst.mockResolvedValue({
        id: 'otp-id-1',
        userId: 'user-1',
        otpHash: validOtpHash,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        attempts: 1,
        usedAt: null,
      });

      await expect(
        service.resetPassword({
          identifier: 'student@college.edu',
          otp: '000000', // Wrong OTP
          newPassword: 'BrandNewSecurePass123!',
        }),
      ).rejects.toThrow(RpcException);

      expect(mockPrisma.passwordResetOtp.update).toHaveBeenCalledWith({
        where: { id: 'otp-id-1' },
        data: { attempts: { increment: 1 } },
      });
    });

    it('should throw INVALID_OR_EXPIRED_CODE when attempts >= 5', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'user-1',
        role: Role.STUDENT,
        loginKey: 'student@college.edu',
        passwordHash: oldPasswordHash,
        status: 'ACTIVE',
      });

      mockPrisma.passwordResetOtp.findFirst.mockResolvedValue({
        id: 'otp-id-1',
        userId: 'user-1',
        otpHash: validOtpHash,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        attempts: 5, // Invalidated due to 5 wrong attempts
        usedAt: null,
      });

      await expect(
        service.resetPassword({
          identifier: 'student@college.edu',
          otp: validRawOtp,
          newPassword: 'BrandNewSecurePass123!',
        }),
      ).rejects.toThrow(RpcException);
    });

    it('should throw INVALID_OR_EXPIRED_CODE when OTP is expired', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'user-1',
        role: Role.STUDENT,
        loginKey: 'student@college.edu',
        passwordHash: oldPasswordHash,
        status: 'ACTIVE',
      });

      mockPrisma.passwordResetOtp.findFirst.mockResolvedValue({
        id: 'otp-id-1',
        userId: 'user-1',
        otpHash: validOtpHash,
        expiresAt: new Date(Date.now() - 1000), // Expired
        attempts: 0,
        usedAt: null,
      });

      await expect(
        service.resetPassword({
          identifier: 'student@college.edu',
          otp: validRawOtp,
          newPassword: 'BrandNewSecurePass123!',
        }),
      ).rejects.toThrow(RpcException);
    });

    it('should throw INVALID_OR_EXPIRED_CODE when OTP is already used', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'user-1',
        role: Role.STUDENT,
        loginKey: 'student@college.edu',
        passwordHash: oldPasswordHash,
        status: 'ACTIVE',
      });

      mockPrisma.passwordResetOtp.findFirst.mockResolvedValue({
        id: 'otp-id-1',
        userId: 'user-1',
        otpHash: validOtpHash,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        attempts: 0,
        usedAt: new Date(), // Already used
      });

      await expect(
        service.resetPassword({
          identifier: 'student@college.edu',
          otp: validRawOtp,
          newPassword: 'BrandNewSecurePass123!',
        }),
      ).rejects.toThrow(RpcException);
    });

    it('should throw VALIDATION_FAILED when password policy fails and not mark OTP used', async () => {
      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'user-1',
        role: Role.STUDENT,
        loginKey: 'student@college.edu',
        passwordHash: oldPasswordHash,
        status: 'ACTIVE',
      });

      mockPrisma.passwordResetOtp.findFirst.mockResolvedValue({
        id: 'otp-id-1',
        userId: 'user-1',
        otpHash: validOtpHash,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        attempts: 0,
        usedAt: null,
      });

      // Same as login identifier
      await expect(
        service.resetPassword({
          identifier: 'student@college.edu',
          otp: validRawOtp,
          newPassword: 'student@college.edu',
        }),
      ).rejects.toMatchObject({
        error: { code: ErrorCode.VALIDATION_FAILED },
      });

      expect(mockPrisma.passwordResetOtp.update).not.toHaveBeenCalled();
    });
  });

  describe('Cleanup of old OTPs', () => {
    it('should delete OTP rows older than 24 hours', async () => {
      mockPrisma.passwordResetOtp.deleteMany.mockResolvedValue({ count: 5 });

      const count = await service.cleanupOldOtps();
      expect(count).toBe(5);
      expect(mockPrisma.passwordResetOtp.deleteMany).toHaveBeenCalledWith({
        where: {
          createdAt: { lt: expect.any(Date) },
        },
      });
    });
  });

  describe('MailProvider rules', () => {
    it('ConsoleMailProvider should print in development and throw in production', async () => {
      const consoleProvider = new ConsoleMailProvider();
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();

      process.env.NODE_ENV = 'development';
      await consoleProvider.send('user@example.com', 'Subject', 'Body with OTP 123456');
      expect(consoleSpy).toHaveBeenCalled();

      process.env.NODE_ENV = 'production';
      await expect(
        consoleProvider.send('user@example.com', 'Subject', 'Body with OTP 123456'),
      ).rejects.toThrow('ConsoleMailProvider is only allowed when NODE_ENV is development');

      consoleSpy.mockRestore();
    });
  });
});
