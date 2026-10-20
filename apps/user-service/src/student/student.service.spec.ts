import { StudentService } from './student.service';
import { PrismaService } from '../prisma/prisma.service';
import { BatchStatus, ErrorCode, SubGroup, UserStatus } from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';

describe('StudentService', () => {
  let service: StudentService;
  let prisma: {
    student: {
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
      findMany: jest.Mock;
    };
    batch: {
      findUnique: jest.Mock;
    };
  };

  beforeEach(() => {
    prisma = {
      student: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
      },
      batch: {
        findUnique: jest.fn(),
      },
    };
    service = new StudentService(prisma as unknown as PrismaService);
  });

  it('should create a student successfully when batch is active', async () => {
    prisma.batch.findUnique.mockResolvedValue({ id: 'batch-1', code: 'CSE11', status: BatchStatus.ACTIVE });
    prisma.student.findFirst.mockResolvedValue(null);
    const mockStudent = {
      id: 'student-1',
      admissionNumber: '21CS001',
      name: 'John Doe',
      phone: '9876543210',
      collegeEmail: 'johndoe@college.edu',
      batchId: 'batch-1',
      subGroup: SubGroup.G1,
      status: UserStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    prisma.student.create.mockResolvedValue(mockStudent);

    const result = await service.create({
      admissionNumber: '21CS001',
      name: 'John Doe',
      phone: '9876543210',
      collegeEmail: 'johndoe@college.edu',
      batchId: 'batch-1',
      subGroup: SubGroup.G1,
    });

    expect(result.id).toBe('student-1');
    expect(result.admissionNumber).toBe('21CS001');
    expect(result.status).toBe(UserStatus.ACTIVE);
  });

  it('should reject student creation if batch is inactive', async () => {
    prisma.batch.findUnique.mockResolvedValue({ id: 'batch-1', code: 'CSE11', status: BatchStatus.INACTIVE });

    try {
      await service.create({
        admissionNumber: '21CS001',
        name: 'John Doe',
        phone: '9876543210',
        collegeEmail: 'johndoe@college.edu',
        batchId: 'batch-1',
      });
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(err.getError().message).toContain('not active');
    }
  });

  it('should throw CONFLICT on duplicate admission number or college email', async () => {
    prisma.batch.findUnique.mockResolvedValue({ id: 'batch-1', code: 'CSE11', status: BatchStatus.ACTIVE });
    prisma.student.findFirst.mockResolvedValue({
      id: 'existing',
      admissionNumber: '21CS001',
      collegeEmail: 'other@college.edu',
    });

    try {
      await service.create({
        admissionNumber: '21CS001',
        name: 'John Doe',
        phone: '9876543210',
        collegeEmail: 'johndoe@college.edu',
        batchId: 'batch-1',
      });
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.CONFLICT);
    }
  });

  it('should throw NOT_FOUND for unknown student id', async () => {
    prisma.student.findUnique.mockResolvedValue(null);

    try {
      await service.get('missing-uuid');
      fail('Expected RpcException');
    } catch (err: any) {
      expect(err.getError().code).toBe(ErrorCode.NOT_FOUND);
    }
  });
});
