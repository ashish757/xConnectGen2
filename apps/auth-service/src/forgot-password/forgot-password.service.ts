import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { RpcException } from '@nestjs/microservices';
import { ErrorCode, RevokeReason, Role } from '@xconnect/contracts';
import {
  generateSixDigitOtp,
  hashOtp,
  looksLikeEmail,
  verifyOtpHmac,
} from '../common/otp.util';
import { hashPassword, verifyPassword } from '../common/password.util';
import { MAIL_PROVIDER, MailProvider } from '../mail/mail.interface';
import { PrismaService } from '../prisma/prisma.service';
import { SecurityEventService } from '../security-event/security-event.service';
import { SecurityEventType } from '@xconnect/contracts';
import { ForgotPasswordRequestDto } from './dto/forgot-password-request.dto';
import { ForgotPasswordResetDto } from './dto/forgot-password-reset.dto';

@Injectable()
export class ForgotPasswordService {
  private readonly logger = new Logger(ForgotPasswordService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(MAIL_PROVIDER) private readonly mailProvider: MailProvider,
    private readonly securityEvents?: SecurityEventService,
  ) {}

  async processRequest(dto: ForgotPasswordRequestDto): Promise<void> {
    try {
      const loginKey = dto.identifier.trim().toLowerCase();
      const credential = await this.prisma.credential.findUnique({
        where: { loginKey },
      });

      if (!credential || credential.status !== 'ACTIVE') {
        return;
      }

      if (dto.allowedRoles && !dto.allowedRoles.includes(credential.role as Role)) {
        return;
      }

      let targetEmail: string | null = credential.recoveryEmail;
      if (!targetEmail && credential.role === Role.TEACHER && looksLikeEmail(credential.loginIdentifier)) {
        targetEmail = credential.loginIdentifier.trim().toLowerCase();
      }

      if (!targetEmail) {
        return;
      }

      // Rate limit check: at most 3 requests per hour and at least 60 seconds between requests
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      const recentCount = await this.prisma.passwordResetOtp.count({
        where: {
          userId: credential.userId,
          createdAt: { gte: oneHourAgo },
        },
      });

      if (recentCount >= 3) {
        this.logger.warn(`Password reset rate limit (3/hr) reached for userId: ${credential.userId}`);
        return;
      }

      const latestOtp = await this.prisma.passwordResetOtp.findFirst({
        where: { userId: credential.userId },
        orderBy: { createdAt: 'desc' },
      });

      if (latestOtp && Date.now() - latestOtp.createdAt.getTime() < 60 * 1000) {
        this.logger.warn(`Password reset rate limit (60s) reached for userId: ${credential.userId}`);
        return;
      }

      // Invalidate all earlier unused OTPs for this user
      await this.prisma.passwordResetOtp.updateMany({
        where: {
          userId: credential.userId,
          usedAt: null,
        },
        data: {
          usedAt: new Date(),
        },
      });

      // Generate OTP and store HMAC-SHA256 hash
      const rawOtp = generateSixDigitOtp();
      const otpHash = hashOtp(rawOtp);
      const lifetimeMinutes = process.env.OTP_LIFETIME_MINUTES
        ? parseInt(process.env.OTP_LIFETIME_MINUTES, 10)
        : 10;
      const expiresAt = new Date(Date.now() + lifetimeMinutes * 60 * 1000);

      await this.prisma.passwordResetOtp.create({
        data: {
          userId: credential.userId,
          otpHash,
          expiresAt,
          attempts: 0,
        },
      });

      const subject = 'Your Password Reset Verification Code';
      const body = `Your password reset verification code is: ${rawOtp}\n\nThis code is valid for ${lifetimeMinutes} minutes. If you did not request a password reset, please ignore this email.`;

      await this.mailProvider.send(targetEmail, subject, body);
      this.logger.log(`Password reset code dispatched for userId: ${credential.userId}`);

      await this.securityEvents?.record({
        eventType: SecurityEventType.PASSWORD_RESET_REQUESTED,
        userId: credential.userId,
      });
    } catch (err: any) {
      // Catch and log errors safely without revealing the OTP
      this.logger.error(`Error processing password reset request: ${err?.message || err}`);
    }
  }

  async resetPassword(dto: ForgotPasswordResetDto): Promise<void> {
    const loginKey = dto.identifier.trim().toLowerCase();
    const credential = await this.prisma.credential.findUnique({
      where: { loginKey },
    });

    const genericError = new RpcException({
      code: ErrorCode.INVALID_OR_EXPIRED_CODE,
      message: 'Invalid or expired code',
    });

    if (!credential || credential.status !== 'ACTIVE') {
      throw genericError;
    }

    if (dto.allowedRoles && !dto.allowedRoles.includes(credential.role as Role)) {
      throw genericError;
    }

    // Find the latest OTP record for this user
    const otp = await this.prisma.passwordResetOtp.findFirst({
      where: { userId: credential.userId },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp) {
      throw genericError;
    }

    if (otp.usedAt !== null) {
      throw genericError;
    }

    if (otp.expiresAt < new Date()) {
      throw genericError;
    }

    if (otp.attempts >= 5) {
      throw genericError;
    }

    // Verify OTP code with timing-safe HMAC check
    const isMatch = verifyOtpHmac(dto.otp, otp.otpHash);
    if (!isMatch) {
      await this.prisma.passwordResetOtp.update({
        where: { id: otp.id },
        data: { attempts: { increment: 1 } },
      });
      throw genericError;
    }

    // Verify password policy
    if (dto.newPassword.length < 8 || dto.newPassword.length > 128) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Password must be between 8 and 128 characters',
      });
    }

    if (dto.newPassword.toLowerCase() === credential.loginKey) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Password cannot be the same as the login identifier',
      });
    }

    const isSameAsCurrent = await verifyPassword(
      credential.passwordHash,
      dto.newPassword,
    );
    if (isSameAsCurrent) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Password must differ from the current password',
      });
    }

    const newHash = await hashPassword(dto.newPassword);

    // Mark OTP used, update credential, and revoke ALL sessions of the user
    await this.prisma.$transaction([
      this.prisma.passwordResetOtp.update({
        where: { id: otp.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.credential.update({
        where: { userId: credential.userId },
        data: {
          passwordHash: newHash,
          mustResetPassword: false,
          failedAttempts: 0,
          lockedUntil: null,
        },
      }),
      this.prisma.refreshSession.updateMany({
        where: { userId: credential.userId, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revokedReason: RevokeReason.PASSWORD_CHANGED,
        },
      }),
    ]);

    this.logger.log(`Password reset completed successfully for userId: ${credential.userId}`);

    await this.securityEvents?.record({
      eventType: SecurityEventType.PASSWORD_RESET_COMPLETED,
      userId: credential.userId,
    });
  }

  @Cron(CronExpression.EVERY_HOUR)
  async cleanupOldOtps(): Promise<number> {
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const result = await this.prisma.passwordResetOtp.deleteMany({
      where: {
        createdAt: { lt: oneDayAgo },
      },
    });

    if (result.count > 0) {
      this.logger.log(`Cleaned up ${result.count} expired OTP records`);
    }

    return result.count;
  }
}
