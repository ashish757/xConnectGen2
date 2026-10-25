import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  QUIZ_PATTERNS,
  QuizStatus,
  Role,
  SERVICES,
  TokenScope,
} from '@xconnect/contracts';
import cookieParser from 'cookie-parser';
import * as jose from 'jose';
import { ExpressAdapter } from '@nestjs/platform-express';
import { of } from 'rxjs';
import request from 'supertest';
import { AppModule } from '../app.module';

describe('Gateway Quiz Endpoints', () => {
  let app: INestApplication;
  let keyPair: jose.GenerateKeyPairResult;
  let mockAuthClient: { send: jest.Mock };
  let mockUserClient: { send: jest.Mock };
  let mockQuizClient: { send: jest.Mock };

  beforeAll(async () => {
    keyPair = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
    const spkiPem = await jose.exportSPKI(keyPair.publicKey);
    const publicKeyB64 = Buffer.from(spkiPem, 'utf8').toString('base64');

    process.env.JWT_PUBLIC_KEY = publicKeyB64;
    process.env.CORS_ORIGINS = 'http://localhost:5173';
    process.env.COOKIE_NAME = 'xc_refresh';
    process.env.THROTTLE_LIMIT = '100';
  });

  beforeEach(async () => {
    mockAuthClient = { send: jest.fn() };
    mockUserClient = { send: jest.fn() };
    mockQuizClient = { send: jest.fn() };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SERVICES.AUTH)
      .useValue(mockAuthClient)
      .overrideProvider(SERVICES.USER)
      .useValue(mockUserClient)
      .overrideProvider(SERVICES.QUIZ)
      .useValue(mockQuizClient)
      .compile();

    app = moduleRef.createNestApplication(new ExpressAdapter());
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  const signAccessToken = async (payload: {
    userId: string;
    role: Role;
    scope?: TokenScope | string;
    exp?: string;
  }) => {
    return await new jose.SignJWT({
      role: payload.role,
      scope: payload.scope || TokenScope.FULL,
    })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer('xconnect-auth')
      .setAudience('xconnect')
      .setSubject(payload.userId)
      .setExpirationTime(payload.exp || '10m')
      .sign(keyPair.privateKey);
  };

  const teacherUserId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const studentUserId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
  const quizId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';
  const batchId = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44';

  describe('Authorization checks', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await request(app.getHttpServer()).get('/quizzes');
      expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when called by a STUDENT', async () => {
      const studentToken = await signAccessToken({
        userId: studentUserId,
        role: Role.STUDENT,
      });

      const res = await request(app.getHttpServer())
        .get('/quizzes')
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(HttpStatus.FORBIDDEN);
    });
  });

  describe('POST /quizzes (create draft)', () => {
    it('creates draft quiz when called by a TEACHER', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const startsAt = new Date(Date.now() + 3600000).toISOString();
      mockQuizClient.send.mockReturnValue(
        of({
          id: quizId,
          title: 'Physics 101 Quiz',
          batchId,
          batchCode: 'CS-2024-A',
          batchYear: 2024,
          subGroup: null,
          startsAt,
          durationMinutes: 45,
          status: QuizStatus.DRAFT,
          derivedState: null,
          questionCount: 0,
        }),
      );

      const res = await request(app.getHttpServer())
        .post('/quizzes')
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          title: 'Physics 101 Quiz',
          batchId,
          startsAt,
          durationMinutes: 45,
        });

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(res.body.id).toBe(quizId);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.CREATE_DRAFT,
        expect.objectContaining({
          title: 'Physics 101 Quiz',
          batchId,
          durationMinutes: 45,
          actor: { userId: teacherUserId, role: Role.TEACHER },
        }),
      );
    });

    it('validates durationMinutes and title', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const res = await request(app.getHttpServer())
        .post('/quizzes')
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          title: '',
          batchId: 'invalid-uuid',
          startsAt: 'invalid-date',
          durationMinutes: 0,
        });

      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
    });

    it('creates draft with optional lectureId', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const startsAt = new Date(Date.now() + 3600000).toISOString();
      const testLectureId = 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a55';

      mockQuizClient.send.mockReturnValue(
        of({
          id: quizId,
          title: 'Linked Quiz',
          ownerTeacherId: teacherUserId,
          batchId,
          batchCode: 'ME202',
          batchYear: 2026,
          subGroup: null,
          startsAt,
          durationMinutes: 30,
          status: QuizStatus.DRAFT,
          lectureId: testLectureId,
          attendanceRule: 'ENFORCED',
        }),
      );

      const res = await request(app.getHttpServer())
        .post('/quizzes')
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          title: 'Linked Quiz',
          batchId,
          startsAt,
          durationMinutes: 30,
          lectureId: testLectureId,
        });

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.CREATE_DRAFT,
        expect.objectContaining({
          lectureId: testLectureId,
        }),
      );
    });

    it('rejects invalid lectureId format', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const res = await request(app.getHttpServer())
        .post('/quizzes')
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          title: 'Bad LectureId',
          batchId,
          startsAt: new Date(Date.now() + 3600000).toISOString(),
          durationMinutes: 30,
          lectureId: 'not-a-uuid',
        });

      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
    });
  });

  describe('PATCH /quizzes/:id', () => {
    it('updates quiz with lectureId', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const testLectureId = 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a55';
      mockQuizClient.send.mockReturnValue(
        of({
          id: quizId,
          title: 'Updated Quiz',
          lectureId: testLectureId,
        }),
      );

      const res = await request(app.getHttpServer())
        .patch(`/quizzes/${quizId}`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          lectureId: testLectureId,
        });

      expect(res.status).toBe(HttpStatus.OK);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.UPDATE,
        expect.objectContaining({
          id: quizId,
          lectureId: testLectureId,
        }),
      );
    });
  });

  describe('GET /quizzes', () => {
    it('lists teacher quizzes with pagination', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
          totalPages: 0,
        }),
      );

      const res = await request(app.getHttpServer())
        .get('/quizzes?page=1&pageSize=20')
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.items).toEqual([]);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.LIST,
        expect.objectContaining({
          page: 1,
          pageSize: 20,
          actor: { userId: teacherUserId, role: Role.TEACHER },
        }),
      );
    });
  });

  describe('GET /quizzes/:id', () => {
    it('returns quiz detail for valid id', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          id: quizId,
          title: 'Physics 101 Quiz',
          questions: [],
        }),
      );

      const res = await request(app.getHttpServer())
        .get(`/quizzes/${quizId}`)
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.id).toBe(quizId);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.GET,
        expect.objectContaining({
          id: quizId,
          actor: { userId: teacherUserId, role: Role.TEACHER },
        }),
      );
    });
  });

  describe('PUT /quizzes/:id/questions', () => {
    it('replaces questions for a quiz', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          id: quizId,
          questions: [
            {
              id: 'q1',
              position: 1,
              text: 'What is 1+1?',
              options: [
                { id: 'o1', position: 1, text: '2', isCorrect: true },
                { id: 'o2', position: 2, text: '3', isCorrect: false },
              ],
            },
          ],
        }),
      );

      const res = await request(app.getHttpServer())
        .put(`/quizzes/${quizId}/questions`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          questions: [
            {
              text: 'What is 1+1?',
              options: [
                { text: '2', isCorrect: true },
                { text: '3', isCorrect: false },
              ],
            },
          ],
        });

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.questions).toHaveLength(1);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.QUESTIONS.REPLACE,
        expect.objectContaining({
          quizId,
          actor: { userId: teacherUserId, role: Role.TEACHER },
        }),
      );
    });
  });

  describe('POST /quizzes/:id/publish', () => {
    it('publishes a quiz', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          id: quizId,
          status: QuizStatus.PUBLISHED,
        }),
      );

      const res = await request(app.getHttpServer())
        .post(`/quizzes/${quizId}/publish`)
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(res.body.status).toBe(QuizStatus.PUBLISHED);
    });
  });

  describe('POST /quizzes/:id/schedule', () => {
    it('schedules a quiz', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const futureDate = new Date(Date.now() + 3600000).toISOString();
      mockQuizClient.send.mockReturnValue(
        of({
          id: quizId,
          status: QuizStatus.PUBLISHED,
          startsAt: futureDate,
          durationMinutes: 30,
        }),
      );

      const res = await request(app.getHttpServer())
        .post(`/quizzes/${quizId}/schedule`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          startsAt: futureDate,
          durationMinutes: 30,
        });

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(res.body.status).toBe(QuizStatus.PUBLISHED);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.SCHEDULE,
        expect.objectContaining({
          id: quizId,
          startsAt: futureDate,
          durationMinutes: 30,
          actor: { userId: teacherUserId, role: Role.TEACHER },
        }),
      );
    });
  });

  describe('POST /quizzes/:id/unschedule', () => {
    it('unschedules a quiz back to draft', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          id: quizId,
          status: QuizStatus.DRAFT,
        }),
      );

      const res = await request(app.getHttpServer())
        .post(`/quizzes/${quizId}/unschedule`)
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(res.body.status).toBe(QuizStatus.DRAFT);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.UNSCHEDULE,
        expect.objectContaining({
          id: quizId,
          actor: { userId: teacherUserId, role: Role.TEACHER },
        }),
      );
    });
  });

  describe('POST /quizzes/:id/cancel', () => {
    it('cancels a quiz with reason', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          id: quizId,
          status: QuizStatus.CANCELLED,
          cancelReason: 'Emergency',
        }),
      );

      const res = await request(app.getHttpServer())
        .post(`/quizzes/${quizId}/cancel`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ reason: 'Emergency' });

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(res.body.status).toBe(QuizStatus.CANCELLED);
    });
  });

  describe('DELETE /quizzes/:id', () => {
    it('deletes a quiz draft', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          success: true,
          id: quizId,
        }),
      );

      const res = await request(app.getHttpServer())
        .delete(`/quizzes/${quizId}`)
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.success).toBe(true);
    });
  });

  describe('Student Quiz Endpoints (/student/quizzes)', () => {
    it('returns 403 when called by a TEACHER', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const res = await request(app.getHttpServer())
        .get('/student/quizzes')
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.FORBIDDEN);
    });

    it('returns student quizzes when called by a STUDENT', async () => {
      const studentToken = await signAccessToken({
        userId: studentUserId,
        role: Role.STUDENT,
      });

      mockQuizClient.send.mockReturnValue(
        of([
          {
            id: quizId,
            title: 'Midterm Quiz',
            batchCode: 'CS-2024-A',
            batchYear: 2024,
            subGroup: null,
            startsAt: new Date().toISOString(),
            durationMinutes: 45,
            status: QuizStatus.PUBLISHED,
            derivedState: 'LIVE',
            questionCount: 10,
            attemptStatus: 'NOT_STARTED',
          },
        ]),
      );

      const res = await request(app.getHttpServer())
        .get('/student/quizzes')
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].id).toBe(quizId);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.STUDENT.LIST,
        expect.objectContaining({
          actor: { userId: studentUserId, role: Role.STUDENT },
        }),
      );
    });

    it('starts a student quiz', async () => {
      const studentToken = await signAccessToken({
        userId: studentUserId,
        role: Role.STUDENT,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          id: quizId,
          title: 'Live Quiz',
          questions: [],
          attempt: {
            id: 'attempt-1',
            status: 'IN_PROGRESS',
          },
        }),
      );

      const res = await request(app.getHttpServer())
        .post(`/student/quizzes/${quizId}/start`)
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(res.body.attempt?.status).toBe('IN_PROGRESS');
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.STUDENT.START,
        expect.objectContaining({
          quizId,
          actor: { userId: studentUserId, role: Role.STUDENT },
        }),
      );
    });

    it('submits a student quiz', async () => {
      const studentToken = await signAccessToken({
        userId: studentUserId,
        role: Role.STUDENT,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          attemptId: 'attempt-1',
          quizId,
          status: 'SUBMITTED',
          score: 8,
          totalQuestions: 10,
          percentage: 80,
          submittedAt: new Date().toISOString(),
        }),
      );

      const res = await request(app.getHttpServer())
        .post(`/student/quizzes/${quizId}/submit`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          answers: [
            {
              questionId: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a01',
              selectedOptionId: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a02',
            },
          ],
        });

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(res.body.score).toBe(8);
      expect(res.body.percentage).toBe(80);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.STUDENT.SUBMIT,
        expect.objectContaining({
          quizId,
          actor: { userId: studentUserId, role: Role.STUDENT },
        }),
      );
    });

    it('saves a student answer during quiz taking', async () => {
      const studentToken = await signAccessToken({
        userId: studentUserId,
        role: Role.STUDENT,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          success: true,
          savedAt: new Date().toISOString(),
        }),
      );

      const res = await request(app.getHttpServer())
        .post(`/student/quizzes/${quizId}/answers`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          questionId: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a01',
          selectedOptionId: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a02',
        });

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(res.body.success).toBe(true);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.STUDENT.SAVE_ANSWER,
        expect.objectContaining({
          quizId,
          questionId: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a01',
          selectedOptionId: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a02',
          actor: { userId: studentUserId, role: Role.STUDENT },
        }),
      );
    });

    it('gets student quiz scorecard', async () => {
      const studentToken = await signAccessToken({
        userId: studentUserId,
        role: Role.STUDENT,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          quizId,
          title: 'Math Quiz',
          attemptStatus: 'SUBMITTED',
          score: 9,
          totalQuestions: 10,
          percentage: 90,
          rank: 1,
          totalParticipants: 30,
        }),
      );

      const res = await request(app.getHttpServer())
        .get(`/student/quizzes/${quizId}/result`)
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.score).toBe(9);
      expect(res.body.rank).toBe(1);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.STUDENT.GET_RESULT,
        expect.objectContaining({
          quizId,
          actor: { userId: studentUserId, role: Role.STUDENT },
        }),
      );
    });
  });

  describe('Teacher Key Correction & Results Endpoints', () => {
    it('corrects question key when called by a TEACHER', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          success: true,
          quizId,
          questionId: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a01',
          oldOptionId: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a02',
          newOptionId: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a03',
          attemptsUpdated: 15,
        }),
      );

      const res = await request(app.getHttpServer())
        .post(
          `/quizzes/${quizId}/questions/c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a01/key`,
        )
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          newOptionId: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a03',
        });

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(res.body.success).toBe(true);
      expect(res.body.attemptsUpdated).toBe(15);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.TEACHER.CORRECT_KEY,
        expect.objectContaining({
          quizId,
          questionId: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a01',
          newOptionId: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a03',
          actor: { userId: teacherUserId, role: Role.TEACHER },
        }),
      );
    });

    it('returns teacher quiz analytics and student attempts list', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          quiz: { id: quizId, title: 'Network Quiz' },
          summary: {
            totalEnrolled: 50,
            totalAttempts: 48,
            totalSubmitted: 48,
            averageScore: 8.5,
          },
          questions: [],
          attempts: [],
        }),
      );

      const res = await request(app.getHttpServer())
        .get(`/quizzes/${quizId}/results`)
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.summary.averageScore).toBe(8.5);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.TEACHER.GET_RESULTS,
        expect.objectContaining({
          quizId,
          actor: { userId: teacherUserId, role: Role.TEACHER },
        }),
      );
    });

    it('adds questions from question bank', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const bankQuestionId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
      mockQuizClient.send.mockReturnValue(
        of({
          id: quizId,
          title: 'Network Quiz',
          questions: [
            {
              id: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12',
              text: 'Imported question',
              position: 1,
              bankQuestionId,
              options: [],
            },
          ],
        }),
      );

      const res = await request(app.getHttpServer())
        .post(`/quizzes/${quizId}/questions/from-bank`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ bankQuestionIds: [bankQuestionId] });

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(res.body.questions).toHaveLength(1);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.QUESTIONS.ADD_FROM_BANK,
        expect.objectContaining({
          quizId,
          bankQuestionIds: [bankQuestionId],
          actor: { userId: teacherUserId, role: Role.TEACHER },
        }),
      );
    });

    it('removes a question from quiz', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const questionId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12';
      mockQuizClient.send.mockReturnValue(
        of({
          id: quizId,
          title: 'Network Quiz',
          questions: [],
        }),
      );

      const res = await request(app.getHttpServer())
        .delete(`/quizzes/${quizId}/questions/${questionId}`)
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.QUESTIONS.REMOVE,
        expect.objectContaining({
          quizId,
          questionId,
          actor: { userId: teacherUserId, role: Role.TEACHER },
        }),
      );
    });

    it('reorders questions in quiz', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const q1 = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12';
      const q2 = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a13';
      mockQuizClient.send.mockReturnValue(
        of({
          id: quizId,
          title: 'Network Quiz',
          questions: [
            { id: q2, position: 1 },
            { id: q1, position: 2 },
          ],
        }),
      );

      const res = await request(app.getHttpServer())
        .post(`/quizzes/${quizId}/questions/reorder`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ questionIds: [q2, q1] });

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.QUESTIONS.REORDER,
        expect.objectContaining({
          quizId,
          questionIds: [q2, q1],
          actor: { userId: teacherUserId, role: Role.TEACHER },
        }),
      );
    });

    it('returns student attempt view for teacher inspection', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const studentId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
      mockQuizClient.send.mockReturnValue(
        of({
          quizId,
          quizTitle: 'Network Quiz',
          studentId,
          attemptId: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a99',
          status: 'SUBMITTED',
          startedAt: new Date().toISOString(),
          submittedAt: new Date().toISOString(),
          score: 1,
          totalQuestions: 1,
          questions: [
            {
              id: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
              position: 1,
              originalPosition: 2,
              text: 'Shuffled question',
              selectedOptionId: 'opt-1',
              correctOptionId: 'opt-1',
              options: [
                {
                  id: 'opt-1',
                  position: 1,
                  originalPosition: 2,
                  text: 'Shuffled option',
                  isCorrect: true,
                },
              ],
            },
          ],
        }),
      );

      const res = await request(app.getHttpServer())
        .get(`/quizzes/${quizId}/students/${studentId}/attempt-view`)
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.questions[0].position).toBe(1);
      expect(res.body.questions[0].originalPosition).toBe(2);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        QUIZ_PATTERNS.TEACHER.GET_STUDENT_ATTEMPT_VIEW,
        expect.objectContaining({
          quizId,
          studentId,
          actor: { userId: teacherUserId, role: Role.TEACHER },
        }),
      );
    });
  });
});

