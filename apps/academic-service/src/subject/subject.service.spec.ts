import { SubjectService } from './subject.service';
import { ErrorCode, Role } from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';

describe('SubjectService', () => {
  let service: SubjectService;
  let mockPrisma: any;
  let mockAudit: any;

  const actor = {
    userId: '99999999-9999-9999-9999-999999999999',
    role: Role.SUPER_ADMIN,
  };

  beforeEach(() => {
    mockAudit = {
      record: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    };
    mockPrisma = {
      subject: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      timetableSlot: {
        findMany: jest.fn(),
      },
      $queryRaw: jest.fn().mockResolvedValue([
        { id: 'dept-1', code: 'CSE', name: 'Computer Science and Engineering' },
      ]),
      $queryRawUnsafe: jest.fn().mockResolvedValue([
        { id: 'dept-1', code: 'CSE', name: 'Computer Science and Engineering' },
      ]),
      $transaction: jest.fn((callback) => callback(mockPrisma)),
    };

    service = new SubjectService(mockPrisma, mockAudit);
  });

  describe('create', () => {
    it('trims and uppercases subject code', async () => {
      mockPrisma.subject.findUnique.mockResolvedValue(null);
      mockPrisma.subject.create.mockResolvedValue({
        id: 'sub-1',
        code: 'CS101',
        name: 'Computer Networks',
        departmentId: 'dept-1',
        departmentCode: 'CSE',
        departmentName: 'Computer Science and Engineering',
        active: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.create({
        actor,
        code: '  cs101  ',
        name: '  Computer Networks  ',
        departmentId: 'dept-1',
      });

      expect(mockPrisma.subject.findUnique).toHaveBeenCalledWith({ where: { code: 'CS101' } });
      expect(mockPrisma.subject.create).toHaveBeenCalledWith({
        data: {
          code: 'CS101',
          name: 'Computer Networks',
          departmentId: 'dept-1',
          departmentCode: 'CSE',
          departmentName: 'Computer Science and Engineering',
          shortName: null,
          type: 'THEORY',
          active: true,
        },
      });
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SUBJECT_CREATE',
          entityType: 'Subject',
          entityId: 'sub-1',
        }),
        expect.anything(),
      );
      expect(res.code).toBe('CS101');
    });

    it('rejects duplicate subject code with CONFLICT', async () => {
      mockPrisma.subject.findUnique.mockResolvedValue({ id: 'existing-id', code: 'CS101' });

      try {
        await service.create({
          actor,
          code: 'CS101',
          name: 'Computer Networks',
          departmentId: 'dept-1',
        });
        fail('Should have thrown');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.CONFLICT);
        expect(err.getError().message).toContain('already exists');
      }
    });

    it('rejects create without departmentId with VALIDATION_FAILED', async () => {
      try {
        await service.create({
          actor,
          code: 'CS102',
          name: 'Algo',
        } as any);
        fail('Should have thrown');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.getError().message).toContain('departmentId is required');
      }
    });
  });

  describe('get', () => {
    it('throws NOT_FOUND if subject does not exist', async () => {
      mockPrisma.subject.findUnique.mockResolvedValue(null);

      try {
        await service.get({ actor, id: 'missing-uuid' });
        fail('Should have thrown');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.NOT_FOUND);
      }
    });

    it('returns subject response if found', async () => {
      mockPrisma.subject.findUnique.mockResolvedValue({
        id: 'sub-1',
        code: 'CS101',
        name: 'Intro to CS',
        departmentId: 'dept-1',
        departmentCode: 'CSE',
        departmentName: 'Computer Science and Engineering',
        active: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.get({ actor, id: 'sub-1' });
      expect(res.id).toBe('sub-1');
      expect(res.code).toBe('CS101');
    });
  });

  describe('update', () => {
    it('updates name and active status and records audit entry', async () => {
      mockPrisma.subject.findUnique.mockResolvedValue({
        id: 'sub-1',
        code: 'CS101',
        name: 'Old Name',
        departmentId: 'dept-1',
        departmentCode: 'CSE',
        departmentName: 'Computer Science and Engineering',
        active: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      mockPrisma.subject.update.mockResolvedValue({
        id: 'sub-1',
        code: 'CS101',
        name: 'New Name',
        departmentId: 'dept-1',
        departmentCode: 'CSE',
        departmentName: 'Computer Science and Engineering',
        active: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.update({
        actor,
        id: 'sub-1',
        name: 'New Name',
        active: false,
      });

      expect(mockPrisma.subject.update).toHaveBeenCalledWith({
        where: { id: 'sub-1' },
        data: { name: 'New Name', active: false },
      });
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SUBJECT_UPDATE',
          entityType: 'Subject',
          entityId: 'sub-1',
        }),
        expect.anything(),
      );
      expect(res.name).toBe('New Name');
      expect(res.active).toBe(false);
    });

    it('throws NOT_FOUND when updating non-existent subject', async () => {
      mockPrisma.subject.findUnique.mockResolvedValue(null);

      try {
        await service.update({ actor, id: 'missing-id', name: 'New' });
        fail('Should have thrown');
      } catch (err: any) {
        expect(err.getError().code).toBe(ErrorCode.NOT_FOUND);
      }
    });
  });

  describe('list and catalog', () => {
    it('lists subjects with pagination and search filter', async () => {
      mockPrisma.subject.count.mockResolvedValue(1);
      mockPrisma.subject.findMany.mockResolvedValue([
        {
          id: 'sub-1',
          code: 'CS101',
          name: 'Computer Networks',
          departmentId: 'dept-1',
          departmentCode: 'CSE',
          departmentName: 'Computer Science and Engineering',
          active: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]);

      const res = await service.list({
        actor,
        page: 1,
        pageSize: 10,
        search: 'net',
        active: true,
      });

      expect(res.total).toBe(1);
      expect(res.items).toHaveLength(1);
      expect(res.items[0].code).toBe('CS101');
      expect(mockPrisma.subject.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 0,
          take: 10,
          where: {
            active: true,
            OR: [
              { code: { contains: 'net', mode: 'insensitive' } },
              { name: { contains: 'net', mode: 'insensitive' } },
              { shortName: { contains: 'net', mode: 'insensitive' } },
            ],
          },
        }),
      );
    });

    it('lists catalog active subjects without extra metadata', async () => {
      mockPrisma.subject.findMany.mockResolvedValue([
        { id: 'sub-1', code: 'CS101', name: 'Intro', shortName: null, type: 'THEORY' },
      ]);

      const res = await service.listCatalog();
      expect(res.items).toEqual([{ id: 'sub-1', code: 'CS101', name: 'Intro', shortName: null, type: 'THEORY' }]);
      expect(mockPrisma.subject.findMany).toHaveBeenCalledWith({
        where: { active: true },
        select: { id: true, code: true, name: true, shortName: true, type: true },
        orderBy: { code: 'asc' },
      });
    });

    it('lists catalog with teacherId prioritizing taught subjects', async () => {
      mockPrisma.subject.findMany.mockResolvedValue([
        { id: 'sub-1', code: 'CS101', name: 'Intro', shortName: null, type: 'THEORY' },
        { id: 'sub-2', code: 'CS201', name: 'Data Structures', shortName: null, type: 'THEORY' },
      ]);
      mockPrisma.timetableSlot.findMany.mockResolvedValue([{ subjectId: 'sub-2' }]);

      const res = await service.listCatalog('teach-1');
      expect(res.items).toEqual([
        { id: 'sub-2', code: 'CS201', name: 'Data Structures', shortName: null, type: 'THEORY', taughtByMe: true },
        { id: 'sub-1', code: 'CS101', name: 'Intro', shortName: null, type: 'THEORY', taughtByMe: false },
      ]);
    });
  });
});
