import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RpcException } from '@nestjs/microservices';
import { ErrorCode, Role } from '@xconnect/contracts';
import { AllowedRolesGuard } from './allowed-roles.guard';

describe('AllowedRolesGuard', () => {
  let guard: AllowedRolesGuard;
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new AllowedRolesGuard(reflector);
  });

  const createMockRpcContext = (options: {
    allowedRoles?: (Role | string)[];
    data?: any;
    pattern?: string;
  }): { context: ExecutionContext; dataRef: any; tcpContext: any } => {
    const dataRef = options.data ? { ...options.data } : options.data;
    const tcpContext = {
      getPattern: jest.fn().mockReturnValue(options.pattern || 'user.catalog.batches.list'),
      actor: undefined,
    };

    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(options.allowedRoles);

    const context = {
      switchToRpc: () => ({
        getData: () => dataRef,
        getContext: () => tcpContext,
      }),
      getHandler: () => () => {},
      getClass: () => class {},
    } as unknown as ExecutionContext;

    return { context, dataRef, tcpContext };
  };

  it('allows access to public handlers without @AllowedRoles', () => {
    const { context } = createMockRpcContext({
      allowedRoles: undefined,
      data: { ping: true },
    });

    const result = guard.canActivate(context);
    expect(result).toBe(true);
  });

  it('rejects with FORBIDDEN when actor is missing', () => {
    const { context } = createMockRpcContext({
      allowedRoles: [Role.TEACHER, Role.SUPER_ADMIN],
      data: { year: 1 },
    });

    expect(() => guard.canActivate(context)).toThrow(RpcException);
    try {
      guard.canActivate(context);
    } catch (err: any) {
      expect(err).toBeInstanceOf(RpcException);
      expect(err.getError()).toMatchObject({ code: ErrorCode.FORBIDDEN });
    }
  });

  it('rejects with FORBIDDEN when actor is not an object', () => {
    const { context } = createMockRpcContext({
      allowedRoles: [Role.TEACHER, Role.SUPER_ADMIN],
      data: { actor: 'invalid-actor-string' },
    });

    expect(() => guard.canActivate(context)).toThrow(RpcException);
    try {
      guard.canActivate(context);
    } catch (err: any) {
      expect(err).toBeInstanceOf(RpcException);
      expect(err.getError()).toMatchObject({ code: ErrorCode.FORBIDDEN });
    }
  });

  it('rejects with FORBIDDEN when userId is not a valid UUID', () => {
    const { context } = createMockRpcContext({
      allowedRoles: [Role.TEACHER, Role.SUPER_ADMIN],
      data: {
        actor: {
          userId: 'non-uuid-string-123',
          role: Role.TEACHER,
        },
      },
    });

    expect(() => guard.canActivate(context)).toThrow(RpcException);
    try {
      guard.canActivate(context);
    } catch (err: any) {
      expect(err).toBeInstanceOf(RpcException);
      expect(err.getError()).toMatchObject({ code: ErrorCode.FORBIDDEN });
    }
  });

  it('refuses STUDENT actors with FORBIDDEN when allowedRoles are TEACHER and SUPER_ADMIN', () => {
    const { context } = createMockRpcContext({
      allowedRoles: [Role.TEACHER, Role.SUPER_ADMIN],
      data: {
        actor: {
          userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          role: Role.STUDENT,
        },
      },
    });

    expect(() => guard.canActivate(context)).toThrow(RpcException);
    try {
      guard.canActivate(context);
    } catch (err: any) {
      expect(err).toBeInstanceOf(RpcException);
      expect(err.getError()).toMatchObject({ code: ErrorCode.FORBIDDEN });
    }
  });

  it('accepts TEACHER actor, strips actor from data, and attaches actor to context', () => {
    const validUserId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
    const { context, dataRef, tcpContext } = createMockRpcContext({
      allowedRoles: [Role.TEACHER, Role.SUPER_ADMIN],
      pattern: 'user.catalog.batches.list',
      data: {
        actor: {
          userId: validUserId,
          role: Role.TEACHER,
        },
        year: 1,
      },
    });

    const result = guard.canActivate(context);
    expect(result).toBe(true);

    // Actor must be stripped so ValidationPipe does not choke on it
    expect(dataRef.actor).toBeUndefined();
    expect(dataRef.year).toBe(1);

    // Actor must be attached to context
    expect(tcpContext.actor).toEqual({
      userId: validUserId,
      role: Role.TEACHER,
    });
  });

  it('accepts SUPER_ADMIN actor when listed in allowedRoles', () => {
    const validUserId = 'b1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
    const { context, dataRef, tcpContext } = createMockRpcContext({
      allowedRoles: [Role.TEACHER, Role.SUPER_ADMIN],
      pattern: 'user.catalog.filters.get',
      data: {
        actor: {
          userId: validUserId,
          role: Role.SUPER_ADMIN,
        },
      },
    });

    const result = guard.canActivate(context);
    expect(result).toBe(true);
    expect(dataRef.actor).toBeUndefined();
    expect(tcpContext.actor).toEqual({
      userId: validUserId,
      role: Role.SUPER_ADMIN,
    });
  });
});
