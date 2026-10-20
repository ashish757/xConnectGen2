import { Reflector } from '@nestjs/core';
import { ExecutionContext } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  BatchStatus,
  ErrorCode,
  Role,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { AllowedRolesGuard } from '../common/guards/allowed-roles.guard';
import { ALLOWED_ROLES_KEY } from '../common/decorators/allowed-roles.decorator';

describe('CatalogController', () => {
  let controller: CatalogController;
  let service: jest.Mocked<CatalogService>;
  let reflector: Reflector;
  let guard: AllowedRolesGuard;

  beforeEach(() => {
    service = {
      listBatches: jest.fn(),
      getBatch: jest.fn(),
      getFilters: jest.fn(),
    } as unknown as jest.Mocked<CatalogService>;

    controller = new CatalogController(service);
    reflector = new Reflector();
    guard = new AllowedRolesGuard(reflector);
  });

  it('delegates listBatches to catalogService', async () => {
    const mockResult = {
      items: [
        {
          id: 'b-1',
          code: 'CSE11',
          year: 1,
          batchGroup: 'G1',
          cluster: { id: 'c-1', name: 'Cluster 1' },
          department: { id: 'd-1', code: 'CSE', name: 'Computer Science' },
        },
      ],
      total: 1,
      page: 1,
      pageSize: 50,
    };
    service.listBatches.mockResolvedValue(mockResult);

    const result = await controller.listBatches({ year: 1 });
    expect(service.listBatches).toHaveBeenCalledWith({ year: 1 });
    expect(result).toBe(mockResult);
  });

  it('delegates getBatch to catalogService', async () => {
    const mockDetail = {
      id: 'b-1',
      code: 'CSE11',
      year: 1,
      batchGroup: 'G1',
      status: BatchStatus.ACTIVE,
      cluster: { id: 'c-1', name: 'Cluster 1' },
      department: { id: 'd-1', code: 'CSE', name: 'Computer Science' },
    };
    service.getBatch.mockResolvedValue(mockDetail);

    const result = await controller.getBatch({ id: 'b-1' });
    expect(service.getBatch).toHaveBeenCalledWith('b-1');
    expect(result).toBe(mockDetail);
  });

  it('delegates getFilters to catalogService', async () => {
    const mockFilters = {
      departments: [{ id: 'd-1', code: 'CSE', name: 'Computer Science' }],
      clusters: [{ id: 'c-1', year: 1, name: 'Cluster 1' }],
    };
    service.getFilters.mockResolvedValue(mockFilters);

    const result = await controller.getFilters();
    expect(service.getFilters).toHaveBeenCalled();
    expect(result).toBe(mockFilters);
  });

  describe('AllowedRoles integration with controller', () => {
    const createMockRpcContext = (actor: any, pattern = USER_CATALOG_PATTERNS.BATCHES.LIST) => {
      const dataRef = { actor, year: 1 };
      const tcpContext = {
        getPattern: jest.fn().mockReturnValue(pattern),
        actor: undefined,
      };

      const context = {
        switchToRpc: () => ({
          getData: () => dataRef,
          getContext: () => tcpContext,
        }),
        getHandler: () => controller.listBatches,
        getClass: () => CatalogController,
      } as unknown as ExecutionContext;

      return { context, dataRef };
    };

    it('has AllowedRoles metadata set to TEACHER and SUPER_ADMIN', () => {
      const roles = reflector.getAllAndOverride<(Role | string)[]>(
        ALLOWED_ROLES_KEY,
        [controller.listBatches, CatalogController],
      );
      expect(roles).toEqual([Role.TEACHER, Role.SUPER_ADMIN]);
    });

    it('refuses STUDENT actors with FORBIDDEN', () => {
      const { context } = createMockRpcContext({
        userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        role: Role.STUDENT,
      });

      expect(() => guard.canActivate(context)).toThrow(RpcException);
      try {
        guard.canActivate(context);
      } catch (err: any) {
        expect(err.getError()).toMatchObject({
          code: ErrorCode.FORBIDDEN,
        });
      }
    });

    it('allows TEACHER actors', () => {
      const { context, dataRef } = createMockRpcContext({
        userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        role: Role.TEACHER,
      });

      const allowed = guard.canActivate(context);
      expect(allowed).toBe(true);
      expect(dataRef.actor).toBeUndefined();
    });

    it('allows SUPER_ADMIN actors', () => {
      const { context, dataRef } = createMockRpcContext({
        userId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
        role: Role.SUPER_ADMIN,
      });

      const allowed = guard.canActivate(context);
      expect(allowed).toBe(true);
      expect(dataRef.actor).toBeUndefined();
    });
  });
});
