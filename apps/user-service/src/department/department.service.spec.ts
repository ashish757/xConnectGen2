import { DepartmentService } from './department.service';
import { PrismaService } from '../prisma/prisma.service';
import { ErrorCode, Role } from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';

describe('DepartmentService', () => {
  let service: DepartmentService;
  const mockActor = {
    userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    role: Role.SUPER_ADMIN,
  };
  let prisma: {
    department: {
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
      findMany: jest.Mock;
    };
    teacher: {
      count: jest.Mock;
    };
    branch: {
      count: jest.Mock;
    };
  };

  beforeEach(() => {
    prisma = {
      department: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
      },
      teacher: {
        count: jest.fn(),
      },
      branch: {
        count: jest.fn(),
      },
    };
    service = new DepartmentService(prisma as unknown as PrismaService);
  });

  it('should create a department successfully', async () => {
    prisma.department.findFirst.mockResolvedValue(null);
    const mockDept = {
      id: 'uuid-1',
      name: 'Computer Science',
      code: 'CSE',
      status: 'ACTIVE',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    prisma.department.create.mockResolvedValue(mockDept);

    const result = await service.create({
      actor: mockActor,
      name: 'Computer Science',
      code: 'CSE',
    });
    expect(result.id).toBe('uuid-1');
    expect(result.code).toBe('CSE');
    expect(result.status).toBe('ACTIVE');
  });

  it('should throw CONFLICT on duplicate department code or name', async () => {
    prisma.department.findFirst.mockResolvedValue({ id: 'uuid-existing', code: 'CSE', name: 'Other' });

    await expect(
      service.create({ actor: mockActor, name: 'Computer Science', code: 'CSE' }),
    ).rejects.toThrow(RpcException);

    try {
      await service.create({ actor: mockActor, name: 'Computer Science', code: 'CSE' });
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.CONFLICT);
    }
  });

  it('should throw NOT_FOUND when updating non-existent department', async () => {
    prisma.department.findUnique.mockResolvedValue(null);

    try {
      await service.update({ actor: mockActor, id: 'uuid-missing', name: 'New' });
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.NOT_FOUND);
    }
  });

  it('should throw NOT_FOUND when getting non-existent department', async () => {
    prisma.department.findUnique.mockResolvedValue(null);

    try {
      await service.get('uuid-missing');
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.NOT_FOUND);
    }
  });

  it('should enforce pagination limits in list', async () => {
    prisma.department.count.mockResolvedValue(50);
    prisma.department.findMany.mockResolvedValue([]);

    const result = await service.list({ actor: mockActor, page: 0, pageSize: 200 });
    expect(result.page).toBe(1);
    expect(result.pageSize).toBe(100);
    expect(prisma.department.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 100 }),
    );
  });

  it('should reject deactivation when active dependents exist', async () => {
    prisma.department.findUnique.mockResolvedValue({
      id: 'uuid-1',
      name: 'Computer Science',
      code: 'CSE',
      status: 'ACTIVE',
    });
    prisma.teacher.count.mockResolvedValue(2);
    prisma.branch.count.mockResolvedValue(1);

    try {
      await service.setStatus({
        actor: mockActor,
        id: 'uuid-1',
        status: 'INACTIVE' as any,
      });
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.DEPENDENTS_EXIST);
    }
  });

  it('should allow deactivation when no active dependents exist', async () => {
    prisma.department.findUnique.mockResolvedValue({
      id: 'uuid-1',
      name: 'Computer Science',
      code: 'CSE',
      status: 'ACTIVE',
    });
    prisma.teacher.count.mockResolvedValue(0);
    prisma.branch.count.mockResolvedValue(0);
    prisma.department.update.mockResolvedValue({
      id: 'uuid-1',
      name: 'Computer Science',
      code: 'CSE',
      status: 'INACTIVE',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.setStatus({
      actor: mockActor,
      id: 'uuid-1',
      status: 'INACTIVE' as any,
    });
    expect(result.status).toBe('INACTIVE');
  });
});
