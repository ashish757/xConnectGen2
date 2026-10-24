import { SectionService } from './section.service';
import { ActorContext, Role } from '@xconnect/contracts';

describe('SectionService', () => {
  let service: SectionService;
  let prisma: {
    batch: {
      findUnique: jest.Mock;
    };
    studentSection: {
      upsert: jest.Mock;
      deleteMany: jest.Mock;
      findMany: jest.Mock;
    };
    student: {
      update: jest.Mock;
      findMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let auditService: {
    record: jest.Mock;
  };

  const mockActor: ActorContext = {
    userId: 'u1',
    role: Role.SUPER_ADMIN,
  };

  beforeEach(() => {
    prisma = {
      batch: {
        findUnique: jest.fn(),
      },
      studentSection: {
        upsert: jest.fn(),
        deleteMany: jest.fn(),
        findMany: jest.fn(),
      },
      student: {
        update: jest.fn(),
        findMany: jest.fn(),
      },
      $transaction: jest.fn(async (cb) => cb(prisma)),
    };

    auditService = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    service = new SectionService(prisma as any, auditService as any);
  });

  describe('setBatchSections', () => {
    it('upserts sections and updates subGroup for LAB partition', async () => {
      prisma.batch.findUnique.mockResolvedValue({ id: 'b-1', code: 'CSE14' });

      const result = await service.setBatchSections({
        actor: mockActor,
        batchId: 'b-1',
        partition: 'LAB',
        assignments: [
          { studentId: 's-1', code: 'G1' },
          { studentId: 's-2', code: null },
        ],
      });

      expect(prisma.studentSection.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { studentId_partition: { studentId: 's-1', partition: 'LAB' } },
          create: { studentId: 's-1', partition: 'LAB', code: 'G1' },
          update: { code: 'G1' },
        }),
      );
      expect(prisma.student.update).toHaveBeenCalledWith({
        where: { id: 's-1' },
        data: { subGroup: 'G1' },
      });
      expect(prisma.studentSection.deleteMany).toHaveBeenCalledWith({
        where: { studentId: 's-2', partition: 'LAB' },
      });
      expect(result.assignedCount).toBe(1);
      expect(result.unassignedCount).toBe(1);
    });
  });

  describe('listBatchSections', () => {
    it('returns grouped section details for a batch and partition', async () => {
      prisma.batch.findUnique.mockResolvedValue({ id: 'b-1' });
      prisma.student.findMany.mockResolvedValue([
        {
          id: 's-1',
          name: 'Alice',
          admissionNumber: 'ADM1',
          sections: [{ code: 'G1' }],
        },
        {
          id: 's-2',
          name: 'Bob',
          admissionNumber: 'ADM2',
          sections: [],
        },
      ]);

      const result = await service.listBatchSections({
        actor: mockActor,
        batchId: 'b-1',
        partition: 'LAB',
      });

      expect(result.partition).toBe('LAB');
      expect(result.sections).toHaveLength(1);
      expect(result.sections[0].code).toBe('G1');
      expect(result.sections[0].studentCount).toBe(1);
      expect(result.unassignedStudents).toHaveLength(1);
      expect(result.unassignedStudents[0].name).toBe('Bob');
    });
  });

  describe('getBatchPartitions', () => {
    it('returns all distinct partitions for a batch with section counts', async () => {
      prisma.batch.findUnique.mockResolvedValue({ id: 'b-1' });
      prisma.studentSection.findMany.mockResolvedValue([
        { partition: 'LAB', code: 'G1' },
        { partition: 'LAB', code: 'G1' },
        { partition: 'LAB', code: 'G2' },
        { partition: 'VA301', code: 'DV1' },
      ]);

      const result = await service.getBatchPartitions({
        actor: mockActor,
        batchId: 'b-1',
      });

      expect(result.partitions).toHaveLength(2);
      const lab = result.partitions.find((p) => p.partition === 'LAB');
      expect(lab?.sections).toEqual([
        { code: 'G1', studentCount: 2 },
        { code: 'G2', studentCount: 1 },
      ]);
    });
  });
});
