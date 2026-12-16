import { QuizService } from './quiz.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ACADEMIC_ATTENDANCE_PATTERNS,
  ACADEMIC_LECTURE_PATTERNS,
  ActorContext,
  AttendanceCheckStatus,
  AttendanceRecordStatus,
  AttendanceRule,
  AttemptStatus,
  ErrorCode,
  Role,
  QuizStatus,
  SubGroup,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';
import { of, throwError } from 'rxjs';

describe('QuizService', () => {
  let service: QuizService;
  let prisma: any;
  let userClient: any;
  let academicClient: any;
  let reconciliationService: any;

  const teacherActor = {
    userId: '11111111-1111-1111-1111-111111111111',
    role: Role.TEACHER,
  };

  const otherTeacherActor = {
    userId: '22222222-2222-2222-2222-222222222222',
    role: Role.TEACHER,
  };

  const mockBatch = {
    id: 'batch-1',
    code: 'CS-2024-A',
    year: 2024,
    batchGroup: 'A',
    cluster: { id: 'c1', name: 'Cluster 1' },
    department: { id: 'd1', code: 'CSE', name: 'Computer Science' },
  };

  beforeEach(() => {
    prisma = {
      quiz: {
        create: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      question: {
        create: jest.fn().mockImplementation((args) =>
          Promise.resolve({
            id: 'q-new',
            ...args.data,
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        ),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        aggregate: jest.fn(),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      bankQuestion: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
      option: {
        create: jest.fn().mockImplementation((args) =>
          Promise.resolve({
            id: 'opt-new',
            ...args.data,
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        ),
        deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
        update: jest.fn().mockResolvedValue({ id: 'opt-1' }),
      },
      attempt: {
        create: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
      },
      response: {
        create: jest.fn(),
        deleteMany: jest.fn(),
        upsert: jest.fn(),
        updateMany: jest.fn(),
        count: jest.fn(),
      },
      keyChangeLog: {
        create: jest.fn(),
      },
      $transaction: jest.fn((callback) => callback(prisma)),
    };

    userClient = {
      send: jest.fn(),
    };

    academicClient = {
      send: jest.fn(),
    };

    reconciliationService = {
      reconcileQuiz: jest.fn().mockResolvedValue(undefined),
      handleAttendanceChanged: jest.fn().mockResolvedValue(undefined),
    };

    service = new QuizService(
      prisma as any,
      userClient as any,
      academicClient as any,
      reconciliationService as any,
    );
  });

  describe('createDraft', () => {
    it('should snapshot batch details from userClient and create draft', async () => {
      userClient.send.mockReturnValue(of(mockBatch));

      const startsAt = new Date(Date.now() + 3600000).toISOString();
      prisma.quiz.create.mockResolvedValue({
        id: 'quiz-1',
        title: 'Midterm Quiz',
        ownerTeacherId: teacherActor.userId,
        batchId: 'batch-1',
        batchCode: 'CS-2024-A',
        batchYear: 2024,
        subGroup: null,
        startsAt: new Date(startsAt),
        durationMinutes: 60,
        status: QuizStatus.DRAFT,
        publishedAt: null,
        cancelledAt: null,
        cancelReason: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        _count: { questions: 0 },
      });

      const result = await service.createDraft({
        title: 'Midterm Quiz',
        batchId: 'batch-1',
        startsAt,
        durationMinutes: 60,
        actor: teacherActor,
      });

      expect(userClient.send).toHaveBeenCalledWith(
        USER_CATALOG_PATTERNS.BATCHES.GET,
        { id: 'batch-1', actor: teacherActor },
      );
      expect(prisma.quiz.create).toHaveBeenCalled();
      expect(result.id).toBe('quiz-1');
      expect(result.batchCode).toBe('CS-2024-A');
      expect(result.status).toBe(QuizStatus.DRAFT);
    });

    it('should throw NOT_FOUND if batch is not found', async () => {
      userClient.send.mockReturnValue(throwError(() => new Error('Batch not found')));

      await expect(
        service.createDraft({
          title: 'Midterm Quiz',
          batchId: 'non-existent',
          startsAt: new Date(Date.now() + 3600000).toISOString(),
          durationMinutes: 60,
          actor: teacherActor,
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('get', () => {
    it('should return quiz detail with questions for the owner', async () => {
      const now = new Date();
      const futureStartsAt = new Date(Date.now() + 3600000);
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        title: 'Midterm Quiz',
        ownerTeacherId: teacherActor.userId,
        batchId: 'batch-1',
        batchCode: 'CS-2024-A',
        batchYear: 2024,
        subGroup: null,
        startsAt: futureStartsAt,
        durationMinutes: 60,
        status: QuizStatus.PUBLISHED,
        publishedAt: now,
        cancelledAt: null,
        cancelReason: null,
        createdAt: now,
        updatedAt: now,
        questions: [
          {
            id: 'q1',
            quizId: 'quiz-1',
            position: 1,
            text: 'What is 2+2?',
            createdAt: now,
            updatedAt: now,
            options: [
              { id: 'o1', position: 1, text: '3', isCorrect: false, createdAt: now, updatedAt: now },
              { id: 'o2', position: 2, text: '4', isCorrect: true, createdAt: now, updatedAt: now },
            ],
          },
        ],
      });

      const result = await service.get({ id: 'quiz-1', actor: teacherActor });

      expect(result.id).toBe('quiz-1');
      expect(result.derivedState).toBe('SCHEDULED');
      expect(result.questions).toHaveLength(1);
    });

    it('should throw FORBIDDEN if another teacher accesses the quiz', async () => {
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.DRAFT,
      });

      await expect(
        service.get({ id: 'quiz-1', actor: otherTeacherActor }),
      ).rejects.toThrow(RpcException);
    });

    it('should throw NOT_FOUND if quiz does not exist', async () => {
      prisma.quiz.findUnique.mockResolvedValue(null);

      await expect(
        service.get({ id: 'missing', actor: teacherActor }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('replaceQuestions', () => {
    it('should replace questions and options atomically in draft status', async () => {
      const now = new Date();
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.DRAFT,
        startsAt: new Date(Date.now() + 3600000),
        durationMinutes: 60,
      });

      const updatedQuizWithQuestions = {
        id: 'quiz-1',
        title: 'Midterm Quiz',
        ownerTeacherId: teacherActor.userId,
        batchId: 'batch-1',
        batchCode: 'CS-2024-A',
        batchYear: 2024,
        subGroup: null,
        startsAt: new Date(Date.now() + 3600000),
        durationMinutes: 60,
        status: QuizStatus.DRAFT,
        publishedAt: null,
        cancelledAt: null,
        cancelReason: null,
        createdAt: now,
        updatedAt: now,
        questions: [
          {
            id: 'q1',
            position: 1,
            text: 'Question 1',
            createdAt: now,
            updatedAt: now,
            options: [
              { id: 'o1', position: 1, text: 'A', isCorrect: true, createdAt: now, updatedAt: now },
              { id: 'o2', position: 2, text: 'B', isCorrect: false, createdAt: now, updatedAt: now },
            ],
          },
        ],
      };

      prisma.quiz.findUnique
        .mockResolvedValueOnce({
          id: 'quiz-1',
          ownerTeacherId: teacherActor.userId,
          status: QuizStatus.DRAFT,
          startsAt: new Date(Date.now() + 3600000),
          durationMinutes: 60,
        })
        .mockResolvedValueOnce(updatedQuizWithQuestions);

      const result = await service.replaceQuestions({
        quizId: 'quiz-1',
        questions: [
          {
            text: 'Question 1',
            options: [
              { text: 'A', isCorrect: true },
              { text: 'B', isCorrect: false },
            ],
          },
        ],
        actor: teacherActor,
      });

      expect(prisma.question.deleteMany).toHaveBeenCalledWith({
        where: { quizId: 'quiz-1' },
      });
      expect(result.questions).toHaveLength(1);
    });

    it('should reject questions when quiz is not editable (cancelled or closed)', async () => {
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.CANCELLED,
        startsAt: new Date(Date.now() + 3600000),
        durationMinutes: 60,
      });

      await expect(
        service.replaceQuestions({
          quizId: 'quiz-1',
          questions: [
            {
              text: 'Question 1',
              options: [
                { text: 'A', isCorrect: true },
                { text: 'B', isCorrect: false },
              ],
            },
          ],
          actor: teacherActor,
        }),
      ).rejects.toThrow(RpcException);
    });

    it('should reject questions if an item has zero or multiple correct options', async () => {
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.DRAFT,
        startsAt: new Date(Date.now() + 3600000),
        durationMinutes: 60,
      });

      await expect(
        service.replaceQuestions({
          quizId: 'quiz-1',
          questions: [
            {
              text: 'Invalid Question',
              options: [
                { text: 'A', isCorrect: false },
                { text: 'B', isCorrect: false },
              ],
            },
          ],
          actor: teacherActor,
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('addQuestionsFromBank', () => {
    it('copies questions from bank into quiz without mutating bank questions', async () => {
      const now = new Date();
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        title: 'Draft Quiz',
        ownerTeacherId: teacherActor.userId,
        batchId: 'batch-1',
        batchCode: 'CS-2024-A',
        batchYear: 2024,
        status: QuizStatus.DRAFT,
        createdAt: now,
        updatedAt: now,
        questions: [],
      });

      prisma.bankQuestion.findMany.mockResolvedValue([
        {
          id: 'bq-1',
          text: 'What is a stack?',
          unit: 1,
          isPrivate: false,
          authorTeacherId: 'teacher-101',
          options: [
            { position: 1, text: 'LIFO', isCorrect: true },
            { position: 2, text: 'FIFO', isCorrect: false },
          ],
        },
      ]);

      prisma.question.aggregate.mockResolvedValue({ _max: { position: 0 } });
      prisma.question.create.mockResolvedValue({ id: 'q-new-1' });
      prisma.option.create.mockResolvedValue({ id: 'o-new-1' });

      // After adding, service.get is called
      prisma.quiz.findUnique.mockResolvedValueOnce({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.DRAFT,
      }).mockResolvedValueOnce({
        id: 'quiz-1',
        title: 'Draft Quiz',
        ownerTeacherId: teacherActor.userId,
        batchId: 'batch-1',
        batchCode: 'CS-2024-A',
        batchYear: 2024,
        status: QuizStatus.DRAFT,
        createdAt: now,
        updatedAt: now,
        questions: [
          {
            id: 'q-new-1',
            position: 1,
            text: 'What is a stack?',
            bankQuestionId: 'bq-1',
            createdAt: now,
            updatedAt: now,
            options: [
              { id: 'o-new-1', position: 1, text: 'LIFO', isCorrect: true, createdAt: now, updatedAt: now },
              { id: 'o-new-2', position: 2, text: 'FIFO', isCorrect: false, createdAt: now, updatedAt: now },
            ],
          },
        ],
      });

      const res = await service.addQuestionsFromBank({
        quizId: 'quiz-1',
        bankQuestionIds: ['bq-1'],
        actor: teacherActor,
      });

      expect(res.questions).toHaveLength(1);
      expect(res.questions[0].bankQuestionId).toBe('bq-1');
      expect(prisma.question.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            quizId: 'quiz-1',
            text: 'What is a stack?',
            bankQuestionId: 'bq-1',
          }),
        }),
      );
    });

    it('rejects adding questions to a published quiz', async () => {
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.PUBLISHED,
      });

      await expect(
        service.addQuestionsFromBank({
          quizId: 'quiz-1',
          bankQuestionIds: ['bq-1'],
          actor: teacherActor,
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.QUIZ_NOT_EDITABLE }),
      });
    });
  });

  describe('removeQuestion', () => {
    it('removes question from draft quiz and reindexes', async () => {
      const now = new Date();
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.DRAFT,
      });

      prisma.question.findFirst.mockResolvedValue({
        id: 'q-1',
        quizId: 'quiz-1',
      });
      prisma.question.delete.mockResolvedValue({ id: 'q-1' });
      prisma.question.findMany.mockResolvedValue([]);

      prisma.quiz.findUnique.mockResolvedValueOnce({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.DRAFT,
      }).mockResolvedValueOnce({
        id: 'quiz-1',
        title: 'Draft Quiz',
        ownerTeacherId: teacherActor.userId,
        batchId: 'batch-1',
        batchCode: 'CS-2024-A',
        batchYear: 2024,
        status: QuizStatus.DRAFT,
        createdAt: now,
        updatedAt: now,
        questions: [],
      });

      const res = await service.removeQuestion({
        quizId: 'quiz-1',
        questionId: 'q-1',
        actor: teacherActor,
      });

      expect(res.questions).toHaveLength(0);
      expect(prisma.question.delete).toHaveBeenCalledWith({
        where: { id: 'q-1' },
      });
    });
  });

  describe('reorderQuestions', () => {
    it('reorders questions in draft quiz', async () => {
      const now = new Date();
      prisma.quiz.findUnique.mockResolvedValueOnce({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.DRAFT,
        questions: [{ id: 'q-1' }, { id: 'q-2' }],
      }).mockResolvedValueOnce({
        id: 'quiz-1',
        title: 'Draft Quiz',
        ownerTeacherId: teacherActor.userId,
        batchId: 'batch-1',
        batchCode: 'CS-2024-A',
        batchYear: 2024,
        status: QuizStatus.DRAFT,
        createdAt: now,
        updatedAt: now,
        questions: [
          {
            id: 'q-2',
            position: 1,
            text: 'Q2',
            createdAt: now,
            updatedAt: now,
            options: [],
          },
          {
            id: 'q-1',
            position: 2,
            text: 'Q1',
            createdAt: now,
            updatedAt: now,
            options: [],
          },
        ],
      });

      prisma.question.update.mockResolvedValue({});

      const res = await service.reorderQuestions({
        quizId: 'quiz-1',
        questionIds: ['q-2', 'q-1'],
        actor: teacherActor,
      });

      expect(res.questions).toHaveLength(2);
      expect(prisma.question.update).toHaveBeenCalled();
    });
  });

  describe('publish', () => {
    it('should publish draft quiz if it has at least 1 question', async () => {
      const now = new Date();
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.DRAFT,
        startsAt: new Date(Date.now() + 3600000),
        durationMinutes: 60,
        _count: { questions: 3 },
      });

      prisma.quiz.update.mockResolvedValue({
        id: 'quiz-1',
        title: 'Quiz 1',
        ownerTeacherId: teacherActor.userId,
        batchId: 'batch-1',
        batchCode: 'CS-2024-A',
        batchYear: 2024,
        subGroup: null,
        startsAt: new Date(Date.now() + 3600000),
        durationMinutes: 60,
        status: QuizStatus.PUBLISHED,
        publishedAt: now,
        cancelledAt: null,
        cancelReason: null,
        createdAt: now,
        updatedAt: now,
        questions: [],
      });

      const result = await service.publish({ id: 'quiz-1', actor: teacherActor });

      expect(prisma.quiz.update).toHaveBeenCalled();
      expect(result.status).toBe(QuizStatus.PUBLISHED);
    });

    it('should throw NO_QUESTIONS if draft has 0 questions', async () => {
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.DRAFT,
        startsAt: new Date(Date.now() + 3600000),
        durationMinutes: 60,
        _count: { questions: 0 },
      });

      await expect(
        service.publish({ id: 'quiz-1', actor: teacherActor }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('schedule', () => {
    it('schedules a draft quiz with valid timing and questions', async () => {
      const futureDate = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.DRAFT,
        _count: { questions: 2 },
      });

      prisma.quiz.update.mockResolvedValue({
        id: 'quiz-1',
        title: 'Quiz 1',
        ownerTeacherId: teacherActor.userId,
        batchId: 'batch-1',
        batchCode: 'CS-2024-A',
        batchYear: 2024,
        subGroup: null,
        startsAt: new Date(futureDate),
        durationMinutes: 30,
        status: QuizStatus.PUBLISHED,
        publishedAt: new Date(),
        cancelledAt: null,
        cancelReason: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        questions: [],
      });

      const result = await service.schedule({
        id: 'quiz-1',
        startsAt: futureDate,
        durationMinutes: 30,
        actor: teacherActor,
      });

      expect(result.status).toBe(QuizStatus.PUBLISHED);
    });

    it('rejects if question count is 0 with NO_QUESTIONS', async () => {
      const futureDate = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.DRAFT,
        _count: { questions: 0 },
      });

      await expect(
        service.schedule({
          id: 'quiz-1',
          startsAt: futureDate,
          durationMinutes: 30,
          actor: teacherActor,
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.NO_QUESTIONS }),
      });
    });

    it('rejects if start time is less than 2 minutes in future with START_TOO_SOON', async () => {
      const soonDate = new Date(Date.now() + 60 * 1000).toISOString(); // 1 minute
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.DRAFT,
        _count: { questions: 5 },
      });

      await expect(
        service.schedule({
          id: 'quiz-1',
          startsAt: soonDate,
          durationMinutes: 30,
          actor: teacherActor,
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({ code: ErrorCode.START_TOO_SOON }),
      });
    });
  });

  describe('unschedule', () => {
    it('returns a scheduled quiz to DRAFT', async () => {
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.PUBLISHED,
        startsAt: new Date(Date.now() + 3600000),
        durationMinutes: 30,
      });

      prisma.quiz.update.mockResolvedValue({
        id: 'quiz-1',
        title: 'Quiz 1',
        ownerTeacherId: teacherActor.userId,
        batchId: 'batch-1',
        batchCode: 'CS-2024-A',
        batchYear: 2024,
        subGroup: null,
        startsAt: new Date(Date.now() + 3600000),
        durationMinutes: 30,
        status: QuizStatus.DRAFT,
        publishedAt: null,
        cancelledAt: null,
        cancelReason: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        questions: [],
      });

      const res = await service.unschedule({
        id: 'quiz-1',
        actor: teacherActor,
      });

      expect(res.status).toBe(QuizStatus.DRAFT);
    });

    it('rejects unscheduling a live quiz', async () => {
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.PUBLISHED,
        startsAt: new Date(Date.now() - 60000),
        durationMinutes: 30,
      });

      await expect(
        service.unschedule({
          id: 'quiz-1',
          actor: teacherActor,
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('cancel', () => {
    it('should cancel a published quiz that is scheduled or live', async () => {
      const now = new Date();
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.PUBLISHED,
        startsAt: new Date(Date.now() + 3600000),
        durationMinutes: 60,
      });

      prisma.quiz.update.mockResolvedValue({
        id: 'quiz-1',
        title: 'Quiz 1',
        ownerTeacherId: teacherActor.userId,
        batchId: 'batch-1',
        batchCode: 'CS-2024-A',
        batchYear: 2024,
        subGroup: null,
        startsAt: new Date(Date.now() + 3600000),
        durationMinutes: 60,
        status: QuizStatus.CANCELLED,
        publishedAt: now,
        cancelledAt: now,
        cancelReason: 'Emergency',
        createdAt: now,
        updatedAt: now,
        questions: [],
      });

      const result = await service.cancel({
        id: 'quiz-1',
        reason: 'Emergency',
        actor: teacherActor,
      });

      expect(result.status).toBe(QuizStatus.CANCELLED);
    });

    it('should reject cancelling an already closed quiz', async () => {
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.PUBLISHED,
        startsAt: new Date(Date.now() - 7200000),
        durationMinutes: 30, // closed 90 mins ago
      });

      await expect(
        service.cancel({ id: 'quiz-1', actor: teacherActor }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('delete', () => {
    it('should delete a draft quiz', async () => {
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.DRAFT,
        startsAt: new Date(Date.now() + 3600000),
        durationMinutes: 60,
      });

      prisma.quiz.delete.mockResolvedValue({ id: 'quiz-1' });

      const result = await service.delete({ id: 'quiz-1', actor: teacherActor });

      expect(prisma.quiz.delete).toHaveBeenCalledWith({
        where: { id: 'quiz-1' },
      });
      expect(result).toEqual({ success: true, id: 'quiz-1' });
    });

    it('should reject deleting a published quiz', async () => {
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-1',
        ownerTeacherId: teacherActor.userId,
        status: QuizStatus.PUBLISHED,
        startsAt: new Date(Date.now() + 3600000),
        durationMinutes: 60,
      });

      await expect(
        service.delete({ id: 'quiz-1', actor: teacherActor }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('Student Quiz Operations', () => {
    const studentActor = {
      userId: '33333333-3333-3333-3333-333333333333',
      role: Role.STUDENT,
    };

    const mockStudentProfile = {
      id: studentActor.userId,
      admissionNumber: 'ADM001',
      name: 'Alice Student',
      collegeEmail: 'alice@college.edu',
      batchId: 'batch-1',
      subGroup: null,
      batchCode: 'CS-2024-A',
      batchYear: 2024,
    };

    describe('listStudentQuizzes', () => {
      it('returns published quizzes matching student batch', async () => {
        userClient.send.mockReturnValue(of(mockStudentProfile));

        const startsAt = new Date(Date.now() + 3600000);
        prisma.quiz.findMany.mockResolvedValue([
          {
            id: 'quiz-1',
            title: 'CS101 Quiz',
            batchCode: 'CS-2024-A',
            batchYear: 2024,
            subGroup: null,
            startsAt,
            durationMinutes: 45,
            status: QuizStatus.PUBLISHED,
            _count: { questions: 10 },
            attempts: [],
          },
        ]);

        const result = await service.listStudentQuizzes(studentActor);

        expect(result).toHaveLength(1);
        expect(result[0].id).toBe('quiz-1');
        expect(result[0].derivedState).toBe('SCHEDULED');
        expect(result[0].attemptStatus).toBe('NOT_STARTED');
      });
    });

    describe('getStudentQuiz', () => {
      it('withholds questions when quiz is scheduled in the future', async () => {
        userClient.send.mockReturnValue(of(mockStudentProfile));

        const futureStartsAt = new Date(Date.now() + 3600000);
        prisma.quiz.findUnique.mockResolvedValue({
          id: 'quiz-1',
          title: 'Upcoming Quiz',
          batchId: 'batch-1',
          batchCode: 'CS-2024-A',
          batchYear: 2024,
          subGroup: null,
          startsAt: futureStartsAt,
          durationMinutes: 45,
          status: QuizStatus.PUBLISHED,
          questions: [
            {
              id: 'q1',
              position: 1,
              text: 'Secret Question',
              options: [{ id: 'o1', position: 1, text: 'A', isCorrect: true }],
            },
          ],
          attempts: [],
        });

        const result = await service.getStudentQuiz('quiz-1', studentActor);

        expect(result.derivedState).toBe('SCHEDULED');
        expect(result.questions).toHaveLength(0);
      });

      it('serves sanitized questions without isCorrect when quiz is live', async () => {
        userClient.send.mockReturnValue(of(mockStudentProfile));

        const liveStartsAt = new Date(Date.now() - 60000);
        prisma.quiz.findUnique.mockResolvedValue({
          id: 'quiz-1',
          title: 'Live Quiz',
          batchId: 'batch-1',
          batchCode: 'CS-2024-A',
          batchYear: 2024,
          subGroup: null,
          startsAt: liveStartsAt,
          durationMinutes: 45,
          status: QuizStatus.PUBLISHED,
          questions: [
            {
              id: 'q1',
              position: 1,
              text: 'What is 5 x 5?',
              options: [
                { id: 'o1', position: 1, text: '25', isCorrect: true },
                { id: 'o2', position: 2, text: '30', isCorrect: false },
              ],
            },
          ],
          attempts: [],
        });

        const result = await service.getStudentQuiz('quiz-1', studentActor);

        expect(result.derivedState).toBe('LIVE');
        expect(result.questions).toHaveLength(1);
        expect(result.questions[0].options[0]).not.toHaveProperty('isCorrect');
      });
    });

    describe('startStudentQuiz', () => {
      it('creates new attempt when quiz is live', async () => {
        userClient.send.mockReturnValue(of(mockStudentProfile));

        const liveStartsAt = new Date(Date.now() - 60000);
        prisma.quiz.findUnique.mockResolvedValue({
          id: 'quiz-1',
          title: 'Live Quiz',
          batchId: 'batch-1',
          batchCode: 'CS-2024-A',
          batchYear: 2024,
          subGroup: null,
          startsAt: liveStartsAt,
          durationMinutes: 45,
          status: QuizStatus.PUBLISHED,
          questions: [],
          attempts: [],
        });

        prisma.attempt.create.mockResolvedValue({
          id: 'attempt-1',
          quizId: 'quiz-1',
          studentId: studentActor.userId,
          status: AttemptStatus.IN_PROGRESS,
          startedAt: new Date(),
          submittedAt: null,
          score: null,
          totalQuestions: null,
        });

        const result = await service.startStudentQuiz('quiz-1', studentActor);

        expect(prisma.attempt.create).toHaveBeenCalled();
        expect(result.attempt?.status).toBe(AttemptStatus.IN_PROGRESS);
      });

      it('rejects starting quiz if not live', async () => {
        userClient.send.mockReturnValue(of(mockStudentProfile));

        const futureStartsAt = new Date(Date.now() + 3600000);
        prisma.quiz.findUnique.mockResolvedValue({
          id: 'quiz-1',
          title: 'Upcoming Quiz',
          batchId: 'batch-1',
          startsAt: futureStartsAt,
          durationMinutes: 45,
          status: QuizStatus.PUBLISHED,
          attempts: [],
        });

        await expect(
          service.startStudentQuiz('quiz-1', studentActor),
        ).rejects.toThrow(RpcException);
      });

      describe('attendance gate for linked quizzes (A15)', () => {
        const liveStartsAt = new Date(Date.now() - 60000);
        const linkedQuiz = {
          id: 'quiz-linked-1',
          title: 'Linked Quiz',
          batchId: 'batch-1',
          batchCode: 'CS-2024-A',
          batchYear: 2024,
          subGroup: null,
          startsAt: liveStartsAt,
          durationMinutes: 45,
          status: QuizStatus.PUBLISHED,
          attendanceRule: AttendanceRule.ENFORCED,
          lectureId: 'lecture-123',
          questions: [],
          attempts: [],
        };

        it('blocks student when marked ABSENT with ATTENDANCE_BLOCKED error', async () => {
          userClient.send.mockReturnValue(of(mockStudentProfile));
          prisma.quiz.findUnique.mockResolvedValue(linkedQuiz);
          academicClient.send.mockReturnValue(
            of({
              lectureId: 'lecture-123',
              studentId: studentActor.userId,
              status: AttendanceRecordStatus.ABSENT,
              sessionState: 'MARKED',
            }),
          );

          try {
            await service.startStudentQuiz('quiz-linked-1', studentActor);
            fail('Expected ATTENDANCE_BLOCKED RpcException');
          } catch (err: any) {
            const errorObj = err.getError ? err.getError() : err;
            expect(errorObj.code).toBe(ErrorCode.ATTENDANCE_BLOCKED);
          }
        });

        it('blocks student when marked LEAVE with ATTENDANCE_BLOCKED error', async () => {
          userClient.send.mockReturnValue(of(mockStudentProfile));
          prisma.quiz.findUnique.mockResolvedValue(linkedQuiz);
          academicClient.send.mockReturnValue(
            of({
              lectureId: 'lecture-123',
              studentId: studentActor.userId,
              status: AttendanceRecordStatus.LEAVE,
              sessionState: 'MARKED',
            }),
          );

          try {
            await service.startStudentQuiz('quiz-linked-1', studentActor);
            fail('Expected ATTENDANCE_BLOCKED RpcException');
          } catch (err: any) {
            const errorObj = err.getError ? err.getError() : err;
            expect(errorObj.code).toBe(ErrorCode.ATTENDANCE_BLOCKED);
          }
        });

        it('allows student when marked PRESENT and marks attendanceCheck as CHECKED', async () => {
          userClient.send.mockReturnValue(of(mockStudentProfile));
          prisma.quiz.findUnique.mockResolvedValue(linkedQuiz);
          academicClient.send.mockReturnValue(
            of({
              lectureId: 'lecture-123',
              studentId: studentActor.userId,
              status: AttendanceRecordStatus.PRESENT,
              sessionState: 'MARKED',
            }),
          );
          prisma.attempt.create.mockResolvedValue({
            id: 'att-present',
            quizId: 'quiz-linked-1',
            studentId: studentActor.userId,
            status: AttemptStatus.IN_PROGRESS,
            attendanceCheck: AttendanceCheckStatus.CHECKED,
            startedAt: new Date(),
          });

          const res = await service.startStudentQuiz('quiz-linked-1', studentActor);
          expect(res.attempt?.status).toBe(AttemptStatus.IN_PROGRESS);
          expect(prisma.attempt.create).toHaveBeenCalledWith(
            expect.objectContaining({
              data: expect.objectContaining({
                attendanceCheck: AttendanceCheckStatus.CHECKED,
              }),
            }),
          );
        });

        it('allows student when marked EXEMPT and marks attendanceCheck as CHECKED', async () => {
          userClient.send.mockReturnValue(of(mockStudentProfile));
          prisma.quiz.findUnique.mockResolvedValue(linkedQuiz);
          academicClient.send.mockReturnValue(
            of({
              lectureId: 'lecture-123',
              studentId: studentActor.userId,
              status: AttendanceRecordStatus.EXEMPT,
              sessionState: 'MARKED',
            }),
          );
          prisma.attempt.create.mockResolvedValue({
            id: 'att-exempt',
            quizId: 'quiz-linked-1',
            studentId: studentActor.userId,
            status: AttemptStatus.IN_PROGRESS,
            attendanceCheck: AttendanceCheckStatus.CHECKED,
            startedAt: new Date(),
          });

          const res = await service.startStudentQuiz('quiz-linked-1', studentActor);
          expect(res.attempt?.status).toBe(AttemptStatus.IN_PROGRESS);
          expect(prisma.attempt.create).toHaveBeenCalledWith(
            expect.objectContaining({
              data: expect.objectContaining({
                attendanceCheck: AttendanceCheckStatus.CHECKED,
              }),
            }),
          );
        });

        it('allows student when UNMARKED and marks attendanceCheck as CHECKED', async () => {
          userClient.send.mockReturnValue(of(mockStudentProfile));
          prisma.quiz.findUnique.mockResolvedValue(linkedQuiz);
          academicClient.send.mockReturnValue(
            of({
              lectureId: 'lecture-123',
              studentId: studentActor.userId,
              status: null,
              sessionState: 'UNMARKED',
            }),
          );
          prisma.attempt.create.mockResolvedValue({
            id: 'att-unmarked',
            quizId: 'quiz-linked-1',
            studentId: studentActor.userId,
            status: AttemptStatus.IN_PROGRESS,
            attendanceCheck: AttendanceCheckStatus.CHECKED,
            startedAt: new Date(),
          });

          const res = await service.startStudentQuiz('quiz-linked-1', studentActor);
          expect(res.attempt?.status).toBe(AttemptStatus.IN_PROGRESS);
        });

        it('fails open when academic service errors/times out and sets attendanceCheck to SKIPPED', async () => {
          userClient.send.mockReturnValue(of(mockStudentProfile));
          prisma.quiz.findUnique.mockResolvedValue(linkedQuiz);
          academicClient.send.mockReturnValue(
            throwError(() => new Error('Academic service timeout')),
          );
          prisma.attempt.create.mockResolvedValue({
            id: 'att-skipped',
            quizId: 'quiz-linked-1',
            studentId: studentActor.userId,
            status: AttemptStatus.IN_PROGRESS,
            attendanceCheck: AttendanceCheckStatus.SKIPPED,
            startedAt: new Date(),
          });

          const res = await service.startStudentQuiz('quiz-linked-1', studentActor);
          expect(res.attempt?.status).toBe(AttemptStatus.IN_PROGRESS);
          expect(prisma.attempt.create).toHaveBeenCalledWith(
            expect.objectContaining({
              data: expect.objectContaining({
                attendanceCheck: AttendanceCheckStatus.SKIPPED,
              }),
            }),
          );
        });
      });
    });

    describe('Task G1: Stored per-attempt shuffle', () => {
      const mockQuestions = [
        {
          id: 'q1',
          text: 'Question 1',
          position: 1,
          options: [
            { id: 'o1', text: 'Option 1', position: 1, isCorrect: true },
            { id: 'o2', text: 'Option 2', position: 2, isCorrect: false },
          ],
        },
        {
          id: 'q2',
          text: 'Question 2',
          position: 2,
          options: [
            { id: 'o3', text: 'Option 3', position: 1, isCorrect: false },
            { id: 'o4', text: 'Option 4', position: 2, isCorrect: true },
          ],
        },
      ];

      const liveStartsAt = new Date(Date.now() - 60000);
      const liveQuiz = {
        id: 'quiz-shuffle-1',
        title: 'Shuffle Quiz',
        batchId: 'batch-1',
        batchCode: 'CS-2024-A',
        batchYear: 2024,
        subGroup: null,
        startsAt: liveStartsAt,
        durationMinutes: 45,
        status: QuizStatus.PUBLISHED,
        ownerTeacherId: 'teacher-1',
        questions: mockQuestions,
        attempts: [],
      };

      it('generates and stores questionOrder and optionOrder on attempt creation', async () => {
        userClient.send.mockReturnValue(of(mockStudentProfile));
        prisma.quiz.findUnique.mockResolvedValue(liveQuiz);

        let createdData: any = null;
        prisma.attempt.create.mockImplementation((args: any) => {
          createdData = args.data;
          return Promise.resolve({
            id: 'attempt-1',
            ...args.data,
            submittedAt: null,
            score: null,
            totalQuestions: null,
          });
        });

        const res = await service.startStudentQuiz('quiz-shuffle-1', studentActor);

        expect(prisma.attempt.create).toHaveBeenCalled();
        expect(createdData.questionOrder).toBeDefined();
        expect(createdData.questionOrder).toHaveLength(2);
        expect(createdData.optionOrder).toBeDefined();
        expect(createdData.optionOrder['q1']).toHaveLength(2);
        expect(createdData.optionOrder['q2']).toHaveLength(2);

        // Result payload has questions mapped according to the stored order
        expect(res.questions).toHaveLength(2);
        expect(res.questions[0].position).toBe(1);
        expect(res.questions[1].position).toBe(2);
        // Stripped isCorrect and originalPosition
        for (const q of res.questions) {
          expect((q as any).originalPosition).toBeUndefined();
          for (const o of q.options) {
            expect((o as any).isCorrect).toBeUndefined();
            expect((o as any).originalPosition).toBeUndefined();
          }
        }
      });

      it('handles race condition on simultaneous start: catches P2002 and returns existing attempt order', async () => {
        userClient.send.mockReturnValue(of(mockStudentProfile));
        prisma.quiz.findUnique.mockResolvedValue(liveQuiz);

        const existingStoredAttempt = {
          id: 'attempt-existing',
          quizId: 'quiz-shuffle-1',
          studentId: studentActor.userId,
          status: AttemptStatus.IN_PROGRESS,
          startedAt: new Date(),
          submittedAt: null,
          score: null,
          totalQuestions: null,
          questionOrder: ['q2', 'q1'],
          optionOrder: { q1: ['o2', 'o1'], q2: ['o4', 'o3'] },
        };

        // Simulate P2002 unique constraint error
        const p2002Error: any = new Error('Unique constraint failed');
        p2002Error.code = 'P2002';
        prisma.attempt.create.mockRejectedValue(p2002Error);
        prisma.attempt.findUnique.mockResolvedValue(existingStoredAttempt);

        const res = await service.startStudentQuiz('quiz-shuffle-1', studentActor);

        expect(prisma.attempt.findUnique).toHaveBeenCalledWith({
          where: {
            quizId_studentId: {
              quizId: 'quiz-shuffle-1',
              studentId: studentActor.userId,
            },
          },
        });
        expect(res.attempt?.id).toBe('attempt-existing');
        // Questions should be in the existing attempt's order ('q2' first)
        expect(res.questions[0].id).toBe('q2');
        expect(res.questions[1].id).toBe('q1');
      });

      it('reloads return the exact stored order from database', async () => {
        userClient.send.mockReturnValue(of(mockStudentProfile));
        const attemptWithStoredOrder = {
          id: 'attempt-1',
          quizId: 'quiz-shuffle-1',
          studentId: studentActor.userId,
          status: AttemptStatus.IN_PROGRESS,
          startedAt: new Date(),
          submittedAt: null,
          score: null,
          totalQuestions: null,
          questionOrder: ['q2', 'q1'],
          optionOrder: { q1: ['o2', 'o1'], q2: ['o4', 'o3'] },
          responses: [],
        };

        prisma.quiz.findUnique.mockResolvedValue({
          ...liveQuiz,
          attempts: [attemptWithStoredOrder],
        });

        const res = await service.getStudentQuiz('quiz-shuffle-1', studentActor);

        expect(res.questions[0].id).toBe('q2');
        expect(res.questions[0].position).toBe(1);
        expect(res.questions[0].options[0].id).toBe('o4');
        expect(res.questions[0].options[0].position).toBe(1);

        expect(res.questions[1].id).toBe('q1');
        expect(res.questions[1].position).toBe(2);
        expect(res.questions[1].options[0].id).toBe('o2');
        expect(res.questions[1].options[0].position).toBe(1);
      });

      it('supports old attempts without stored orders (null fallback)', async () => {
        userClient.send.mockReturnValue(of(mockStudentProfile));
        const oldAttempt = {
          id: 'attempt-old',
          quizId: 'quiz-shuffle-1',
          studentId: studentActor.userId,
          status: AttemptStatus.IN_PROGRESS,
          startedAt: new Date(),
          submittedAt: null,
          score: null,
          totalQuestions: null,
          questionOrder: null,
          optionOrder: null,
          responses: [],
        };

        prisma.quiz.findUnique.mockResolvedValue({
          ...liveQuiz,
          attempts: [oldAttempt],
        });

        const res = await service.getStudentQuiz('quiz-shuffle-1', studentActor);

        expect(res.questions[0].id).toBe('q1');
        expect(res.questions[1].id).toBe('q2');
      });

      it('allows teacher to inspect "what this student saw"', async () => {
        const teacherActor: ActorContext = {
          userId: 'teacher-1',
          role: Role.TEACHER,
        };

        prisma.quiz.findUnique.mockResolvedValue({
          ...liveQuiz,
          attempts: [
            {
              id: 'attempt-1',
              quizId: 'quiz-shuffle-1',
              studentId: 'student-1',
              status: AttemptStatus.SUBMITTED,
              startedAt: new Date(),
              submittedAt: new Date(),
              score: 2,
              totalQuestions: 2,
              questionOrder: ['q2', 'q1'],
              optionOrder: { q1: ['o2', 'o1'], q2: ['o4', 'o3'] },
              responses: [
                { questionId: 'q2', selectedOptionId: 'o4' },
                { questionId: 'q1', selectedOptionId: 'o1' },
              ],
            },
          ],
        });

        const inspection = await service.getTeacherStudentAttemptView({
          quizId: 'quiz-shuffle-1',
          studentId: 'student-1',
          actor: teacherActor,
        });

        expect(inspection.quizId).toBe('quiz-shuffle-1');
        expect(inspection.studentId).toBe('student-1');
        expect(inspection.questions[0].id).toBe('q2');
        expect(inspection.questions[0].position).toBe(1);
        expect(inspection.questions[0].originalPosition).toBe(2);
        expect(inspection.questions[0].selectedOptionId).toBe('o4');
        expect(inspection.questions[0].options[0].id).toBe('o4');
        expect(inspection.questions[0].options[0].isCorrect).toBe(true);

        expect(inspection.questions[1].id).toBe('q1');
        expect(inspection.questions[1].position).toBe(2);
        expect(inspection.questions[1].originalPosition).toBe(1);
      });

      it('rejects teacher viewing attempt of another teacher quiz', async () => {
        const otherTeacherActor: ActorContext = {
          userId: 'teacher-other',
          role: Role.TEACHER,
        };

        prisma.quiz.findUnique.mockResolvedValue(liveQuiz);

        await expect(
          service.getTeacherStudentAttemptView({
            quizId: 'quiz-shuffle-1',
            studentId: 'student-1',
            actor: otherTeacherActor,
          }),
        ).rejects.toThrow(RpcException);
      });
    });

    describe('submitStudentQuiz', () => {
      it('grades responses, calculates score and marks attempt as SUBMITTED', async () => {
        const liveStartsAt = new Date(Date.now() - 60000);
        prisma.quiz.findUnique.mockResolvedValue({
          id: 'quiz-1',
          startsAt: liveStartsAt,
          durationMinutes: 45,
          status: QuizStatus.PUBLISHED,
          questions: [
            {
              id: 'q1',
              options: [
                { id: 'o1', isCorrect: true },
                { id: 'o2', isCorrect: false },
              ],
            },
            {
              id: 'q2',
              options: [
                { id: 'o3', isCorrect: false },
                { id: 'o4', isCorrect: true },
              ],
            },
          ],
        });

        prisma.attempt.findUnique.mockResolvedValue({
          id: 'attempt-1',
          quizId: 'quiz-1',
          studentId: studentActor.userId,
          status: AttemptStatus.IN_PROGRESS,
        });

        prisma.attempt.update.mockResolvedValue({
          id: 'attempt-1',
          status: AttemptStatus.SUBMITTED,
        });

        const result = await service.submitStudentQuiz({
          quizId: 'quiz-1',
          answers: [
            { questionId: 'q1', selectedOptionId: 'o1' }, // correct
            { questionId: 'q2', selectedOptionId: 'o3' }, // wrong
          ],
          actor: studentActor,
        });

        expect(result.score).toBe(1);
        expect(result.totalQuestions).toBe(2);
        expect(result.percentage).toBe(50);
        expect(result.status).toBe(AttemptStatus.SUBMITTED);
      });

      describe('saveStudentAnswer', () => {
        it('saves individual answer during active attempt', async () => {
          const liveStartsAt = new Date(Date.now() - 10 * 60 * 1000);
          prisma.quiz.findUnique.mockResolvedValue({
            id: 'quiz-1',
            startsAt: liveStartsAt,
            durationMinutes: 45,
            questions: [
              {
                id: 'q1',
                options: [{ id: 'opt-1', isCorrect: true }],
              },
            ],
          });

          prisma.attempt.findUnique.mockResolvedValue({
            id: 'attempt-1',
            quizId: 'quiz-1',
            studentId: studentActor.userId,
            status: AttemptStatus.IN_PROGRESS,
          });

          prisma.response.upsert.mockResolvedValue({});

          const res = await service.saveStudentAnswer({
            quizId: 'quiz-1',
            questionId: 'q1',
            selectedOptionId: 'opt-1',
            actor: studentActor,
          });

          expect(res.success).toBe(true);
          expect(prisma.response.upsert).toHaveBeenCalled();
        });

        it('rejects if no attempt found', async () => {
          prisma.quiz.findUnique.mockResolvedValue({
            id: 'quiz-1',
            startsAt: new Date(),
            durationMinutes: 45,
            questions: [],
          });
          prisma.attempt.findUnique.mockResolvedValue(null);

          await expect(
            service.saveStudentAnswer({
              quizId: 'quiz-1',
              questionId: 'q1',
              selectedOptionId: 'opt-1',
              actor: studentActor,
            }),
          ).rejects.toThrow(RpcException);
        });
      });

      describe('getStudentQuizResult', () => {
        it('returns student score card with calculated rank', async () => {
          prisma.quiz.findUnique.mockResolvedValue({
            id: 'quiz-1',
            title: 'Math Quiz',
            startsAt: new Date(Date.now() - 3600000),
            durationMinutes: 30,
          });

          prisma.attempt.findUnique.mockResolvedValue({
            id: 'attempt-1',
            quizId: 'quiz-1',
            studentId: studentActor.userId,
            status: AttemptStatus.SUBMITTED,
            score: 8,
            totalQuestions: 10,
            startedAt: new Date(Date.now() - 3600000),
            submittedAt: new Date(Date.now() - 2000000),
          });

          prisma.attempt.count
            .mockResolvedValueOnce(2) // 2 higher scores -> rank 3
            .mockResolvedValueOnce(25); // 25 participants

          const res = await service.getStudentQuizResult({
            quizId: 'quiz-1',
            actor: studentActor,
          });

          expect(res.score).toBe(8);
          expect(res.totalQuestions).toBe(10);
          expect(res.percentage).toBe(80);
          expect(res.rank).toBe(3);
          expect(res.totalParticipants).toBe(25);
        });
      });
    });

    describe('Teacher Key Correction & Results', () => {
      describe('correctKey', () => {
        it('updates answer key and recomputes attempt scores when quiz is closed', async () => {
          const pastStart = new Date(Date.now() - 2 * 3600000);
          prisma.quiz.findUnique.mockResolvedValue({
            id: 'quiz-1',
            ownerTeacherId: teacherActor.userId,
            status: QuizStatus.PUBLISHED,
            startsAt: pastStart,
            durationMinutes: 30, // ended 1.5h ago
            questions: [
              {
                id: 'q1',
                options: [
                  { id: 'opt-old', isCorrect: true },
                  { id: 'opt-new', isCorrect: false },
                ],
              },
            ],
          });

          prisma.attempt.findMany.mockResolvedValue([
            { id: 'att-1' },
            { id: 'att-2' },
          ]);
          prisma.response.count.mockResolvedValue(5);

          const res = await service.correctKey({
            quizId: 'quiz-1',
            questionId: 'q1',
            newOptionId: 'opt-new',
            actor: teacherActor,
          });

          expect(res.success).toBe(true);
          expect(res.oldOptionId).toBe('opt-old');
          expect(res.newOptionId).toBe('opt-new');
          expect(prisma.keyChangeLog.create).toHaveBeenCalled();
          expect(prisma.response.updateMany).toHaveBeenCalled();
          expect(prisma.attempt.update).toHaveBeenCalled();
        });

        it('rejects key correction if quiz is still live', async () => {
          const liveStart = new Date(Date.now() - 10 * 60000);
          prisma.quiz.findUnique.mockResolvedValue({
            id: 'quiz-1',
            ownerTeacherId: teacherActor.userId,
            status: QuizStatus.PUBLISHED,
            startsAt: liveStart,
            durationMinutes: 45, // still live
            questions: [
              {
                id: 'q1',
                options: [
                  { id: 'opt-old', isCorrect: true },
                  { id: 'opt-new', isCorrect: false },
                ],
              },
            ],
          });

          await expect(
            service.correctKey({
              quizId: 'quiz-1',
              questionId: 'q1',
              newOptionId: 'opt-new',
              actor: teacherActor,
            }),
          ).rejects.toThrow(RpcException);
        });
      });

      describe('getTeacherQuizResults', () => {
        it('returns comprehensive student attempts and question accuracy analysis', async () => {
          prisma.quiz.findUnique.mockResolvedValue({
            id: 'quiz-1',
            title: 'Algorithms Exam',
            ownerTeacherId: teacherActor.userId,
            batchId: 'batch-1',
            batchCode: 'CS-2024-A',
            batchYear: 2024,
            startsAt: new Date(Date.now() - 3600000),
            durationMinutes: 60,
            status: QuizStatus.PUBLISHED,
            createdAt: new Date(),
            updatedAt: new Date(),
            questions: [
              {
                id: 'q1',
                position: 1,
                text: 'What is O(1)?',
                options: [
                  { id: 'opt-1', position: 1, text: 'Constant', isCorrect: true },
                  { id: 'opt-2', position: 2, text: 'Linear', isCorrect: false },
                ],
              },
            ],
            attempts: [
              {
                id: 'att-1',
                studentId: 'student-1',
                status: AttemptStatus.SUBMITTED,
                score: 1,
                totalQuestions: 1,
                startedAt: new Date(),
                submittedAt: new Date(),
                responses: [
                  { questionId: 'q1', selectedOptionId: 'opt-1', isCorrect: true },
                ],
              },
            ],
          });

          userClient.send.mockReturnValue(
            of([
              {
                id: 'student-1',
                admissionNumber: 'ADM-001',
                name: 'Alice Smith',
                collegeEmail: 'alice@college.edu',
              },
              {
                id: 'student-2',
                admissionNumber: 'ADM-002',
                name: 'Bob Jones',
                collegeEmail: 'bob@college.edu',
              },
            ]),
          );

          const res = await service.getTeacherQuizResults({
            quizId: 'quiz-1',
            actor: teacherActor,
          });

          expect(res.quiz.id).toBe('quiz-1');
          expect(res.summary.totalEnrolled).toBe(2);
          expect(res.summary.totalSubmitted).toBe(1);
          expect(res.summary.averageScore).toBe(1);
          expect(res.questions.length).toBe(1);
          expect(res.questions[0].accuracyPercentage).toBe(100);
          expect(res.attempts.length).toBe(2);
          // Alice submitted, Bob not attempted
          expect(res.attempts[0].status).toBe(AttemptStatus.SUBMITTED);
          expect(res.attempts[1].status).toBe('NOT_ATTEMPTED');
        });
      });
    });
  });

  describe('Quiz Lecture Linking (A14)', () => {
    let academicClient: any;

    const futureBase = new Date(Date.now() + 7 * 86400000);
    const futureLectureDate = futureBase.toISOString().slice(0, 10);
    const futureNextDate = new Date(futureBase.getTime() + 86400000)
      .toISOString()
      .slice(0, 10);
    // 10:00 IST is 04:30 UTC on the same calendar date
    const futureStartsAt = `${futureLectureDate}T04:30:00.000Z`;
    const futureEndsAt = `${futureLectureDate}T05:20:00.000Z`;
    const futureNextDayStartsAt = `${futureNextDate}T04:30:00.000Z`;

    const mockLectureValidation = {
      lectureId: 'lec-101',
      batchId: 'batch-1',
      batchCode: 'CS-2024-A',
      subGroupKey: 'ALL',
      subGroup: null,
      lectureDate: futureLectureDate,
      subjectId: 'sub-1',
      subjectCode: 'CS101',
      subjectName: 'Data Structures',
      periodNumber: 2,
      startsAt: futureStartsAt,
      endsAt: futureEndsAt,
      teacherId: teacherActor.userId,
      teacherName: 'Prof. Davis',
      status: 'SCHEDULED',
    };

    beforeEach(() => {
      academicClient = (service as any).academicClient;
      userClient.send.mockReturnValue(of(mockBatch));
    });

    describe('createDraft with lectureId', () => {
      it('creates quiz with AttendanceRule.ENFORCED and snapshots when lecture is valid', async () => {
        academicClient.send.mockReturnValue(of(mockLectureValidation));
        prisma.quiz.create.mockImplementation((args: any) =>
          Promise.resolve({
            id: 'quiz-with-lecture',
            ...args.data,
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        );

        const res = await service.createDraft({
          actor: teacherActor,
          title: 'Linked Quiz',
          startsAt: futureStartsAt,
          durationMinutes: 45,
          lectureId: 'lec-101',
        });

        expect(academicClient.send).toHaveBeenCalledWith(
          ACADEMIC_LECTURE_PATTERNS.VALIDATE_FOR_QUIZ,
          expect.objectContaining({
            lectureId: 'lec-101',
            actor: teacherActor,
          }),
        );
        expect(res.lectureId).toBe('lec-101');
        expect(res.attendanceRule).toBe(AttendanceRule.ENFORCED);
        expect(res.subjectCode).toBe('CS101');
        expect(res.subjectName).toBe('Data Structures');
        expect(res.periodNumber).toBe(2);
        expect(res.linkedLecture).toBeDefined();
        expect(res.linkedLecture?.lectureId).toBe('lec-101');
      });

      it('creates standalone quiz without lecture with AttendanceRule.NONE', async () => {
        prisma.quiz.create.mockImplementation((args: any) =>
          Promise.resolve({
            id: 'standalone-quiz',
            ...args.data,
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        );

        const res = await service.createDraft({
          actor: teacherActor,
          title: 'Standalone Quiz',
          batchId: 'batch-1',
          startsAt: new Date(Date.now() + 86400000).toISOString(),
          durationMinutes: 30,
        });

        expect(academicClient.send).not.toHaveBeenCalled();
        expect(res.lectureId).toBeNull();
        expect(res.attendanceRule).toBe(AttendanceRule.NONE);
        expect(res.linkedLecture).toBeNull();
      });

      it('rejects if startsAt IST date does not match lecture date', async () => {
        academicClient.send.mockReturnValue(of(mockLectureValidation));

        await expect(
          service.createDraft({
            actor: teacherActor,
            title: 'Mismatched Date Quiz',
            startsAt: futureNextDayStartsAt,
            durationMinutes: 30,
            lectureId: 'lec-101',
          }),
        ).rejects.toThrow(RpcException);
      });

      it('rejects if teacher does not own the lecture', async () => {
        academicClient.send.mockReturnValue(
          throwError(
            () =>
              new RpcException({
                code: ErrorCode.FORBIDDEN,
                message: 'You do not own this lecture',
              }),
          ),
        );

        await expect(
          service.createDraft({
            actor: otherTeacherActor,
            title: 'Unauthorized Quiz Link',
            startsAt: futureStartsAt,
            durationMinutes: 30,
            lectureId: 'lec-101',
          }),
        ).rejects.toThrow(RpcException);
      });

      it('rejects if lecture is cancelled', async () => {
        academicClient.send.mockReturnValue(
          throwError(
            () =>
              new RpcException({
                code: ErrorCode.LECTURE_CANCELLED,
                message: 'Lecture is cancelled',
              }),
          ),
        );

        await expect(
          service.createDraft({
            actor: teacherActor,
            title: 'Cancelled Lecture Quiz',
            startsAt: futureStartsAt,
            durationMinutes: 30,
            lectureId: 'lec-101',
          }),
        ).rejects.toThrow(RpcException);
      });

      it('rejects if batchId does not match lecture batch', async () => {
        academicClient.send.mockReturnValue(of(mockLectureValidation));

        await expect(
          service.createDraft({
            actor: teacherActor,
            title: 'Wrong Batch Quiz',
            batchId: 'wrong-batch',
            startsAt: futureStartsAt,
            durationMinutes: 30,
            lectureId: 'lec-101',
          }),
        ).rejects.toThrow(RpcException);
      });

      it('rejects if subgroup does not match lecture subgroup', async () => {
        academicClient.send.mockReturnValue(
          of({
            ...mockLectureValidation,
            subGroupKey: 'G1',
            subGroup: SubGroup.G1,
          }),
        );

        await expect(
          service.createDraft({
            actor: teacherActor,
            title: 'Wrong Subgroup Quiz',
            subGroup: SubGroup.G2,
            startsAt: futureStartsAt,
            durationMinutes: 30,
            lectureId: 'lec-101',
          }),
        ).rejects.toThrow(RpcException);
      });
    });

    describe('update with lectureId', () => {
      it('allows linking an unlinked draft quiz to a lecture', async () => {
        academicClient.send.mockReturnValue(of(mockLectureValidation));
        const existingDraft = {
          id: 'quiz-draft-1',
          title: 'Existing Draft',
          ownerTeacherId: teacherActor.userId,
          batchId: 'batch-1',
          batchCode: 'CS-2024-A',
          batchYear: 2024,
          subGroup: null,
          startsAt: new Date(futureStartsAt),
          durationMinutes: 45,
          status: QuizStatus.DRAFT,
          lectureId: null,
          lectureDate: null,
          attendanceRule: AttendanceRule.NONE,
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        prisma.quiz.findUnique.mockResolvedValue(existingDraft);
        prisma.quiz.update.mockImplementation((args: any) =>
          Promise.resolve({
            ...existingDraft,
            ...args.data,
            updatedAt: new Date(),
          }),
        );

        const res = await service.update({
          id: 'quiz-draft-1',
          actor: teacherActor,
          lectureId: 'lec-101',
        });

        expect(res.lectureId).toBe('lec-101');
        expect(res.attendanceRule).toBe(AttendanceRule.ENFORCED);
        expect(res.subjectCode).toBe('CS101');
        expect(res.periodNumber).toBe(2);
      });

      it('allows unlinking a draft quiz from a lecture', async () => {
        const existingLinked = {
          id: 'quiz-draft-linked',
          title: 'Linked Draft',
          ownerTeacherId: teacherActor.userId,
          batchId: 'batch-1',
          batchCode: 'CS-2024-A',
          batchYear: 2024,
          subGroup: null,
          startsAt: new Date(futureStartsAt),
          durationMinutes: 45,
          status: QuizStatus.DRAFT,
          lectureId: 'lec-101',
          lectureDate: new Date(`${futureLectureDate}T00:00:00.000Z`),
          attendanceRule: AttendanceRule.ENFORCED,
          subjectCode: 'CS101',
          subjectName: 'Data Structures',
          periodNumber: 2,
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        prisma.quiz.findUnique.mockResolvedValue(existingLinked);
        prisma.quiz.update.mockImplementation((args: any) =>
          Promise.resolve({
            ...existingLinked,
            ...args.data,
            updatedAt: new Date(),
          }),
        );

        const res = await service.update({
          id: 'quiz-draft-linked',
          actor: teacherActor,
          lectureId: null,
        });

        expect(res.lectureId).toBeNull();
        expect(res.attendanceRule).toBe(AttendanceRule.NONE);
        expect(res.subjectCode).toBeNull();
      });

      it('rejects changing linked lecture on a published quiz', async () => {
        const publishedQuiz = {
          id: 'quiz-published-1',
          title: 'Published Quiz',
          ownerTeacherId: teacherActor.userId,
          batchId: 'batch-1',
          batchCode: 'CS-2024-A',
          batchYear: 2024,
          subGroup: null,
          startsAt: new Date(Date.now() + 86400000), // scheduled
          durationMinutes: 45,
          status: QuizStatus.PUBLISHED,
          lectureId: 'lec-101',
          lectureDate: new Date(`${futureLectureDate}T00:00:00.000Z`),
          attendanceRule: AttendanceRule.ENFORCED,
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        prisma.quiz.findUnique.mockResolvedValue(publishedQuiz);

        await expect(
          service.update({
            id: 'quiz-published-1',
            actor: teacherActor,
            lectureId: 'lec-new-202',
          }),
        ).rejects.toThrow(RpcException);
      });

      it('rejects changing startsAt to a different date when quiz has linked lecture', async () => {
        const existingLinked = {
          id: 'quiz-draft-linked',
          title: 'Linked Draft',
          ownerTeacherId: teacherActor.userId,
          batchId: 'batch-1',
          batchCode: 'CS-2024-A',
          batchYear: 2024,
          subGroup: null,
          startsAt: new Date(futureStartsAt),
          durationMinutes: 45,
          status: QuizStatus.DRAFT,
          lectureId: 'lec-101',
          lectureDate: new Date(`${futureLectureDate}T00:00:00.000Z`),
          attendanceRule: AttendanceRule.ENFORCED,
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        prisma.quiz.findUnique.mockResolvedValue(existingLinked);

        await expect(
          service.update({
            id: 'quiz-draft-linked',
            actor: teacherActor,
            startsAt: futureNextDayStartsAt,
          }),
        ).rejects.toThrow(RpcException);
      });
    });
  });

  describe('Quiz Marks Normalization', () => {
    const futureStartsAt = new Date(Date.now() + 86400_000).toISOString();
    it('persists normalizedMaxMarks on a CLOSED quiz and allows resetting to null', async () => {
      const closedQuiz = {
        id: 'quiz-closed-1',
        title: 'Closed Quiz',
        ownerTeacherId: teacherActor.userId,
        batchId: 'batch-1',
        batchCode: 'CS-2024-A',
        batchYear: 2024,
        subGroup: null,
        startsAt: new Date(Date.now() - 3600_000),
        durationMinutes: 30,
        status: QuizStatus.PUBLISHED,
        createdAt: new Date(),
        updatedAt: new Date(),
        _count: { questions: 15 },
      };

      prisma.quiz.findUnique.mockResolvedValue(closedQuiz);
      prisma.quiz.update.mockResolvedValue({ ...closedQuiz, normalizedMaxMarks: 10 });

      const updated = await service.updateQuizNormalization({
        quizId: 'quiz-closed-1',
        actor: teacherActor,
        normalizedMaxMarks: 10,
      });
      expect(updated.normalizedMaxMarks).toBe(10);

      prisma.quiz.update.mockResolvedValue({ ...closedQuiz, normalizedMaxMarks: null });
      const reset = await service.updateQuizNormalization({
        quizId: 'quiz-closed-1',
        actor: teacherActor,
        normalizedMaxMarks: null,
      });
      expect(reset.normalizedMaxMarks).toBeNull();
    });

    it('rejects normalization on non-closed quizzes', async () => {
      prisma.quiz.findUnique.mockResolvedValue({
        id: 'quiz-sched-1',
        ownerTeacherId: teacherActor.userId,
        startsAt: new Date(futureStartsAt),
        durationMinutes: 30,
        status: QuizStatus.PUBLISHED,
      });

      await expect(
        service.updateQuizNormalization({
          quizId: 'quiz-sched-1',
          actor: teacherActor,
          normalizedMaxMarks: 10,
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('Rescheduling Past Quizzes & Student Eligibility', () => {
    const futureStartsAt = new Date(Date.now() + 86400_000).toISOString();
    it('creates a linked PUBLISHED follow-up quiz with eligibleStudentIds without mutating source', async () => {
      const closedQuiz = {
        id: 'quiz-closed-2',
        title: 'Midterm Quiz',
        ownerTeacherId: teacherActor.userId,
        batchId: 'batch-1',
        batchCode: 'CS-2024-A',
        batchYear: 2024,
        subGroup: null,
        startsAt: new Date(Date.now() - 7200_000),
        durationMinutes: 30,
        status: QuizStatus.PUBLISHED,
        shuffleQuestions: true,
        shuffleOptions: true,
        showImmediateResult: true,
        subjectCode: 'CS101',
        subjectName: 'DS',
        createdAt: new Date(),
        updatedAt: new Date(),
        questions: [
          {
            id: 'q1',
            position: 1,
            text: 'Q1',
            imageUrl: null,
            bankQuestionId: null,
            options: [
              { id: 'o1', position: 1, text: 'A', imageUrl: null, isCorrect: true },
              { id: 'o2', position: 2, text: 'B', imageUrl: null, isCorrect: false },
            ],
          },
        ],
      };

      prisma.quiz.findUnique.mockResolvedValue(closedQuiz);
      prisma.quiz.create.mockResolvedValue({
        ...closedQuiz,
        id: 'quiz-resched-1',
        title: 'Midterm Quiz (Rescheduled)',
        parentQuizId: 'quiz-closed-2',
        eligibleStudentIds: ['stu-1', 'stu-2'],
        startsAt: new Date(futureStartsAt),
        _count: { questions: 1 },
      });

      const res = await service.reschedulePastQuiz({
        sourceQuizId: 'quiz-closed-2',
        actor: teacherActor,
        startsAt: futureStartsAt,
        durationMinutes: 30,
        eligibleStudentIds: ['stu-1', 'stu-2'],
      });

      expect(res.parentQuizId).toBe('quiz-closed-2');
      expect(res.eligibleStudentIds).toEqual(['stu-1', 'stu-2']);
      expect(prisma.quiz.update).not.toHaveBeenCalled();
    });

    it('filters rescheduled quizzes by eligibleStudentIds for students', async () => {
      userClient.send.mockReturnValue(
        of({
          id: 'stu-99',
          batchId: 'batch-1',
          subGroup: null,
        }),
      );
      prisma.quiz.findMany.mockResolvedValue([
        {
          id: 'q-restricted',
          title: 'Rescheduled Only For stu-1',
          batchId: 'batch-1',
          batchCode: 'CS-2024-A',
          batchYear: 2024,
          subGroup: null,
          startsAt: new Date(futureStartsAt),
          durationMinutes: 30,
          status: QuizStatus.PUBLISHED,
          eligibleStudentIds: ['stu-1'],
          _count: { questions: 1 },
          attempts: [],
        },
        {
          id: 'q-open',
          title: 'Open Quiz',
          batchId: 'batch-1',
          batchCode: 'CS-2024-A',
          batchYear: 2024,
          subGroup: null,
          startsAt: new Date(futureStartsAt),
          durationMinutes: 30,
          status: QuizStatus.PUBLISHED,
          eligibleStudentIds: [],
          _count: { questions: 1 },
          attempts: [],
        },
      ]);

      const visible = await service.listStudentQuizzes({
        userId: 'stu-99',
        role: Role.STUDENT,
      });

      expect(visible.map((q) => q.id)).toEqual(['q-open']);
    });
  });
});
