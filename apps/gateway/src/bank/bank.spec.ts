import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ACADEMIC_CATALOG_PATTERNS,
  BANK_PATTERNS,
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

describe('Gateway Question Bank Endpoints', () => {
  let app: INestApplication;
  let keyPair: jose.GenerateKeyPairResult;
  let mockAuthClient: { send: jest.Mock };
  let mockUserClient: { send: jest.Mock };
  let mockQuizClient: { send: jest.Mock };
  let mockAcademicClient: { send: jest.Mock };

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
    mockAcademicClient = { send: jest.fn() };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SERVICES.AUTH)
      .useValue(mockAuthClient)
      .overrideProvider(SERVICES.USER)
      .useValue(mockUserClient)
      .overrideProvider(SERVICES.QUIZ)
      .useValue(mockQuizClient)
      .overrideProvider(SERVICES.ACADEMIC)
      .useValue(mockAcademicClient)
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

  const teacherUserId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const studentUserId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
  const questionId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';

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

  describe('Authorization checks', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await request(app.getHttpServer()).get('/question-bank');
      expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when called by a STUDENT', async () => {
      const studentToken = await signAccessToken({
        userId: studentUserId,
        role: Role.STUDENT,
      });

      const res = await request(app.getHttpServer())
        .get('/question-bank')
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(HttpStatus.FORBIDDEN);
    });
  });

  describe('POST /question-bank (create question)', () => {
    it('creates a question when called by TEACHER', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          id: questionId,
          text: 'What is O(log n)?',
          subjectCode: 'CS101',
          subjectName: 'Data Structures',
          unit: 1,
          isPrivate: false,
          authorTeacherId: teacherUserId,
          authorName: 'Dr. Turing',
          collegeId: 'default',
          optionsCount: 2,
          options: [
            { id: 'o1', position: 1, text: 'Binary search', isCorrect: true },
            { id: 'o2', position: 2, text: 'Linear search', isCorrect: false },
          ],
        }),
      );

      const res = await request(app.getHttpServer())
        .post('/question-bank')
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          text: 'What is O(log n)?',
          subjectCode: 'CS101',
          unit: 1,
          difficulty: 'MEDIUM',
          isPrivate: false,
          options: [
            { text: 'Binary search', isCorrect: true },
            { text: 'Linear search', isCorrect: false },
          ],
        });

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(res.body.id).toBe(questionId);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        BANK_PATTERNS.CREATE,
        expect.objectContaining({
          text: 'What is O(log n)?',
          subjectCode: 'CS101',
          unit: 1,
          actor: { userId: teacherUserId, role: Role.TEACHER },
        }),
      );
    });

    it('validates unit (1 to 5) and options length', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const res = await request(app.getHttpServer())
        .post('/question-bank')
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          text: 'Invalid unit',
          subjectCode: 'CS101',
          unit: 6, // invalid
          options: [{ text: 'Single', isCorrect: true }], // invalid length < 2
        });

      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
    });
  });

  describe('GET /question-bank', () => {
    it('lists questions with filters', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          items: [{ id: questionId, text: 'What is O(1)?', unit: 2 }],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      );

      const res = await request(app.getHttpServer())
        .get('/question-bank?subjectCode=CS101&unit=2&page=1')
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.items).toHaveLength(1);
      expect(mockQuizClient.send).toHaveBeenCalledWith(
        BANK_PATTERNS.LIST,
        expect.objectContaining({
          subjectCode: 'CS101',
          unit: 2,
          page: 1,
          actor: { userId: teacherUserId, role: Role.TEACHER },
        }),
      );
    });
  });

  describe('GET /question-bank/:id', () => {
    it('returns question by ID', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          id: questionId,
          text: 'What is O(1)?',
        }),
      );

      const res = await request(app.getHttpServer())
        .get(`/question-bank/${questionId}`)
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.id).toBe(questionId);
    });
  });

  describe('PATCH /question-bank/:id', () => {
    it('updates question fields', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          id: questionId,
          text: 'Updated text',
        }),
      );

      const res = await request(app.getHttpServer())
        .patch(`/question-bank/${questionId}`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          text: 'Updated text',
        });

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.text).toBe('Updated text');
    });
  });

  describe('DELETE /question-bank/:id', () => {
    it('deletes question', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      mockQuizClient.send.mockReturnValue(
        of({
          success: true,
          id: questionId,
        }),
      );

      const res = await request(app.getHttpServer())
        .delete(`/question-bank/${questionId}`)
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.success).toBe(true);
    });
  });

  describe('GET /question-bank/subjects', () => {
    it('returns subjects from academic catalog', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      mockAcademicClient.send.mockReturnValue(
        of({
          items: [
            { id: 'sub-1', code: 'CS101', name: 'Data Structures', taughtByMe: true },
            { id: 'sub-2', code: 'CS102', name: 'Algorithms', taughtByMe: false },
          ],
        }),
      );

      const res = await request(app.getHttpServer())
        .get('/question-bank/subjects')
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.items).toHaveLength(2);
      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_CATALOG_PATTERNS.SUBJECTS.LIST,
        expect.objectContaining({
          actor: { userId: teacherUserId, role: Role.TEACHER },
        }),
      );
    });
  });
});
