import { of } from 'rxjs';
import {
  ActorContext,
  BankDifficulty,
  ErrorCode,
  Role,
} from '@xconnect/contracts';
import { BankService } from './bank.service';

describe('BankService', () => {
  let service: BankService;
  let prisma: any;
  let userClient: any;
  let academicClient: any;

  const teacherActor: ActorContext = {
    userId: 'teacher-101',
    role: Role.TEACHER,
  };

  const otherTeacherActor: ActorContext = {
    userId: 'teacher-202',
    role: Role.TEACHER,
  };

  const adminActor: ActorContext = {
    userId: 'admin-1',
    role: Role.SUPER_ADMIN,
  };

  const mockOptions = [
    { text: 'Option A', isCorrect: true },
    { text: 'Option B', isCorrect: false },
    { text: 'Option C', isCorrect: false },
    { text: 'Option D', isCorrect: false },
  ];

  beforeEach(() => {
    prisma = {
      bankQuestion: {
        create: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        groupBy: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      bankOption: {
        deleteMany: jest.fn(),
        create: jest.fn(),
      },
      $transaction: jest.fn((cb) => cb(prisma)),
    };

    userClient = {
      send: jest.fn().mockReturnValue(
        of({
          teachers: [{ id: 'teacher-101', name: 'Dr. Turing' }],
        }),
      ),
    };

    academicClient = {
      send: jest.fn().mockReturnValue(
        of({
          items: [
            { id: 'sub-1', code: 'CS101', name: 'Data Structures' },
            { id: 'sub-2', code: 'CS102', name: 'Algorithms' },
          ],
        }),
      ),
    };

    service = new BankService(
      prisma as any,
      userClient as any,
      academicClient as any,
    );
  });

  describe('create', () => {
    it('creates a public bank question with valid options and metadata snapshots', async () => {
      const now = new Date();
      prisma.bankQuestion.create.mockResolvedValue({
        id: 'bq-1',
        text: 'What is O(1)?',
        subjectCode: 'CS101',
        subjectName: 'Data Structures',
        unit: 1,
        isPrivate: false,
        authorTeacherId: teacherActor.userId,
        authorName: 'Dr. Turing',
        collegeId: 'default',
        createdAt: now,
        updatedAt: now,
        options: [
          { id: 'bo-1', position: 1, text: 'Option A', isCorrect: true, createdAt: now, updatedAt: now },
          { id: 'bo-2', position: 2, text: 'Option B', isCorrect: false, createdAt: now, updatedAt: now },
        ],
      });

      const res = await service.create({
        actor: teacherActor,
        text: 'What is O(1)?',
        subjectCode: 'CS101',
        unit: 1,
        difficulty: BankDifficulty.MEDIUM,
        isPrivate: false,
        options: [
          { text: 'Option A', isCorrect: true },
          { text: 'Option B', isCorrect: false },
        ],
      });

      expect(res.id).toBe('bq-1');
      expect(res.authorName).toBe('Dr. Turing');
      expect(res.subjectName).toBe('Data Structures');
      expect(res.optionsCount).toBe(2);
      expect(res.options[0].isCorrect).toBe(true);
    });

    it('rejects if question text is empty', async () => {
      await expect(
        service.create({
          actor: teacherActor,
          text: '',
          subjectCode: 'CS101',
          unit: 1,
          difficulty: BankDifficulty.MEDIUM,
          options: mockOptions,
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.VALIDATION_FAILED }),
      });
    });

    it('rejects if unit is invalid (e.g. 0 or 6)', async () => {
      await expect(
        service.create({
          actor: teacherActor,
          text: 'Sample',
          subjectCode: 'CS101',
          unit: 6,
          difficulty: BankDifficulty.MEDIUM,
          options: mockOptions,
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.VALIDATION_FAILED }),
      });
    });

    it('rejects if option count < 2 or > 6', async () => {
      await expect(
        service.create({
          actor: teacherActor,
          text: 'Sample',
          subjectCode: 'CS101',
          unit: 2,
          difficulty: BankDifficulty.MEDIUM,
          options: [{ text: 'Single option', isCorrect: true }],
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.VALIDATION_FAILED }),
      });
    });

    it('rejects if there is no correct option or more than 1 correct option', async () => {
      await expect(
        service.create({
          actor: teacherActor,
          text: 'Sample',
          subjectCode: 'CS101',
          unit: 2,
          difficulty: BankDifficulty.MEDIUM,
          options: [
            { text: 'A', isCorrect: false },
            { text: 'B', isCorrect: false },
          ],
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.VALIDATION_FAILED }),
      });

      await expect(
        service.create({
          actor: teacherActor,
          text: 'Sample',
          subjectCode: 'CS101',
          unit: 2,
          difficulty: BankDifficulty.MEDIUM,
          options: [
            { text: 'A', isCorrect: true },
            { text: 'B', isCorrect: true },
          ],
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.VALIDATION_FAILED }),
      });
    });
  });

  describe('update', () => {
    it('allows author teacher to update question', async () => {
      const existing = {
        id: 'bq-1',
        text: 'Old text',
        subjectCode: 'CS101',
        subjectName: 'Data Structures',
        unit: 1,
        isPrivate: false,
        authorTeacherId: teacherActor.userId,
        authorName: 'Dr. Turing',
        collegeId: 'default',
        createdAt: new Date(),
        updatedAt: new Date(),
        options: [],
      };

      prisma.bankQuestion.findUnique
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce({
          ...existing,
          text: 'Updated text',
          unit: 3,
        });

      const res = await service.update({
        id: 'bq-1',
        actor: teacherActor,
        text: 'Updated text',
        unit: 3,
      });

      expect(res.text).toBe('Updated text');
      expect(res.unit).toBe(3);
    });

    it('rejects update if caller is not the author or admin', async () => {
      prisma.bankQuestion.findUnique.mockResolvedValue({
        id: 'bq-1',
        authorTeacherId: teacherActor.userId,
      });

      await expect(
        service.update({
          id: 'bq-1',
          actor: otherTeacherActor,
          text: 'Hacked',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.FORBIDDEN }),
      });
    });

    it('throws NOT_FOUND if question does not exist', async () => {
      prisma.bankQuestion.findUnique.mockResolvedValue(null);

      await expect(
        service.update({
          id: 'non-existent',
          actor: teacherActor,
          text: 'Hacked',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.NOT_FOUND }),
      });
    });
  });

  describe('get', () => {
    it('returns question detail if public', async () => {
      const now = new Date();
      prisma.bankQuestion.findUnique.mockResolvedValue({
        id: 'bq-1',
        text: 'Public question',
        subjectCode: 'CS101',
        subjectName: 'Data Structures',
        unit: 1,
        isPrivate: false,
        authorTeacherId: 'another-teacher',
        authorName: 'Prof. Gauss',
        collegeId: 'default',
        createdAt: now,
        updatedAt: now,
        options: [
          { id: 'o1', position: 1, text: 'A', isCorrect: true, createdAt: now, updatedAt: now },
        ],
      });

      const res = await service.get({ id: 'bq-1', actor: teacherActor });
      expect(res.id).toBe('bq-1');
      expect(res.text).toBe('Public question');
    });

    it('returns question detail if private and caller is author', async () => {
      const now = new Date();
      prisma.bankQuestion.findUnique.mockResolvedValue({
        id: 'bq-2',
        text: 'Private question',
        subjectCode: 'CS101',
        subjectName: 'Data Structures',
        unit: 1,
        isPrivate: true,
        authorTeacherId: teacherActor.userId,
        authorName: 'Dr. Turing',
        collegeId: 'default',
        createdAt: now,
        updatedAt: now,
        options: [],
      });

      const res = await service.get({ id: 'bq-2', actor: teacherActor });
      expect(res.id).toBe('bq-2');
    });

    it('rejects getting private question if caller is another teacher', async () => {
      prisma.bankQuestion.findUnique.mockResolvedValue({
        id: 'bq-2',
        isPrivate: true,
        authorTeacherId: teacherActor.userId,
      });

      await expect(
        service.get({ id: 'bq-2', actor: otherTeacherActor }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.FORBIDDEN }),
      });
    });
  });

  describe('list', () => {
    it('lists questions with subject and unit filters and visibility restrictions', async () => {
      prisma.bankQuestion.count.mockResolvedValue(1);
      prisma.bankQuestion.findMany.mockResolvedValue([
        {
          id: 'bq-1',
          text: 'Sample Q',
          subjectCode: 'CS101',
          subjectName: 'Data Structures',
          unit: 2,
          isPrivate: false,
          authorTeacherId: 'teacher-101',
          authorName: 'Dr. Turing',
          collegeId: 'default',
          createdAt: new Date(),
          updatedAt: new Date(),
          options: [],
        },
      ]);

      const res = await service.list({
        actor: teacherActor,
        subjectCode: 'CS101',
        unit: 2,
      });

      expect(res.total).toBe(1);
      expect(res.items).toHaveLength(1);
      expect(prisma.bankQuestion.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            subjectCode: 'CS101',
            unit: 2,
            OR: [{ isPrivate: false }, { authorTeacherId: teacherActor.userId }],
          }),
        }),
      );
    });

    it('supports multiple units filtering', async () => {
      prisma.bankQuestion.count.mockResolvedValue(0);
      prisma.bankQuestion.findMany.mockResolvedValue([]);

      await service.list({
        actor: teacherActor,
        units: [1, 2, 3],
      });

      expect(prisma.bankQuestion.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            unit: { in: [1, 2, 3] },
          }),
        }),
      );
    });
  });

  describe('delete', () => {
    it('deletes question if caller is author', async () => {
      prisma.bankQuestion.findUnique.mockResolvedValue({
        id: 'bq-1',
        authorTeacherId: teacherActor.userId,
      });
      prisma.bankQuestion.delete.mockResolvedValue({ id: 'bq-1' });

      const res = await service.delete({ id: 'bq-1', actor: teacherActor });
      expect(res.success).toBe(true);
      expect(res.id).toBe('bq-1');
    });

    it('rejects deletion if caller is not author', async () => {
      prisma.bankQuestion.findUnique.mockResolvedValue({
        id: 'bq-1',
        authorTeacherId: teacherActor.userId,
      });

      await expect(
        service.delete({ id: 'bq-1', actor: otherTeacherActor }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.FORBIDDEN }),
      });
    });
  });

  describe('difficulty filter, counts, and sampling', () => {
    it('passes difficulty filter to prisma.bankQuestion.findMany in list', async () => {
      prisma.bankQuestion.count.mockResolvedValue(0);
      prisma.bankQuestion.findMany.mockResolvedValue([]);

      await service.list({
        actor: teacherActor,
        subjectCode: 'CS101',
        difficulty: BankDifficulty.HARD,
      });

      expect(prisma.bankQuestion.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            subjectCode: 'CS101',
            difficulty: BankDifficulty.HARD,
          }),
        }),
      );
    });

    it('returns difficulty counts per subject', async () => {
      prisma.bankQuestion.groupBy.mockResolvedValue([
        { difficulty: 'EASY', _count: { _all: 5 } },
        { difficulty: 'MEDIUM', _count: { _all: 3 } },
        { difficulty: 'HARD', _count: { _all: 2 } },
      ]);

      const counts = await service.getCountsBySubject('cs101', teacherActor);
      expect(counts).toEqual({
        subjectCode: 'CS101',
        EASY: 5,
        MEDIUM: 3,
        HARD: 2,
        total: 10,
      });
    });

    it('samples non-duplicate questions matching requested difficulty counts and excludeIds', async () => {
      const now = new Date();
      prisma.bankQuestion.findMany
        .mockResolvedValueOnce([{ id: 'e1' }])
        .mockResolvedValueOnce([{ id: 'h1' }])
        .mockResolvedValueOnce([
          {
            id: 'e1',
            text: 'Easy Q',
            subjectCode: 'CS101',
            subjectName: 'DS',
            unit: 1,
            difficulty: 'EASY',
            isPrivate: false,
            authorTeacherId: teacherActor.userId,
            authorName: 'Dr. Turing',
            collegeId: 'default',
            createdAt: now,
            updatedAt: now,
            options: [
              { id: 'o1', position: 1, text: 'A', isCorrect: true, createdAt: now, updatedAt: now },
              { id: 'o2', position: 2, text: 'B', isCorrect: false, createdAt: now, updatedAt: now },
            ],
          },
          {
            id: 'h1',
            text: 'Hard Q',
            subjectCode: 'CS101',
            subjectName: 'DS',
            unit: 2,
            difficulty: 'HARD',
            isPrivate: false,
            authorTeacherId: teacherActor.userId,
            authorName: 'Dr. Turing',
            collegeId: 'default',
            createdAt: now,
            updatedAt: now,
            options: [
              { id: 'o3', position: 1, text: 'C', isCorrect: true, createdAt: now, updatedAt: now },
              { id: 'o4', position: 2, text: 'D', isCorrect: false, createdAt: now, updatedAt: now },
            ],
          },
        ]);

      const sampled = await service.sampleQuestions({
        actor: teacherActor,
        subjectCode: 'CS101',
        easyCount: 1,
        mediumCount: 0,
        hardCount: 1,
        excludeIds: ['e3'],
      });

      expect(sampled.length).toBe(2);
      expect(sampled.some((q) => q.difficulty === BankDifficulty.HARD)).toBe(true);
    });

    it('rejects sampling when requested count exceeds available pool', async () => {
      prisma.bankQuestion.findMany.mockResolvedValueOnce([{ id: 'e1' }]);

      await expect(
        service.sampleQuestions({
          actor: teacherActor,
          subjectCode: 'CS101',
          easyCount: 3,
          mediumCount: 0,
          hardCount: 0,
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.VALIDATION_FAILED }),
      });
    });
  });
});
