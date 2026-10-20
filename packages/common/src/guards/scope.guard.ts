import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode, TokenScope } from '@xconnect/contracts';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ALLOW_PASSWORD_CHANGE_SCOPE_KEY } from '../decorators/scope.decorator';

@Injectable()
export class ScopeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector = new Reflector()) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (user?.scope === TokenScope.PASSWORD_CHANGE || user?.scope === 'password-change') {
      const allowPasswordChange = this.reflector.getAllAndOverride<boolean>(
        ALLOW_PASSWORD_CHANGE_SCOPE_KEY,
        [context.getHandler(), context.getClass()],
      );

      if (!allowPasswordChange) {
        throw new ForbiddenException({
          code: ErrorCode.FORBIDDEN,
          message: 'Password change required before accessing other resources',
        });
      }
    }

    return true;
  }
}
