import { RpcException } from '@nestjs/microservices';
import { BatchGroup, BatchStatus, ErrorCode } from '@xconnect/contracts';
import { CatalogService } from './catalog.service';
import { PrismaService } from '../prisma/prisma.service';

describe('CatalogService', () => {
  let service: CatalogService;
  let prisma: Partial<Record<keyof PrismaService, any>>;

  beforeEach(() => {
    prisma = {
      batch: {
        count: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
      department: {
        findMany: jest.fn(),
      },
      batchGroup: {
        findMany: jest.fn(),
      },
      branch: {
        findMany: jest.fn(),
      },
      cluster: {
        findMany: jest.fn(),
      },
      student: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
      teacher: {
        findMany: jest.fn(),
      },
    };

    service = new CatalogService(prisma as unknown as PrismaService);
  });

  describe('listBatches', () => {
    it('queries ACTIVE batches only, applies ordering by year, cluster name, and code, and returns sanitized data', async () => {
      const mockBatches = [
        {
          id: 'b-1',
          code: 'CSE11',
          year: 1,
          batchGroup: BatchGroup.GROUP_1,
          cluster: { id: 'c-1', name: 'Cluster 1' },
          department: { id: 'd-1', code: 'CSE', name: 'Computer Science' },
        },
        {
          id: 'b-2',
          code: 'ECE11',
          year: 1,
          batchGroup: null,
          cluster: { id: 'c-1', name: 'Cluster 1' },
          department: { id: 'd-2', code: 'ECE', name: 'Electronics' },
        },
      ];

      (prisma.batch.count as jest.Mock).mockResolvedValue(2);
      (prisma.batch.findMany as jest.Mock).mockResolvedValue(mockBatches);

      const result = await service.listBatches({
        year: 1,
        departmentId: 'd-1',
        clusterId: 'c-1',
        page: 1,
        pageSize: 50,
      });

      expect(prisma.batch.findMany).toHaveBeenCalledWith({
        where: {
          status: BatchStatus.ACTIVE,
          year: 1,
          departmentId: 'd-1',
          clusterId: 'c-1',
        },
        skip: 0,
        take: 50,
        orderBy: [
          { year: 'asc' },
          { cluster: { name: 'asc' } },
          { code: 'asc' },
        ],
        select: {
          id: true,
          code: true,
          year: true,
          batchGroup: true,
          batchGroupId: true,
          batchGroupRef: {
            select: {
              id: true,
              name: true,
            },
          },
          branchId: true,
          cluster: {
            select: {
              id: true,
              name: true,
            },
          },
          department: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
          branch: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
        },
      });

      expect(result.total).toBe(2);
      expect(result.items).toHaveLength(2);
      expect(result.items[0]).toEqual({
        id: 'b-1',
        code: 'CSE11',
        year: 1,
        batchGroup: BatchGroup.GROUP_1,
        cluster: { id: 'c-1', name: 'Cluster 1' },
        department: { id: 'd-1', code: 'CSE', name: 'Computer Science' },
      });

      // Strict check: verify NO personal data (students, emails, phones) exists anywhere in result
      const jsonString = JSON.stringify(result);
      expect(jsonString).not.toContain('student');
      expect(jsonString).not.toContain('phone');
      expect(jsonString).not.toContain('email');
      expect(jsonString).not.toContain('admissionNumber');
    });

    it('caps pageSize at 200', async () => {
      (prisma.batch.count as jest.Mock).mockResolvedValue(0);
      (prisma.batch.findMany as jest.Mock).mockResolvedValue([]);

      await service.listBatches({
        pageSize: 500,
      });

      expect(prisma.batch.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 200,
        }),
      );
    });
  });

  describe('getBatch', () => {
    it('retrieves batch by id regardless of ACTIVE/INACTIVE status and returns sanitized detail with status', async () => {
      const mockBatch = {
        id: 'b-inactive',
        code: 'ME11',
        year: 2,
        batchGroup: BatchGroup.GROUP_2,
        status: BatchStatus.INACTIVE,
        cluster: { id: 'c-2', name: 'Cluster 2' },
        department: { id: 'd-3', code: 'ME', name: 'Mechanical' },
      };

      (prisma.batch.findUnique as jest.Mock).mockResolvedValue(mockBatch);

      const result = await service.getBatch('b-inactive');

      expect(prisma.batch.findUnique).toHaveBeenCalledWith({
        where: { id: 'b-inactive' },
        select: {
          id: true,
          code: true,
          year: true,
          batchGroup: true,
          batchGroupId: true,
          batchGroupRef: {
            select: {
              id: true,
              name: true,
            },
          },
          status: true,
          branchId: true,
          cluster: {
            select: {
              id: true,
              name: true,
            },
          },
          department: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
          branch: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
        },
      });

      expect(result).toEqual({
        id: 'b-inactive',
        code: 'ME11',
        year: 2,
        batchGroup: BatchGroup.GROUP_2,
        status: BatchStatus.INACTIVE,
        cluster: { id: 'c-2', name: 'Cluster 2' },
        department: { id: 'd-3', code: 'ME', name: 'Mechanical' },
      });

      // Strict check: verify NO personal data
      const jsonString = JSON.stringify(result);
      expect(jsonString).not.toContain('student');
      expect(jsonString).not.toContain('phone');
      expect(jsonString).not.toContain('email');
    });

    it('throws NOT_FOUND RpcException if batch does not exist', async () => {
      (prisma.batch.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.getBatch('missing-id')).rejects.toThrow(RpcException);
      try {
        await service.getBatch('missing-id');
      } catch (err: any) {
        expect(err.getError()).toMatchObject({
          code: ErrorCode.NOT_FOUND,
        });
      }
    });
  });

  describe('getFilters', () => {
    it('returns all departments and clusters without personal data', async () => {
      (prisma.department.findMany as jest.Mock).mockResolvedValue([
        { id: 'd-1', code: 'CSE', name: 'Computer Science' },
      ]);
      (prisma.cluster.findMany as jest.Mock).mockResolvedValue([
        { id: 'c-1', year: 1, name: 'Cluster 1' },
      ]);
      (prisma.branch.findMany as jest.Mock).mockResolvedValue([
        { id: 'br-1', code: 'CSE', name: 'Computer Science' },
      ]);
      (prisma.batchGroup.findMany as jest.Mock).mockResolvedValue([
        { id: 'bg-1', name: 'Group 1' },
      ]);

      const result = await service.getFilters();

      expect(result.departments).toEqual([
        { id: 'd-1', code: 'CSE', name: 'Computer Science' },
      ]);
      expect(result.clusters).toEqual([
        { id: 'c-1', year: 1, name: 'Cluster 1' },
      ]);
      expect(result.branches).toEqual([
        { id: 'br-1', code: 'CSE', name: 'Computer Science' },
      ]);
      expect(result.batchGroups).toEqual([
        { id: 'bg-1', name: 'Group 1' },
      ]);

      // Strict check: verify NO personal data
      const jsonString = JSON.stringify(result);
      expect(jsonString).not.toContain('student');
      expect(jsonString).not.toContain('phone');
      expect(jsonString).not.toContain('email');
    });
  });

  describe('getRoster', () => {
    it('throws NOT_FOUND if batch does not exist', async () => {
      (prisma.batch.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        service.getRoster({ batchId: 'missing-batch' }),
      ).rejects.toThrow(RpcException);
    });

    it('returns active students ordered by admissionNumber with studentId, admissionNumber, name, subGroup only (no phone/email)', async () => {
      (prisma.batch.findUnique as jest.Mock).mockResolvedValue({ id: 'b-1' });
      (prisma.student.findMany as jest.Mock).mockResolvedValue([
        {
          id: 's-1',
          admissionNumber: 'ADM001',
          name: 'Alice',
          subGroup: 'G1',
        },
        {
          id: 's-2',
          admissionNumber: 'ADM002',
          name: 'Bob',
          subGroup: 'G2',
        },
      ]);

      const result = await service.getRoster({ batchId: 'b-1' });

      expect(result.total).toBe(2);
      expect(result.students).toEqual([
        {
          studentId: 's-1',
          admissionNumber: 'ADM001',
          name: 'Alice',
          subGroup: 'G1',
        },
        {
          studentId: 's-2',
          admissionNumber: 'ADM002',
          name: 'Bob',
          subGroup: 'G2',
        },
      ]);

      // Strict check: NO email or phone exposed
      const json = JSON.stringify(result);
      expect(json).not.toContain('phone');
      expect(json).not.toContain('email');
    });

    it('filters by subGroup when provided', async () => {
      (prisma.batch.findUnique as jest.Mock).mockResolvedValue({ id: 'b-1' });
      (prisma.student.findMany as jest.Mock).mockResolvedValue([
        {
          id: 's-1',
          admissionNumber: 'ADM001',
          name: 'Alice',
          subGroup: 'G1',
        },
      ]);

      const result = await service.getRoster({
        batchId: 'b-1',
        subGroup: 'G1' as any,
      });

      expect(prisma.student.findMany).toHaveBeenCalledWith({
        where: {
          batchId: 'b-1',
          status: 'ACTIVE',
          sections: {
            some: {
              partition: 'LAB',
              code: 'G1',
            },
          },
        },
        select: {
          id: true,
          admissionNumber: true,
          name: true,
          subGroup: true,
          sections: {
            select: {
              partition: true,
              code: true,
            },
          },
        },
        orderBy: { admissionNumber: 'asc' },
      });
      expect(result.total).toBe(1);
    });
  });

  describe('getStudentMe', () => {
    it('throws NOT_FOUND if student does not exist', async () => {
      (prisma.student.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.getStudentMe('missing-student')).rejects.toThrow(
        RpcException,
      );
    });

    it('returns student batch info and subgroup', async () => {
      (prisma.student.findUnique as jest.Mock).mockResolvedValue({
        id: 's-1',
        subGroup: 'G1',
        batch: {
          id: 'b-1',
          code: 'CSE11',
          batchGroup: 'GROUP_1',
        },
      });

      const result = await service.getStudentMe('s-1');

      expect(result).toEqual({
        batchId: 'b-1',
        batchCode: 'CSE11',
        batchGroup: 'GROUP_1',
        subGroup: 'G1',
      });
    });
  });

  describe('getTeachersByIds', () => {
    it('returns id and name only, omitting unknown ids', async () => {
      (prisma.teacher.findMany as jest.Mock).mockResolvedValue([
        { id: 't-1', name: 'Dr. Smith' },
      ]);

      const result = await service.getTeachersByIds(['t-1', 'unknown-t']);

      expect(result.teachers).toEqual([{ id: 't-1', name: 'Dr. Smith' }]);
      // Strict check: no email or phone
      const json = JSON.stringify(result);
      expect(json).not.toContain('email');
      expect(json).not.toContain('phone');
    });
  });
});
