import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import * as crypto from 'crypto';
import {
  AUTH_PATTERNS,
  AuthTokensResponse,
  ErrorCode,
  RevokeReason,
  Role,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { TokenService } from '../token/token.service';
import { CredentialService } from '../credential/credential.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { LogoutDto } from './dto/logout.dto';

@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokenService: TokenService,
    private readonly credentialService: CredentialService,
  ) {}

  async login(dto: LoginDto): Promise<AuthTokensResponse> {
    const verified = await this.credentialService.verify({
      identifier: dto.identifier,
      password: dto.password,
    });

    if (
      dto.allowedRoles &&
      dto.allowedRoles.length > 0 &&
      !dto.allowedRoles.includes(verified.role)
    ) {
      this.logger.warn(
        `Operation: ${AUTH_PATTERNS.LOGIN}, userId: ${verified.userId}, role ${verified.role} not in allowedRoles`,
      );
      throw new RpcException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Invalid credentials',
      });
    }

    const sessionResponse = await this.createSession(
      verified.userId,
      verified.role,
      verified.mustResetPassword,
      dto.userAgent,
    );

    this.logger.log(
      `Operation: ${AUTH_PATTERNS.LOGIN}, userId: ${verified.userId}`,
    );

    return sessionResponse;
  }

  async createSession(
    userId: string,
    role: Role,
    mustResetPassword: boolean,
    userAgent?: string,
  ): Promise<AuthTokensResponse> {
    const slidingDays = parseInt(process.env.REFRESH_SLIDING_DAYS || '7', 10);
    const absoluteDays = parseInt(process.env.REFRESH_ABSOLUTE_DAYS || '30', 10);

    const now = new Date();
    const expiresAt = new Date(now.getTime() + slidingDays * 24 * 60 * 60 * 1000);
    const absoluteExpiresAt = new Date(
      now.getTime() + absoluteDays * 24 * 60 * 60 * 1000,
    );

    const familyId = crypto.randomUUID();
    const { rawToken, tokenHash } = this.tokenService.generateRefreshToken();

    await this.prisma.refreshSession.create({
      data: {
        userId,
        familyId,
        tokenHash,
        createdAt: now,
        expiresAt,
        absoluteExpiresAt,
        userAgent,
      },
    });

    const { accessToken, accessExpiresAt } =
      await this.tokenService.generateAccessToken(
        userId,
        role,
        mustResetPassword,
      );

    return {
      accessToken,
      accessExpiresAt,
      refreshToken: rawToken,
      refreshExpiresAt: expiresAt.toISOString(),
      user: {
        userId,
        role,
        mustResetPassword,
      },
    };
  }

  async refresh(dto: RefreshTokenDto): Promise<AuthTokensResponse> {
    const tokenHash = this.tokenService.hashRefreshToken(dto.refreshToken);

    const session = await this.prisma.refreshSession.findUnique({
      where: { tokenHash },
    });

    if (!session) {
      this.logger.warn(`Operation: ${AUTH_PATTERNS.TOKEN.REFRESH}, failed: unknown token`);
      throw new RpcException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Invalid credentials',
      });
    }

    // Reuse detection: presenting an already-rotated or revoked token triggers immediate family revocation
    if (session.rotatedAt || session.revokedAt) {
      // No grace window: presenting an already-rotated or revoked token revokes the entire
      // session family to mitigate token theft. The frontend client must share a single
      // in-flight refresh request and queue concurrent callers.
      await this.prisma.refreshSession.updateMany({
        where: {
          familyId: session.familyId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
          revokedReason: 'ROTATED_REUSE_DETECTED',
        },
      });

      this.logger.warn(
        `Operation: ${AUTH_PATTERNS.TOKEN.REFRESH}, userId: ${session.userId}, revokedReason: ROTATED_REUSE_DETECTED`,
      );

      throw new RpcException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Invalid credentials',
      });
    }

    const now = new Date();

    // Check sliding and absolute expiration
    if (
      now.getTime() > session.expiresAt.getTime() ||
      now.getTime() > session.absoluteExpiresAt.getTime()
    ) {
      await this.prisma.refreshSession.update({
        where: { id: session.id },
        data: {
          revokedAt: now,
          revokedReason: 'EXPIRED',
        },
      });

      this.logger.warn(
        `Operation: ${AUTH_PATTERNS.TOKEN.REFRESH}, userId: ${session.userId}, revokedReason: EXPIRED`,
      );

      throw new RpcException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Invalid credentials',
      });
    }

    // Verify credential is still ACTIVE
    const credential = await this.prisma.credential.findUnique({
      where: { userId: session.userId },
    });

    if (!credential || credential.status !== 'ACTIVE') {
      await this.prisma.refreshSession.update({
        where: { id: session.id },
        data: {
          revokedAt: now,
          revokedReason: 'ADMIN',
        },
      });

      this.logger.warn(
        `Operation: ${AUTH_PATTERNS.TOKEN.REFRESH}, userId: ${session.userId}, revokedReason: ADMIN (inactive credential)`,
      );

      throw new RpcException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Invalid credentials',
      });
    }

    // Atomic rotation in transaction
    const { rawToken: newRawToken, newExpiresAt } =
      await this.prisma.$transaction(async (tx) => {
        // Atomically claim old token by ensuring rotatedAt is null and revokedAt is null
        const claimed = await tx.refreshSession.updateMany({
          where: {
            id: session.id,
            rotatedAt: null,
            revokedAt: null,
          },
          data: {
            rotatedAt: now,
          },
        });

        if (claimed.count === 0) {
          // Concurrent request won the race or revoked it
          await tx.refreshSession.updateMany({
            where: { familyId: session.familyId, revokedAt: null },
            data: {
              revokedAt: now,
              revokedReason: 'ROTATED_REUSE_DETECTED',
            },
          });
          throw new RpcException({
            code: ErrorCode.AUTHENTICATION_FAILED,
            message: 'Invalid credentials',
          });
        }

        const { rawToken, tokenHash: newTokenHash } =
          this.tokenService.generateRefreshToken();
        const slidingDays = parseInt(
          process.env.REFRESH_SLIDING_DAYS || '7',
          10,
        );
        const expiresAt = new Date(
          now.getTime() + slidingDays * 24 * 60 * 60 * 1000,
        );

        const newSession = await tx.refreshSession.create({
          data: {
            userId: session.userId,
            familyId: session.familyId,
            tokenHash: newTokenHash,
            createdAt: now,
            expiresAt,
            absoluteExpiresAt: session.absoluteExpiresAt, // Maintain family absolute cap
            userAgent: dto.userAgent || session.userAgent,
          },
        });

        await tx.refreshSession.update({
          where: { id: session.id },
          data: { replacedById: newSession.id },
        });

        return { rawToken, newExpiresAt: expiresAt };
      });

    const { accessToken, accessExpiresAt } =
      await this.tokenService.generateAccessToken(
        session.userId,
        credential.role as Role,
        credential.mustResetPassword,
      );

    this.logger.log(
      `Operation: ${AUTH_PATTERNS.TOKEN.REFRESH}, userId: ${session.userId}`,
    );

    return {
      accessToken,
      accessExpiresAt,
      refreshToken: newRawToken,
      refreshExpiresAt: newExpiresAt.toISOString(),
      user: {
        userId: session.userId,
        role: credential.role as Role,
        mustResetPassword: credential.mustResetPassword,
      },
    };
  }

  async logout(dto: LogoutDto): Promise<{ success: boolean }> {
    const tokenHash = this.tokenService.hashRefreshToken(dto.refreshToken);

    const session = await this.prisma.refreshSession.findUnique({
      where: { tokenHash },
    });

    if (!session) {
      // Succeeds silently if token is unknown
      return { success: true };
    }

    if (!session.revokedAt) {
      await this.prisma.refreshSession.update({
        where: { id: session.id },
        data: {
          revokedAt: new Date(),
          revokedReason: 'LOGOUT',
        },
      });
      this.logger.log(
        `Operation: ${AUTH_PATTERNS.LOGOUT}, userId: ${session.userId}, revokedReason: LOGOUT`,
      );
    }

    return { success: true };
  }

  async revokeAllUserSessions(
    userId: string,
    reason: RevokeReason | string = 'LOGOUT',
  ): Promise<{ success: boolean; count: number }> {
    const now = new Date();
    const updated = await this.prisma.refreshSession.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
        revokedReason: reason as any,
      },
    });

    this.logger.log(
      `Operation: ${AUTH_PATTERNS.LOGOUT_ALL}, userId: ${userId}, revokedReason: ${reason}, count: ${updated.count}`,
    );

    return { success: true, count: updated.count };
  }

  async cleanupExpiredSessions(): Promise<number> {
    const threshold = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const result = await this.prisma.refreshSession.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: threshold } },
          { absoluteExpiresAt: { lt: threshold } },
        ],
      },
    });

    this.logger.log(`Cleanup: deleted ${result.count} expired sessions`);
    return result.count;
  }
}
