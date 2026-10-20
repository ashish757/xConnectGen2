import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ErrorCode } from '@xconnect/contracts';
import { Request } from 'express';

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();

    const origin = request.headers['origin'];
    if (!origin || typeof origin !== 'string') {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Forbidden: Missing Origin header',
      });
    }

    const corsOriginsEnv = process.env.CORS_ORIGINS || 'http://localhost:5173';
    const allowedOrigins = corsOriginsEnv
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);

    if (!allowedOrigins.includes(origin)) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Forbidden: Origin not allowed',
      });
    }

    const requestedWith = request.headers['x-requested-with'];
    if (requestedWith !== 'xconnect-web') {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Forbidden: Missing or invalid X-Requested-With header',
      });
    }

    return true;
  }
}
