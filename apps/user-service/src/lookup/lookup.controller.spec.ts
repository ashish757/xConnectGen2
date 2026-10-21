import { Reflector } from '@nestjs/core';
import { ExecutionContext } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  BatchGroup,
  BatchStatus,
  ErrorCode,
  Role,
  USER_ADMIN_PATTERNS,
  UserStatus,
} from '@xconnect/contracts';
import { LookupController } from './lookup.controller';
import { LookupService } from './lookup.service';
import { AllowedRolesGuard } from '../common/guards/allowed-roles.guard';
import { ALLOWED_ROLES_KEY } from '../common/decorators/allowed-roles.decorator';

describe('LookupController', () => {
  let controller: LookupController;
  let service: jest.Mocked<LookupService>;
  let reflector: Reflector;
  let guard: AllowedRolesGuard;

  beforeEach(() => {
    service = {
      lookupBatchesByCodes: jest.fn(),
      lookupTeachersByEmails: jest.fn(),
    } as unknown as jest.Mocked<LookupService>;

    controller = new LookupController(service);
    reflector = new Reflector();
    guard = new AllowedRolesGuard(reflector);
  });

  it('delegates lookupBatchesByCodes to service', async () => {
    const mockResult = {
      batches: [
        {
          id: 'b-1',
          code: 'CSE11',
          year: 1,
          batchGroup: BatchGroup.GROUP_1,
          status: BatchStatus.ACTIVE,
        },
      ],
    };
    service.lookupBatchesByCodes.mockResolvedValue(mockResult);

    const result = await controller.lookupBatchesByCodes({ codes: ['CSE11'] });
    expect(service.lookupBatchesByCodes).toHaveBeenCalledWith(['CSE11']);
    expect(result).toBe(mockResult);
  });

  it('delegates lookupTeachersByEmails to service', async () => {
    const mockResult = {
      teachers: [
        {
          id: 't-1',
          name: 'Jane',
          email: 'jane@college.edu',
          status: UserStatus.ACTIVE,
        },
      ],
    };
    service.lookupTeachersByEmails.mockResolvedValue(mockResult);

    const result = await controller.lookupTeachersByEmails({
      emails: ['jane@college.edu'],
    });
    expect(service.lookupTeachersByEmails).toHaveBeenCalledWith([
      'jane@college.edu',
    ]);
    expect(result).toBe(mockResult);
  });

  describe('AllowedRoles on LookupController', () => {
    const createMockRpcContext = (actor: any) => {
      const dataRef = { actor, codes: ['CSE11'] };
      const tcpContext = {
        getPattern: jest
          .fn()
          .mockReturnValue(USER_ADMIN_PATTERNS.LOOKUP.BATCHES_BY_CODES),
        actor: undefined,
      };

      const context = {
        switchToRpc: () => ({
          getData: () => dataRef,
          getContext: () => tcpContext,
        }),
        getHandler: () => controller.lookupBatchesByCodes,
        getClass: () => LookupController,
      } as unknown as ExecutionContext;

      return { context, dataRef };
    };

    it('requires SUPER_ADMIN role', () => {
      const roles = reflector.getAllAndOverride<(Role | string)[]>(
        ALLOWED_ROLES_KEY,
        [controller.lookupBatchesByCodes, LookupController],
      );
      expect(roles).toEqual([Role.SUPER_ADMIN]);
    });

    it('refuses TEACHER actors with FORBIDDEN', () => {
      const { context } = createMockRpcContext({
        userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        role: Role.TEACHER,
      });

      expect(() => guard.canActivate(context)).toThrow(RpcException);
    });

    it('refuses STUDENT actors with FORBIDDEN', () => {
      const { context } = createMockRpcContext({
        userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        role: Role.STUDENT,
      });

      expect(() => guard.canActivate(context)).toThrow(RpcException);
    });

    it('allows SUPER_ADMIN actors', () => {
      const { context, dataRef } = createMockRpcContext({
        userId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
        role: Role.SUPER_ADMIN,
      });

      expect(guard.canActivate(context)).toBe(true);
      expect(dataRef.actor).toBeUndefined();
    });
  });
});
