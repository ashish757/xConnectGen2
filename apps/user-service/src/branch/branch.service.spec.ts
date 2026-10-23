import { BranchService } from './branch.service';
import { PrismaService } from '../prisma/prisma.service';
import { BranchStatus, ErrorCode, Role } from '@xconnect/contracts';

describe('BranchService', () => {
  let service: BranchService;
  const mockActor = {
    userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    role: Role.SUPER_ADMIN,
  };
  let prisma: {
    branch: {
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
      findMany: jest.Mock;
    };
    department: {
      findUnique: jest.Mock;
    };
    batch: {
      count: jest.Mock;
    };
  };

  beforeEach(() => {
    prisma = {
      branch: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
      },
      department: {
        findUnique: jest.fn(),
      },
      batch: {
        count: jest.fn(),
      },
    };
    service = new BranchService(prisma as unknown as PrismaService);
  });

  it('should create a branch successfully', async () => {
    prisma.branch.findFirst.mockResolvedValue(null);
    const mockBranch = {
      id: 'branch-1',
      code: 'CSE',
      name: 'Computer Science and Engineering',
      homeDepartmentId: null,
      homeDepartment: null,
      status: BranchStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    prisma.branch.create.mockResolvedValue(mockBranch);

    const result = await service.create({
      actor: mockActor,
      code: 'CSE',
      name: 'Computer Science and Engineering',
    });

    expect(result.id).toBe('branch-1');
    expect(result.code).toBe('CSE');
    expect(result.status).toBe(BranchStatus.ACTIVE);
  });

  it('should throw CONFLICT on duplicate branch code or name', async () => {
    prisma.branch.findFirst.mockResolvedValue({
      id: 'existing-id',
      code: 'CSE',
      name: 'Computer Science',
    });

    try {
      await service.create({
        actor: mockActor,
        code: 'CSE',
        name: 'Computer Science',
      });
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.CONFLICT);
    }
  });

  it('should update branch status', async () => {
    prisma.branch.findUnique.mockResolvedValue({
      id: 'branch-1',
      code: 'CSE',
      name: 'Computer Science',
      status: BranchStatus.ACTIVE,
      homeDepartmentId: null,
      homeDepartment: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    prisma.batch.count.mockResolvedValue(0);
    prisma.branch.update.mockResolvedValue({
      id: 'branch-1',
      code: 'CSE',
      name: 'Computer Science',
      status: BranchStatus.INACTIVE,
      homeDepartmentId: null,
      homeDepartment: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.setStatus({
      actor: mockActor,
      id: 'branch-1',
      status: BranchStatus.INACTIVE,
    });

    expect(result.status).toBe(BranchStatus.INACTIVE);
  });

  it('should reject deactivation when active batches exist', async () => {
    prisma.branch.findUnique.mockResolvedValue({
      id: 'branch-1',
      code: 'CSE',
      name: 'Computer Science',
      status: BranchStatus.ACTIVE,
    });
    prisma.batch.count.mockResolvedValue(3);

    try {
      await service.setStatus({
        actor: mockActor,
        id: 'branch-1',
        status: BranchStatus.INACTIVE,
      });
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.DEPENDENTS_EXIST);
      expect(err.getError().details.activeBatchesCount).toBe(3);
    }
  });
});
