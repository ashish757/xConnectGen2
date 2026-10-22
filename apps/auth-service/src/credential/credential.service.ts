import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  AUTH_PATTERNS,
  CredentialResponse,
  CredentialStatus,
  ErrorCode,
  Role,
  VerifyCredentialsResponse,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCredentialDto } from './dto/create-credential.dto';
import { SetCredentialStatusDto } from './dto/set-credential-status.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyCredentialsDto } from './dto/verify-credentials.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateIdentifierDto } from './dto/update-identifier.dto';
import {
  hashPassword,
  performDummyHashComparison,
  verifyPassword,
} from '../common/password.util';
import { SecurityEventService } from '../security-event/security-event.service';
import { SecurityEventType } from '@xconnect/contracts';

@Injectable()
export class CredentialService {
  private readonly logger = new Logger(CredentialService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly securityEvents?: SecurityEventService,
  ) {}

  async create(dto: CreateCredentialDto): Promise<CredentialResponse> {
    const loginIdentifier = dto.loginIdentifier.trim();
    const loginKey = loginIdentifier.toLowerCase();

    // 1. Check if credential for this userId already exists
    const existingByUserId = await this.prisma.credential.findUnique({
      where: { userId: dto.userId },
    });

    if (existingByUserId) {
      if (
        existingByUserId.loginKey === loginKey &&
        existingByUserId.role === dto.role
      ) {
        // Idempotent: return existing credential without modifying anything
        this.logger.log(
          `Operation: ${AUTH_PATTERNS.CREDENTIAL.CREATE} (idempotent), userId: ${existingByUserId.userId}`,
        );
        return {
          id: existingByUserId.id,
          userId: existingByUserId.userId,
          loginIdentifier: existingByUserId.loginIdentifier,
          role: existingByUserId.role as Role,
          mustResetPassword: existingByUserId.mustResetPassword,
          status: existingByUserId.status as CredentialStatus,
          createdAt: existingByUserId.createdAt.toISOString(),
          updatedAt: existingByUserId.updatedAt.toISOString(),
        };
      }
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Credential already exists for this user with different data',
      });
    }

    // 2. Check if loginKey is already used by another userId
    const existingByLoginKey = await this.prisma.credential.findUnique({
      where: { loginKey },
    });

    if (existingByLoginKey) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Credential already exists for this login identifier',
      });
    }

    const passwordHash = await hashPassword(dto.initialPassword);

    const credential = await this.prisma.credential.create({
      data: {
        userId: dto.userId,
        role: dto.role,
        loginIdentifier,
        loginKey,
        passwordHash,
        mustResetPassword: dto.mustResetPassword ?? true,
        recoveryEmail: dto.recoveryEmail
          ? dto.recoveryEmail.trim().toLowerCase()
          : undefined,
        status: 'ACTIVE',
      },
    });

    this.logger.log(
      `Operation: ${AUTH_PATTERNS.CREDENTIAL.CREATE}, userId: ${credential.userId}`,
    );

    return {
      id: credential.id,
      userId: credential.userId,
      loginIdentifier: credential.loginIdentifier,
      role: credential.role as Role,
      mustResetPassword: credential.mustResetPassword,
      status: credential.status as CredentialStatus,
      createdAt: credential.createdAt.toISOString(),
      updatedAt: credential.updatedAt.toISOString(),
    };
  }

  async setStatus(dto: SetCredentialStatusDto) {
    const existing = await this.prisma.credential.findUnique({
      where: { userId: dto.userId },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Credential not found',
      });
    }

    const updated = await this.prisma.credential.update({
      where: { userId: dto.userId },
      data: { status: dto.status },
    });

    if (dto.status === CredentialStatus.INACTIVE) {
      await this.prisma.refreshSession.updateMany({
        where: { userId: dto.userId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'ADMIN' },
      });
    }

    this.logger.log(
      `Operation: ${AUTH_PATTERNS.CREDENTIAL.SET_STATUS}, userId: ${updated.userId}`,
    );

    return {
      userId: updated.userId,
      status: updated.status as CredentialStatus,
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const credential = await this.prisma.credential.findUnique({
      where: { userId: dto.userId },
    });

    if (!credential) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Credential not found',
      });
    }

    // Password policy check: 8-128 chars, must differ from current password and login identifier
    if (dto.temporaryPassword.length < 8 || dto.temporaryPassword.length > 128) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Password must be between 8 and 128 characters',
      });
    }

    if (dto.temporaryPassword.toLowerCase() === credential.loginKey) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Password cannot be the same as the login identifier',
      });
    }

    const isSameAsCurrent = await verifyPassword(
      credential.passwordHash,
      dto.temporaryPassword,
    );
    if (isSameAsCurrent) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Password must differ from the current password',
      });
    }

    const newHash = await hashPassword(dto.temporaryPassword);

    await this.prisma.credential.update({
      where: { userId: dto.userId },
      data: {
        passwordHash: newHash,
        mustResetPassword: true,
        failedAttempts: 0,
        lockedUntil: null,
      },
    });

    // Revoke all active sessions on admin reset
    await this.prisma.refreshSession.updateMany({
      where: { userId: dto.userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'ADMIN' },
    });

    this.logger.log(
      `Operation: ${AUTH_PATTERNS.CREDENTIAL.RESET_PASSWORD}, userId: ${credential.userId}`,
    );

    return {
      userId: credential.userId,
      mustResetPassword: true,
    };
  }

  async verify(dto: VerifyCredentialsDto): Promise<VerifyCredentialsResponse> {
    const loginKey = dto.identifier.trim().toLowerCase();

    const credential = await this.prisma.credential.findUnique({
      where: { loginKey },
    });

    // Unknown identifier: perform dummy hash check to mitigate timing enumeration
    if (!credential) {
      await performDummyHashComparison(dto.password);
      this.logger.warn(`Operation: ${AUTH_PATTERNS.CREDENTIALS.VERIFY}, failed`);
      await this.securityEvents?.record({
        eventType: SecurityEventType.LOGIN_FAILURE,
        details: { reason: 'unknown_identifier' },
      });
      throw new RpcException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Invalid credentials',
      });
    }

    const now = new Date();

    // Check if account is locked
    if (credential.lockedUntil && credential.lockedUntil.getTime() > now.getTime()) {
      await performDummyHashComparison(dto.password);
      this.logger.warn(
        `Operation: ${AUTH_PATTERNS.CREDENTIALS.VERIFY}, userId: ${credential.userId}, locked`,
      );
      await this.securityEvents?.record({
        eventType: SecurityEventType.LOGIN_FAILURE,
        userId: credential.userId,
        details: { reason: 'account_locked' },
      });
      throw new RpcException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Invalid credentials',
      });
    }

    // Check if account is inactive
    if (credential.status === 'INACTIVE') {
      await performDummyHashComparison(dto.password);
      this.logger.warn(
        `Operation: ${AUTH_PATTERNS.CREDENTIALS.VERIFY}, userId: ${credential.userId}, inactive`,
      );
      await this.securityEvents?.record({
        eventType: SecurityEventType.LOGIN_FAILURE,
        userId: credential.userId,
        details: { reason: 'account_inactive' },
      });
      throw new RpcException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Invalid credentials',
      });
    }

    // Verify password against Argon2id hash
    const isMatch = await verifyPassword(credential.passwordHash, dto.password);

    if (!isMatch) {
      const newAttempts = credential.failedAttempts + 1;
      let lockedUntil: Date | null = null;

      // Lockout progression from 5th consecutive failure: 1 min, doubling, capped at 30 min
      if (newAttempts >= 5) {
        const delayMinutes = Math.min(30, Math.pow(2, newAttempts - 5));
        lockedUntil = new Date(now.getTime() + delayMinutes * 60 * 1000);
      }

      await this.prisma.credential.update({
        where: { id: credential.id },
        data: {
          failedAttempts: newAttempts,
          lockedUntil,
        },
      });

      this.logger.warn(
        `Operation: ${AUTH_PATTERNS.CREDENTIALS.VERIFY}, userId: ${credential.userId}, wrong password, attempts: ${newAttempts}`,
      );

      await this.securityEvents?.record({
        eventType: SecurityEventType.LOGIN_FAILURE,
        details: { reason: 'bad_password', attempts: newAttempts },
      });

      if (newAttempts >= 5) {
        await this.securityEvents?.record({
          eventType: SecurityEventType.ACCOUNT_LOCKOUT,
          userId: credential.userId,
          details: { attempts: newAttempts },
        });
      }

      throw new RpcException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Invalid credentials',
      });
    }

    // Successful authentication: reset failedAttempts and lockedUntil, set lastLoginAt
    await this.prisma.credential.update({
      where: { id: credential.id },
      data: {
        failedAttempts: 0,
        lockedUntil: null,
        lastLoginAt: now,
      },
    });

    this.logger.log(
      `Operation: ${AUTH_PATTERNS.CREDENTIALS.VERIFY}, userId: ${credential.userId}`,
    );

    await this.securityEvents?.record({
      eventType: SecurityEventType.LOGIN_SUCCESS,
      userId: credential.userId,
      details: { role: credential.role },
    });

    return {
      userId: credential.userId,
      role: credential.role as Role,
      mustResetPassword: credential.mustResetPassword,
    };
  }

  async changePassword(dto: ChangePasswordDto) {
    const credential = await this.prisma.credential.findUnique({
      where: { userId: dto.userId },
    });

    if (!credential) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Credential not found',
      });
    }

    // Verify current password
    const isCurrentValid = await verifyPassword(
      credential.passwordHash,
      dto.currentPassword,
    );
    if (!isCurrentValid) {
      throw new RpcException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Current password is incorrect',
      });
    }

    // Password policy check: 8-128 chars, must differ from current password and login identifier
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

    if (dto.newPassword === dto.currentPassword) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Password must differ from the current password',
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

    await this.prisma.credential.update({
      where: { userId: dto.userId },
      data: {
        passwordHash: newHash,
        mustResetPassword: false,
        failedAttempts: 0,
        lockedUntil: null,
      },
    });

    // Revoke all active sessions on password change
    await this.prisma.refreshSession.updateMany({
      where: { userId: dto.userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'PASSWORD_CHANGED' },
    });

    this.logger.log(
      `Operation: ${AUTH_PATTERNS.PASSWORD.CHANGE}, userId: ${credential.userId}`,
    );

    await this.securityEvents?.record({
      eventType: SecurityEventType.PASSWORD_CHANGED,
      userId: credential.userId,
    });

    return {
      userId: credential.userId,
      mustResetPassword: false,
    };
  }

  async updateRecoveryEmail(dto: { userId: string; recoveryEmail?: string }) {
    const credential = await this.prisma.credential.findUnique({
      where: { userId: dto.userId },
    });

    if (!credential) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Credential not found',
      });
    }

    const recoveryEmail = dto.recoveryEmail
      ? dto.recoveryEmail.trim().toLowerCase()
      : null;

    await this.prisma.credential.update({
      where: { userId: dto.userId },
      data: { recoveryEmail },
    });

    this.logger.log(
      `Operation: ${AUTH_PATTERNS.CREDENTIAL.UPDATE_RECOVERY_EMAIL}, userId: ${dto.userId}`,
    );

    return {
      userId: dto.userId,
      recoveryEmail,
    };
  }

  async updateIdentifier(dto: UpdateIdentifierDto) {
    const credential = await this.prisma.credential.findUnique({
      where: { userId: dto.userId },
    });

    if (!credential) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Credential not found',
      });
    }

    const loginIdentifier = dto.loginIdentifier.trim();
    const loginKey = loginIdentifier.toLowerCase();

    // Check if loginKey is already used by another user
    const existingKey = await this.prisma.credential.findUnique({
      where: { loginKey },
    });

    if (existingKey && existingKey.userId !== dto.userId) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Login identifier already in use by another user',
      });
    }

    // If loginKey or loginIdentifier changed, update and revoke active sessions
    if (
      credential.loginKey !== loginKey ||
      credential.loginIdentifier !== loginIdentifier
    ) {
      await this.prisma.credential.update({
        where: { userId: dto.userId },
        data: {
          loginIdentifier,
          loginKey,
        },
      });

      // Revoke all active sessions of this user
      await this.prisma.refreshSession.updateMany({
        where: { userId: dto.userId, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revokedReason: 'ADMIN',
        },
      });
    }

    this.logger.log(
      `Operation: ${AUTH_PATTERNS.CREDENTIAL.UPDATE_IDENTIFIER}, userId: ${dto.userId}`,
    );

    return {
      userId: dto.userId,
      loginIdentifier,
    };
  }
}
