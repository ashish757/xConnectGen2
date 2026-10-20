import { TeacherService } from './teacher.service';
import { PrismaService } from '../prisma/prisma.service';
import { ErrorCode, UserStatus } from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';

describe('TeacherService', () => {
  let service: TeacherService;
  let prisma: {
    teacher: {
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
      teacher: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
      },
    };
    service = new TeacherService(prisma as unknown as PrismaService);
  });

  it('should create a teacher successfully', async () => {
    prisma.teacher.findFirst.mockResolvedValue(null);
    const mockTeacher = {
      id: 'teacher-1',
      name: 'Dr. Jane Smith',
      email: 'janesmith@college.edu',
      employeeId: 'EMP001',
      phone: '9876543210',
      status: UserStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    prisma.teacher.create.mockResolvedValue(mockTeacher);

    const result = await service.create({
      name: 'Dr. Jane Smith',
      email: 'janesmith@college.edu',
      employeeId: 'EMP001',
      phone: '9876543210',
    });

    expect(result.id).toBe('teacher-1');
    expect(result.email).toBe('janesmith@college.edu');
    expect(result.status).toBe(UserStatus.ACTIVE);
  });

  it('should throw CONFLICT on duplicate email or employeeId', async () => {
    prisma.teacher.findFirst.mockResolvedValue({
      id: 'existing',
      email: 'janesmith@college.edu',
      employeeId: 'EMP001',
    });

    try {
      await service.create({
        name: 'Jane',
        email: 'janesmith@college.edu',
        employeeId: 'EMP002',
      });
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.CONFLICT);
    }
  });

  it('should throw NOT_FOUND for unknown teacher id', async () => {
    prisma.teacher.findUnique.mockResolvedValue(null);

    try {
      await service.get('missing-uuid');
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.NOT_FOUND);
    }
  });

  it('should set status only on setStatus', async () => {
    prisma.teacher.findUnique.mockResolvedValue({
      id: 'teacher-1',
      status: UserStatus.ACTIVE,
    });
    prisma.teacher.update.mockResolvedValue({
      id: 'teacher-1',
      name: 'Dr. Jane',
      email: 'jane@college.edu',
      employeeId: null,
      phone: null,
      status: UserStatus.INACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.setStatus('teacher-1', UserStatus.INACTIVE);
    expect(result.status).toBe(UserStatus.INACTIVE);
    expect(prisma.teacher.update).toHaveBeenCalledWith({
      where: { id: 'teacher-1' },
      data: { status: UserStatus.INACTIVE },
    });
  });
});
