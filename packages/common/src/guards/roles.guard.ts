import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode, Role } from '@xconnect/contracts';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';

export const ROLES_GUARD_OPTIONS = 'ROLES_GUARD_OPTIONS';

export interface RolesGuardOptions {
  defaultRoles?: Role[];
}

@Injectable()
export class RolesGuard implements CanActivate {
  private readonly defaultRoles?: Role[];

  constructor(
    private readonly reflector: Reflector = new Reflector(),
    @Optional()
    @Inject(ROLES_GUARD_OPTIONS)
    options?: RolesGuardOptions,
  ) {
    this.defaultRoles = options?.defaultRoles;
  }

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const effectiveRoles =
      requiredRoles && requiredRoles.length > 0 ? requiredRoles : this.defaultRoles;

    if (!effectiveRoles || effectiveRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user || !effectiveRoles.includes(user.role)) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Forbidden resource',
      });
    }

    return true;
  }
}
