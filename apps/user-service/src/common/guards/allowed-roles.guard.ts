import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RpcException } from '@nestjs/microservices';
import { ErrorCode, Role } from '@xconnect/contracts';
import { isUUID } from 'class-validator';
import { ALLOWED_ROLES_KEY } from '../decorators/allowed-roles.decorator';

@Injectable()
export class AllowedRolesGuard implements CanActivate {
  private readonly logger = new Logger(AllowedRolesGuard.name);

  constructor(private readonly reflector: Reflector = new Reflector()) {}

  canActivate(context: ExecutionContext): boolean {
    const allowedRoles = this.reflector.getAllAndOverride<(Role | string)[]>(
      ALLOWED_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!allowedRoles || allowedRoles.length === 0) {
      return true;
    }

    const rpc = context.switchToRpc();
    const data = rpc.getData();

    const actor = data?.actor;

    // Validate actor object presence
    if (!actor || typeof actor !== 'object' || Array.isArray(actor)) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'Forbidden: missing actor context',
      });
    }

    // Validate userId is a valid UUID
    if (
      !actor.userId ||
      typeof actor.userId !== 'string' ||
      !isUUID(actor.userId)
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'Forbidden: invalid actor userId',
      });
    }

    // Validate role is in allowed roles
    if (!allowedRoles.includes(actor.role)) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: `Forbidden: role is not in allowed roles [${allowedRoles.join(', ')}]`,
      });
    }

    // Get pattern/operation for logging
    const tcpContext = rpc.getContext();
    const pattern =
      (typeof tcpContext?.getPattern === 'function'
        ? tcpContext.getPattern()
        : null) ||
      context.getHandler()?.name ||
      'unknown_operation';

    // Log only the operation and actor's userId (never the actor object)
    this.logger.log(`Operation: ${pattern}, actor: ${actor.userId}`);

    // Store actor for @Actor() parameter decorator
    if (tcpContext && typeof tcpContext === 'object') {
      (tcpContext as any).actor = actor;
    }
    (context as any).actor = actor;

    // Strip actor from data so ValidationPipe (forbidNonWhitelisted) does not choke on it
    delete data.actor;

    return true;
  }
}
