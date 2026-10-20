import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
} from '@nestjs/common';
import { ErrorCode } from '@xconnect/contracts';
import { Request } from 'express';

export const CSRF_GUARD_OPTIONS = 'CSRF_GUARD_OPTIONS';

export interface CsrfGuardOptions {
  allowedOrigins?: string[];
  requiredHeader?: string;
  requiredHeaderValue?: string;
}

@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly requiredHeader: string;
  private readonly requiredHeaderValue: string;
  private readonly configuredOrigins?: string[];

  constructor(
    @Optional()
    @Inject(CSRF_GUARD_OPTIONS)
    options?: CsrfGuardOptions,
  ) {
    this.requiredHeader = (options?.requiredHeader || 'x-requested-with').toLowerCase();
    this.requiredHeaderValue = options?.requiredHeaderValue || 'xconnect-web';
    this.configuredOrigins = options?.allowedOrigins;
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();

    const origin = request.headers['origin'];
    if (!origin || typeof origin !== 'string') {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Forbidden: Missing Origin header',
      });
    }

    const defaultOrigins = (process.env.CORS_ORIGINS || 'http://localhost:5173')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);

    const allowedOrigins = this.configuredOrigins || defaultOrigins;

    if (!allowedOrigins.includes(origin)) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Forbidden: Origin not allowed',
      });
    }

    const requestedWith = request.headers[this.requiredHeader];
    if (requestedWith !== this.requiredHeaderValue) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Forbidden: Missing or invalid X-Requested-With header',
      });
    }

    return true;
  }
}
