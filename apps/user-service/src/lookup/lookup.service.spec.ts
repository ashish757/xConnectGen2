import { LookupService } from './lookup.service';
import { PrismaService } from '../prisma/prisma.service';
import { BatchGroup, BatchStatus, UserStatus } from '@xconnect/contracts';

describe('LookupService', () => {
  let service: LookupService;
  let prisma: {
    batch: { findMany: jest.Mock };
    teacher: { findMany: jest.Mock };
  };

  beforeEach(() => {
    prisma = {
      batch: { findMany: jest.fn() },
      teacher: { findMany: jest.fn() },
    };
    service = new LookupService(prisma as unknown as PrismaService);
  });

  describe('lookupBatchesByCodes', () => {
    it('returns matching batches with id, code, year, batchGroup, status', async () => {
      const mockBatches = [
        {
          id: 'b-1',
          code: 'CSE11',
          year: 1,
          batchGroup: BatchGroup.GROUP_1,
          batchGroupId: 'bg-1',
          batchGroupOld: BatchGroup.GROUP_1,
          status: BatchStatus.ACTIVE,
        },
      ];
      prisma.batch.findMany.mockResolvedValue(mockBatches);
      (prisma as any).batchGroup = {
        findMany: jest.fn().mockResolvedValue([{ id: 'bg-1', name: 'Group 1' }]),
      };

      const result = await service.lookupBatchesByCodes([' CSE11 ', 'ME202']);

      expect(prisma.batch.findMany).toHaveBeenCalledWith({
        where: { code: { in: ['CSE11', 'ME202'] } },
        select: {
          id: true,
          code: true,
          year: true,
          batchGroup: true,
          batchGroupId: true,
          batchGroupOld: true,
          status: true,
        },
      });
      expect(result.batches).toEqual([
        {
          id: 'b-1',
          code: 'CSE11',
          year: 1,
          batchGroup: BatchGroup.GROUP_1,
          batchGroupId: 'bg-1',
          batchGroupName: 'Group 1',
          status: BatchStatus.ACTIVE,
        },
      ]);
    });
  });

  describe('lookupTeachersByEmails', () => {
    it('normalizes emails to lowercase, returns matching teachers with id, name, email, status', async () => {
      const mockTeachers = [
        {
          id: 't-1',
          name: 'Dr. Jane Doe',
          email: 'jane@college.edu',
          status: UserStatus.ACTIVE,
        },
      ];
      prisma.teacher.findMany.mockResolvedValue(mockTeachers);

      const result = await service.lookupTeachersByEmails([' JANE@COLLEGE.EDU ']);

      expect(prisma.teacher.findMany).toHaveBeenCalledWith({
        where: { email: { in: ['jane@college.edu'] } },
        select: {
          id: true,
          name: true,
          email: true,
          status: true,
        },
      });
      expect(result.teachers).toEqual([
        {
          id: 't-1',
          name: 'Dr. Jane Doe',
          email: 'jane@college.edu',
          status: UserStatus.ACTIVE,
        },
      ]);
    });
  });
});
