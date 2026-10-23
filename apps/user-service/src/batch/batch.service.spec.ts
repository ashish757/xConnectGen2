import { BatchService } from './batch.service';
import { PrismaService } from '../prisma/prisma.service';
import { BatchGroup, BatchStatus, ErrorCode, Role } from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';

describe('BatchService', () => {
  let service: BatchService;
  const mockActor = {
    userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    role: Role.SUPER_ADMIN,
  };
  let prisma: {
    batch: {
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
      findMany: jest.Mock;
    };
    department: {
      findUnique: jest.Mock;
    };
    branch: {
      findUnique: jest.Mock;
    };
    cluster: {
      findUnique: jest.Mock;
    };
    student: {
      count: jest.Mock;
    };
  };

  beforeEach(() => {
    prisma = {
      batch: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
      },
      department: {
        findUnique: jest.fn(),
      },
      branch: {
        findUnique: jest.fn(),
      },
      cluster: {
        findUnique: jest.fn(),
      },
      student: {
        count: jest.fn().mockResolvedValue(0),
      },
    };
    service = new BatchService(prisma as unknown as PrismaService);
  });

  it('should create a batch successfully', async () => {
    prisma.batch.findUnique.mockResolvedValue(null);
    prisma.department.findUnique.mockResolvedValue({ id: 'dept-1', status: 'ACTIVE' });
    prisma.branch.findUnique.mockResolvedValue({ id: 'branch-1', status: 'ACTIVE', homeDepartmentId: 'dept-1' });
    prisma.cluster.findUnique.mockResolvedValue({ id: 'cluster-1', year: 1, status: 'ACTIVE' });
    const mockBatch = {
      id: 'batch-1',
      code: 'CSE11',
      year: 1,
      clusterId: 'cluster-1',
      branchId: 'branch-1',
      departmentId: 'dept-1',
      batchGroup: BatchGroup.GROUP_1,
      status: BatchStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    prisma.batch.create.mockResolvedValue(mockBatch);

    const result = await service.create({
      actor: mockActor,
      code: 'CSE11',
      clusterId: 'cluster-1',
      branchId: 'branch-1',
      batchGroup: BatchGroup.GROUP_1,
    });

    expect(result.id).toBe('batch-1');
    expect(result.code).toBe('CSE11');
    expect(result.status).toBe(BatchStatus.ACTIVE);
  });

  it('should throw CONFLICT on duplicate batch code', async () => {
    prisma.batch.findUnique.mockResolvedValue({ id: 'batch-existing', code: 'CSE11' });

    try {
      await service.create({
        actor: mockActor,
        code: 'CSE11',
        clusterId: 'cluster-1',
        branchId: 'branch-1',
      });
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.CONFLICT);
    }
  });

  it('should throw NOT_FOUND if referenced branch is missing', async () => {
    prisma.batch.findUnique.mockResolvedValue(null);
    prisma.cluster.findUnique.mockResolvedValue({ id: 'cluster-1', year: 1, status: 'ACTIVE' });
    prisma.branch.findUnique.mockResolvedValue(null);

    try {
      await service.create({
        actor: mockActor,
        code: 'CSE11',
        clusterId: 'cluster-1',
        branchId: 'branch-missing',
      });
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.NOT_FOUND);
    }
  });

  it('should update status only on setStatus', async () => {
    prisma.batch.findUnique.mockResolvedValue({
      id: 'batch-1',
      status: BatchStatus.ACTIVE,
    });
    prisma.batch.update.mockResolvedValue({
      id: 'batch-1',
      code: 'CSE11',
      year: 1,
      clusterId: 'cluster-1',
      departmentId: 'dept-1',
      batchGroup: null,
      status: BatchStatus.INACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.setStatus('batch-1', BatchStatus.INACTIVE);
    expect(result.status).toBe(BatchStatus.INACTIVE);
    expect(prisma.batch.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'batch-1' },
        data: { status: BatchStatus.INACTIVE },
      }),
    );
  });
});
