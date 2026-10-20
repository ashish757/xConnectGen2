import { QuizService } from './quiz.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AttemptStatus,
  ErrorCode,
  Role,
  QuizStatus,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';
import { of, throwError } from 'rxjs';

describe('QuizService', () => {
  let service: QuizService;
  let prisma: any;
  let userClient: any;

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
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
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

    service = new QuizService(prisma as any, userClient as any);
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

    it('should throw VALIDATION_FAILED if draft has 0 questions', async () => {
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
});
