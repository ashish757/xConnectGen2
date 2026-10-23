import { Reflector } from '@nestjs/core';
import { ExecutionContext } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  BatchGroup,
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
      getStudentProfile: jest.fn(),
      getBatchStudents: jest.fn(),
      getRoster: jest.fn(),
      getStudentMe: jest.fn(),
      getTeachersByIds: jest.fn(),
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
          batchGroup: BatchGroup.GROUP_1,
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
      batchGroup: BatchGroup.GROUP_1,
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
      branches: [{ id: 'br-1', code: 'CSE', name: 'Computer Science' }],
      batchGroups: [{ id: 'bg-1', name: 'Group 1' }],
    };
    service.getFilters.mockResolvedValue(mockFilters);

    const result = await controller.getFilters();
    expect(service.getFilters).toHaveBeenCalled();
    expect(result).toBe(mockFilters);
  });

  it('delegates getRoster to catalogService', async () => {
    const mockRoster = {
      students: [
        { studentId: 's-1', admissionNumber: 'ADM001', name: 'Alice', subGroup: null },
      ],
      total: 1,
    };
    service.getRoster.mockResolvedValue(mockRoster);

    const result = await controller.getRoster({ batchId: 'b-1' });
    expect(service.getRoster).toHaveBeenCalledWith({ batchId: 'b-1' });
    expect(result).toBe(mockRoster);
  });

  it('delegates getStudentMe to catalogService using actor.userId', async () => {
    const mockMe = {
      batchId: 'b-1',
      batchCode: 'CSE11',
      batchGroup: BatchGroup.GROUP_1,
      subGroup: null,
    };
    service.getStudentMe.mockResolvedValue(mockMe);

    const result = await controller.getStudentMe({
      userId: 's-1',
      role: Role.STUDENT,
    });
    expect(service.getStudentMe).toHaveBeenCalledWith('s-1');
    expect(result).toBe(mockMe);
  });

  it('delegates getTeachersByIds to catalogService', async () => {
    const mockTeachers = {
      teachers: [{ id: 't-1', name: 'Dr. Smith' }],
    };
    service.getTeachersByIds.mockResolvedValue(mockTeachers);

    const result = await controller.getTeachersByIds({ teacherIds: ['t-1'] });
    expect(service.getTeachersByIds).toHaveBeenCalledWith(['t-1']);
    expect(result).toBe(mockTeachers);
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
