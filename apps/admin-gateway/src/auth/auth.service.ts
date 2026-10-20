import { Inject, Injectable } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  AUTH_PATTERNS,
  AuthTokensResponse,
  ChangePasswordResponse,
  Role,
  SERVICES,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';

@Injectable()
export class AuthService {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  async login(
    identifier: string,
    password: string,
    userAgent?: string,
  ): Promise<AuthTokensResponse> {
    return firstValueFrom(
      this.authClient
        .send<AuthTokensResponse>(AUTH_PATTERNS.LOGIN, {
          identifier,
          password,
          allowedRoles: [Role.SUPER_ADMIN],
          sessionProfile: 'admin',
          userAgent,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async refresh(
    refreshToken: string,
    userAgent?: string,
  ): Promise<AuthTokensResponse> {
    return firstValueFrom(
      this.authClient
        .send<AuthTokensResponse>(AUTH_PATTERNS.TOKEN.REFRESH, {
          refreshToken,
          userAgent,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async logout(refreshToken: string): Promise<void> {
    try {
      await firstValueFrom(
        this.authClient
          .send<void>(AUTH_PATTERNS.LOGOUT, { refreshToken })
          .pipe(timeout(this.defaultTimeoutMs)),
      );
    } catch {
      // Best-effort logout; ignore downstream error
    }
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<ChangePasswordResponse> {
    return firstValueFrom(
      this.authClient
        .send<ChangePasswordResponse>(AUTH_PATTERNS.PASSWORD.CHANGE, {
          userId,
          currentPassword,
          newPassword,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
