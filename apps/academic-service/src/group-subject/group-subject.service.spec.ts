import { RpcException } from '@nestjs/microservices';
import { AuditAction, ErrorCode, Role, TimetableStatus } from '@xconnect/contracts';
import { of } from 'rxjs';
import { GroupSubjectService } from './group-subject.service';

describe('GroupSubjectService', () => {
  let service: GroupSubjectService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockUserClient: any;

  const mockActor = {
    userId: '11111111-1111-4111-8111-111111111111',
    role: Role.SUPER_ADMIN,
  };

  const group1Id = '22222222-2222-4222-8222-222222222222';
  const group2Id = '33333333-3333-4333-8333-333333333333';
  const sub1Id = '44444444-4444-4444-8444-444444444444';
  const sub2Id = '55555555-5555-4555-8555-555555555555';

  beforeEach(() => {
    mockPrisma = {
      groupSubject: {
        findMany: jest.fn(),
        deleteMany: jest.fn(),
        createMany: jest.fn(),
        upsert: jest.fn(),
      },
      subject: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
      timetable: {
        findMany: jest.fn(),
      },
      $transaction: jest.fn(async (callback) => {
        return callback(mockPrisma);
      }),
    };

    mockAudit = {
      record: jest.fn().mockResolvedValue({}),
    };

    mockUserClient = {
      send: jest.fn().mockReturnValue(
        of({
          groups: [
            { id: group1Id, name: 'Group 1' },
            { id: group2Id, name: 'Group 2' },
          ],
        }),
      ),
    };

    service = new GroupSubjectService(
      mockPrisma as any,
      mockAudit as any,
      mockUserClient as any,
    );
  });

  describe('get', () => {
    it('returns subjects for a group', async () => {
      mockPrisma.groupSubject.findMany.mockResolvedValue([
        {
          id: 'gs-1',
          batchGroupId: group1Id,
          batchGroupName: 'Group 1',
          subjectId: sub1Id,
          createdAt: new Date('2026-10-24T00:00:00Z'),
          subject: {
            id: sub1Id,
            code: 'CS101',
            name: 'Intro CS',
            departmentId: 'dept-1',
            active: true,
          },
        },
      ]);

      const result = await service.get({ actor: mockActor, batchGroupId: group1Id });
      expect(result).toHaveLength(1);
      expect(result[0].subjectCode).toBe('CS101');
      expect(result[0].batchGroupName).toBe('Group 1');
    });
  });

  describe('listAll', () => {
    it('returns all groups with their subjects grouped', async () => {
      mockPrisma.groupSubject.findMany.mockResolvedValue([
        {
          id: 'gs-1',
          batchGroupId: group1Id,
          batchGroupName: 'Group 1',
          subjectId: sub1Id,
          createdAt: new Date('2026-10-24T00:00:00Z'),
          subject: { id: sub1Id, code: 'CS101', name: 'Intro CS', active: true },
        },
        {
          id: 'gs-2',
          batchGroupId: group2Id,
          batchGroupName: 'Group 2',
          subjectId: sub2Id,
          createdAt: new Date('2026-10-24T00:00:00Z'),
          subject: { id: sub2Id, code: 'ME101', name: 'Thermodynamics', active: true },
        },
      ]);

      const result = await service.listAll();
      expect(result).toHaveLength(2);
      expect(result.find((g) => g.batchGroupId === group1Id)?.subjects).toHaveLength(1);
      expect(result.find((g) => g.batchGroupId === group2Id)?.subjects).toHaveLength(1);
    });
  });

  describe('set', () => {
    it('replaces group subjects atomically and records audit log', async () => {
      mockPrisma.subject.findMany.mockResolvedValue([
        { id: sub1Id, code: 'CS101', name: 'Intro CS', active: true },
        { id: sub2Id, code: 'CS102', name: 'Data Structures', active: true },
      ]);
      mockPrisma.groupSubject.findMany
        .mockResolvedValueOnce([{ subjectId: 'old-sub' }]) // previous rows
        .mockResolvedValueOnce([
          {
            id: 'gs-1',
            batchGroupId: group1Id,
            batchGroupName: 'Group 1',
            subjectId: sub1Id,
            createdAt: new Date(),
            subject: { id: sub1Id, code: 'CS101', name: 'Intro CS', active: true },
          },
        ]); // get() result

      const result = await service.set({
        actor: mockActor,
        batchGroupId: group1Id,
        subjectIds: [sub1Id, sub2Id],
      });

      expect(mockPrisma.groupSubject.deleteMany).toHaveBeenCalledWith({
        where: { batchGroupId: group1Id },
      });
      expect(mockPrisma.groupSubject.createMany).toHaveBeenCalledWith({
        data: [
          { batchGroupId: group1Id, batchGroupName: 'Group 1', subjectId: sub1Id },
          { batchGroupId: group1Id, batchGroupName: 'Group 1', subjectId: sub2Id },
        ],
      });
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.GROUP_SUBJECTS_SET,
          entityId: group1Id,
        }),
        expect.anything(),
      );
      expect(result).toHaveLength(1);
    });

    it('rejects if a subject is inactive', async () => {
      mockPrisma.subject.findMany.mockResolvedValue([
        { id: sub1Id, code: 'CS101', name: 'Intro CS', active: false },
      ]);

      await expect(
        service.set({
          actor: mockActor,
          batchGroupId: group1Id,
          subjectIds: [sub1Id],
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('add', () => {
    it('adds a single subject to a group and records audit log', async () => {
      mockPrisma.subject.findUnique.mockResolvedValue({
        id: sub1Id,
        code: 'CS101',
        name: 'Intro CS',
        active: true,
      });
      mockPrisma.groupSubject.findMany.mockResolvedValue([
        {
          id: 'gs-1',
          batchGroupId: group1Id,
          batchGroupName: 'Group 1',
          subjectId: sub1Id,
          createdAt: new Date(),
          subject: { id: sub1Id, code: 'CS101', name: 'Intro CS', active: true },
        },
      ]);

      const result = await service.add({
        actor: mockActor,
        batchGroupId: group1Id,
        subjectId: sub1Id,
      });

      expect(mockPrisma.groupSubject.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            batchGroupId_subjectId: {
              batchGroupId: group1Id,
              subjectId: sub1Id,
            },
          },
        }),
      );
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.GROUP_SUBJECT_ADDED,
          entityId: group1Id,
        }),
        expect.anything(),
      );
      expect(result).toHaveLength(1);
    });
  });

  describe('swap', () => {
    it('swaps subject lists between two groups atomically', async () => {
      mockPrisma.groupSubject.findMany
        .mockResolvedValueOnce([{ subjectId: sub1Id }]) // group 1 subjects
        .mockResolvedValueOnce([{ subjectId: sub2Id }]); // group 2 subjects

      const res = await service.swap({
        actor: mockActor,
        group1Id,
        group2Id,
      });

      expect(res.success).toBe(true);
      expect(mockPrisma.groupSubject.deleteMany).toHaveBeenCalledWith({
        where: { batchGroupId: { in: [group1Id, group2Id] } },
      });
      expect(mockPrisma.groupSubject.createMany).toHaveBeenCalledWith({
        data: [{ batchGroupId: group1Id, batchGroupName: 'Group 1', subjectId: sub2Id }],
      });
      expect(mockPrisma.groupSubject.createMany).toHaveBeenCalledWith({
        data: [{ batchGroupId: group2Id, batchGroupName: 'Group 2', subjectId: sub1Id }],
      });
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.GROUP_SUBJECTS_SWAPPED,
        }),
        expect.anything(),
      );
    });

    it('rejects swapping group with itself', async () => {
      await expect(
        service.swap({
          actor: mockActor,
          group1Id,
          group2Id: group1Id,
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('reportInvalidSlots', () => {
    it('identifies and reports slots whose subject is not in group subjects', async () => {
      mockPrisma.timetable.findMany.mockResolvedValue([
        {
          id: 'tt-1',
          name: 'Fall Timetable',
          batchId: 'batch-1',
          batchCode: 'CSE11',
          batchGroupId: group1Id,
          batchGroupName: 'Group 1',
          status: TimetableStatus.ACTIVE,
          slots: [
            {
              id: 'slot-valid',
              dayOfWeek: 1,
              periodNumber: 1,
              subjectId: sub1Id,
              subject: { code: 'CS101', name: 'Intro CS' },
            },
            {
              id: 'slot-invalid',
              dayOfWeek: 1,
              periodNumber: 2,
              subjectId: 'sub-unallowed',
              subject: { code: 'ME999', name: 'Forbidden ME' },
            },
          ],
        },
      ]);

      mockPrisma.groupSubject.findMany.mockResolvedValue([
        { batchGroupId: group1Id, subjectId: sub1Id },
      ]);

      const report = await service.reportInvalidSlots();
      expect(report.count).toBe(1);
      expect(report.invalidSlots[0].slotId).toBe('slot-invalid');
      expect(report.invalidSlots[0].subjectCode).toBe('ME999');
    });
  });
});
