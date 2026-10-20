import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode, Role, TOKEN_AUDIENCE } from '@xconnect/contracts';
import * as jose from 'jose';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

export const AUTH_GUARD_OPTIONS = 'AUTH_GUARD_OPTIONS';

export interface AuthGuardOptions {
  audience?: string;
}

type PublicKeyType = Awaited<ReturnType<typeof jose.importSPKI>>;

@Injectable()
export class AuthGuard implements CanActivate {
  private cachedKey: PublicKeyType | null = null;
  private cachedKeyString: string | null = null;
  private readonly expectedAudience: string;

  constructor(
    private readonly reflector: Reflector = new Reflector(),
    @Optional()
    @Inject(AUTH_GUARD_OPTIONS)
    options?: AuthGuardOptions | string,
  ) {
    if (typeof options === 'string') {
      this.expectedAudience = options;
    } else if (options && options.audience) {
      this.expectedAudience = options.audience;
    } else {
      this.expectedAudience = TOKEN_AUDIENCE.DEFAULT;
    }
  }

  private async getPublicKey(): Promise<PublicKeyType> {
    const b64 = process.env.JWT_PUBLIC_KEY;
    if (!b64) {
      throw new UnauthorizedException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Authentication failed',
      });
    }

    if (this.cachedKeyString !== b64) {
      try {
        const pem = Buffer.from(b64, 'base64').toString('utf8');
        this.cachedKey = await jose.importSPKI(pem, 'EdDSA');
        this.cachedKeyString = b64;
      } catch {
        throw new UnauthorizedException({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Authentication failed',
        });
      }
    }

    if (!this.cachedKey) {
      throw new UnauthorizedException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Authentication failed',
      });
    }

    return this.cachedKey;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers?.['authorization'] || request.headers?.['Authorization'];

    if (!authHeader || typeof authHeader !== 'string') {
      throw new UnauthorizedException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Authentication failed',
      });
    }

    const [scheme, token] = authHeader.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Authentication failed',
      });
    }

    try {
      const publicKey = await this.getPublicKey();
      const { payload } = await jose.jwtVerify(token, publicKey, {
        issuer: 'xconnect-auth',
        audience: this.expectedAudience,
      });

      if (!payload.sub || !payload.role || !payload.scope) {
        throw new Error('Malformed token claims');
      }

      const user: AuthenticatedUser = {
        userId: payload.sub,
        role: payload.role as Role,
        scope: payload.scope as string,
      };

      request.user = user;
      return true;
    } catch {
      throw new UnauthorizedException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Authentication failed',
      });
    }
  }
}
