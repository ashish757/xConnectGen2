import { BatchGroupService } from './batch-group.service';
import { PrismaService } from '../prisma/prisma.service';
import { BatchGroupStatus, ErrorCode, Role } from '@xconnect/contracts';

describe('BatchGroupService', () => {
  let service: BatchGroupService;
  const mockActor = {
    userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    role: Role.SUPER_ADMIN,
  };
  let prisma: {
    batchGroup: {
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
      findMany: jest.Mock;
    };
    batch: {
      count: jest.Mock;
    };
  };

  beforeEach(() => {
    prisma = {
      batchGroup: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
      },
      batch: {
        count: jest.fn(),
      },
    };
    service = new BatchGroupService(prisma as unknown as PrismaService);
  });

  it('should create a batch group successfully', async () => {
    prisma.batchGroup.findFirst.mockResolvedValue(null);
    const mockGroup = {
      id: 'bg-1',
      name: 'Group 3',
      status: BatchGroupStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    prisma.batchGroup.create.mockResolvedValue(mockGroup);

    const result = await service.create({
      actor: mockActor,
      name: 'Group 3',
    });

    expect(result.id).toBe('bg-1');
    expect(result.name).toBe('Group 3');
    expect(result.status).toBe(BatchGroupStatus.ACTIVE);
  });

  it('should throw CONFLICT on duplicate case-insensitive name', async () => {
    prisma.batchGroup.findFirst.mockResolvedValue({
      id: 'existing-id',
      name: 'Group 1',
    });

    try {
      await service.create({
        actor: mockActor,
        name: 'group 1',
      });
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.CONFLICT);
    }
  });

  it('should update batch group name', async () => {
    prisma.batchGroup.findUnique.mockResolvedValue({
      id: 'bg-1',
      name: 'Old Name',
      status: BatchGroupStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    prisma.batchGroup.findFirst.mockResolvedValue(null);
    prisma.batchGroup.update.mockResolvedValue({
      id: 'bg-1',
      name: 'New Name',
      status: BatchGroupStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.update({
      actor: mockActor,
      id: 'bg-1',
      name: 'New Name',
    });

    expect(result.name).toBe('New Name');
  });

  it('should reject deactivation when active batches exist', async () => {
    prisma.batchGroup.findUnique.mockResolvedValue({
      id: 'bg-1',
      name: 'Group 1',
      status: BatchGroupStatus.ACTIVE,
    });
    prisma.batch.count.mockResolvedValue(2);

    try {
      await service.setStatus({
        actor: mockActor,
        id: 'bg-1',
        status: BatchGroupStatus.INACTIVE,
      });
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.DEPENDENTS_EXIST);
      expect(err.getError().details.activeBatchesCount).toBe(2);
    }
  });
});
