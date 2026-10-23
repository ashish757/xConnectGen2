import { ClusterService } from './cluster.service';
import { PrismaService } from '../prisma/prisma.service';
import { ErrorCode, Role } from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';

describe('ClusterService', () => {
  let service: ClusterService;
  const mockActor = {
    userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    role: Role.SUPER_ADMIN,
  };
  let prisma: {
    cluster: {
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
      findMany: jest.Mock;
    };
  };

  beforeEach(() => {
    prisma = {
      cluster: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
      },
    };
    service = new ClusterService(prisma as unknown as PrismaService);
  });

  it('should create a cluster successfully', async () => {
    prisma.cluster.findFirst.mockResolvedValue(null);
    const mockCluster = {
      id: 'uuid-cluster',
      year: 1,
      name: 'Cluster 1',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    prisma.cluster.create.mockResolvedValue(mockCluster);

    const result = await service.create({
      actor: mockActor,
      year: 1,
      name: 'Cluster 1',
    });
    expect(result.id).toBe('uuid-cluster');
    expect(result.year).toBe(1);
    expect(result.name).toBe('Cluster 1');
  });

  it('should throw CONFLICT on duplicate cluster year and name', async () => {
    prisma.cluster.findFirst.mockResolvedValue({ id: 'uuid-existing', year: 1, name: 'Cluster 1' });

    try {
      await service.create({ actor: mockActor, year: 1, name: 'Cluster 1' });
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.CONFLICT);
    }
  });

  it('should throw NOT_FOUND when getting non-existent cluster', async () => {
    prisma.cluster.findUnique.mockResolvedValue(null);

    try {
      await service.get('uuid-missing');
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.NOT_FOUND);
    }
  });

  it('should list clusters with year filter and pagination', async () => {
    prisma.cluster.count.mockResolvedValue(1);
    prisma.cluster.findMany.mockResolvedValue([
      {
        id: 'uuid-1',
        year: 2,
        name: 'Cluster 2',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const result = await service.list({
      actor: mockActor,
      year: 2,
      page: 1,
      pageSize: 20,
    });
    expect(result.items.length).toBe(1);
    expect(result.items[0].year).toBe(2);
    expect(prisma.cluster.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'ACTIVE', year: 2 } }),
    );
  });
});
