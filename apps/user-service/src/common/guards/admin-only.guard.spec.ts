import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RpcException } from '@nestjs/microservices';
import { ErrorCode, Role } from '@xconnect/contracts';
import { AdminOnlyGuard } from './admin-only.guard';
import { ADMIN_ONLY_KEY } from '../decorators/admin-only.decorator';

describe('AdminOnlyGuard', () => {
  let guard: AdminOnlyGuard;
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new AdminOnlyGuard(reflector);
  });

  const createMockRpcContext = (options: {
    isAdminOnly?: boolean;
    data?: any;
    pattern?: string;
  }): { context: ExecutionContext; dataRef: any; tcpContext: any } => {
    const dataRef = options.data ? { ...options.data } : options.data;
    const tcpContext = {
      getPattern: jest.fn().mockReturnValue(options.pattern || 'user.admin.test.create'),
      actor: undefined,
    };

    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(options.isAdminOnly ?? true);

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

  it('allows access to public handlers without @AdminOnly', () => {
    const { context } = createMockRpcContext({
      isAdminOnly: false,
      data: { ping: true },
    });

    const result = guard.canActivate(context);
    expect(result).toBe(true);
  });

  it('rejects with FORBIDDEN when actor is missing', () => {
    const { context } = createMockRpcContext({
      isAdminOnly: true,
      data: { name: 'Engineering', code: 'ENG' },
    });

    try {
      guard.canActivate(context);
      fail('Expected canActivate to throw RpcException');
    } catch (err: any) {
      expect(err).toBeInstanceOf(RpcException);
      expect(err.getError()).toMatchObject({
        code: ErrorCode.FORBIDDEN,
      });
    }
  });

  it('rejects with FORBIDDEN when actor is not an object', () => {
    const { context } = createMockRpcContext({
      isAdminOnly: true,
      data: { actor: 'invalid-actor-string' },
    });

    try {
      guard.canActivate(context);
      fail('Expected canActivate to throw RpcException');
    } catch (err: any) {
      expect(err).toBeInstanceOf(RpcException);
      expect(err.getError()).toMatchObject({
        code: ErrorCode.FORBIDDEN,
      });
    }
  });

  it('rejects with FORBIDDEN when userId is not a valid UUID', () => {
    const { context } = createMockRpcContext({
      isAdminOnly: true,
      data: {
        actor: {
          userId: 'non-uuid-string-12345',
          role: Role.SUPER_ADMIN,
        },
      },
    });

    try {
      guard.canActivate(context);
      fail('Expected canActivate to throw RpcException');
    } catch (err: any) {
      expect(err).toBeInstanceOf(RpcException);
      expect(err.getError()).toMatchObject({
        code: ErrorCode.FORBIDDEN,
      });
    }
  });

  it('rejects with FORBIDDEN when role is not SUPER_ADMIN', () => {
    // Role STUDENT
    const { context: studentContext } = createMockRpcContext({
      isAdminOnly: true,
      data: {
        actor: {
          userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          role: Role.STUDENT,
        },
      },
    });

    expect(() => guard.canActivate(studentContext)).toThrow(RpcException);
    try {
      guard.canActivate(studentContext);
    } catch (err: any) {
      expect(err.getError()).toMatchObject({ code: ErrorCode.FORBIDDEN });
    }

    // Role TEACHER
    const { context: teacherContext } = createMockRpcContext({
      isAdminOnly: true,
      data: {
        actor: {
          userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          role: Role.TEACHER,
        },
      },
    });

    expect(() => guard.canActivate(teacherContext)).toThrow(RpcException);
    try {
      guard.canActivate(teacherContext);
    } catch (err: any) {
      expect(err.getError()).toMatchObject({ code: ErrorCode.FORBIDDEN });
    }
  });

  it('accepts valid SUPER_ADMIN actor, strips actor from data, and attaches actor to context', () => {
    const validUserId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
    const { context, dataRef, tcpContext } = createMockRpcContext({
      isAdminOnly: true,
      pattern: 'user.admin.department.create',
      data: {
        actor: {
          userId: validUserId,
          role: Role.SUPER_ADMIN,
        },
        name: 'Computer Science',
        code: 'CSE',
      },
    });

    const result = guard.canActivate(context);
    expect(result).toBe(true);

    // Actor must be stripped so ValidationPipe does not choke on it
    expect(dataRef.actor).toBeUndefined();
    expect(dataRef.name).toBe('Computer Science');
    expect(dataRef.code).toBe('CSE');

    // Actor must be attached to context for @Actor() parameter decorator
    expect(tcpContext.actor).toEqual({
      userId: validUserId,
      role: Role.SUPER_ADMIN,
    });
  });
});
