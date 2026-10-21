import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ACADEMIC_TEACHER_PATTERNS,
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

describe('Gateway Teacher Lectures Endpoints (A10)', () => {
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
        transform: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  async function generateAccessToken(payload: {
    userId: string;
    role: Role;
    scope: TokenScope;
  }): Promise<string> {
    return new jose.SignJWT({
      role: payload.role,
      scope: payload.scope,
    })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setAudience('xconnect')
      .setIssuer('xconnect-auth')
      .setSubject(payload.userId)
      .setExpirationTime('15m')
      .sign(keyPair.privateKey);
  }

  const teacherPayload = {
    userId: '11111111-1111-1111-1111-111111111111',
    role: Role.TEACHER,
    scope: TokenScope.FULL,
  };

  const studentPayload = {
    userId: '33333333-3333-3333-3333-333333333333',
    role: Role.STUDENT,
    scope: TokenScope.FULL,
  };

  describe('GET /teacher/lectures/today', () => {
    it('returns 401 when unauthenticated', async () => {
      await request(app.getHttpServer())
        .get('/teacher/lectures/today')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when called by a STUDENT', async () => {
      const studentToken = await generateAccessToken(studentPayload);
      await request(app.getHttpServer())
        .get('/teacher/lectures/today')
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(HttpStatus.FORBIDDEN);
    });

    it('returns 200 when called by a TEACHER', async () => {
      const teacherToken = await generateAccessToken(teacherPayload);
      mockAcademicClient.send.mockReturnValue(of([{ id: 'lec-1' }]));

      const res = await request(app.getHttpServer())
        .get('/teacher/lectures/today')
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(HttpStatus.OK);

      expect(res.body).toEqual([{ id: 'lec-1' }]);
      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_TEACHER_PATTERNS.LECTURES_TODAY,
        expect.objectContaining({
          actor: {
            userId: teacherPayload.userId,
            role: Role.TEACHER,
          },
        }),
      );
    });
  });

  describe('GET /teacher/lectures/pending', () => {
    it('returns 401 when unauthenticated', async () => {
      await request(app.getHttpServer())
        .get('/teacher/lectures/pending')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when called by a STUDENT', async () => {
      const studentToken = await generateAccessToken(studentPayload);
      await request(app.getHttpServer())
        .get('/teacher/lectures/pending')
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(HttpStatus.FORBIDDEN);
    });

    it('returns 200 when called by a TEACHER', async () => {
      const teacherToken = await generateAccessToken(teacherPayload);
      mockAcademicClient.send.mockReturnValue(of([{ id: 'lec-old' }]));

      const res = await request(app.getHttpServer())
        .get('/teacher/lectures/pending')
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(HttpStatus.OK);

      expect(res.body).toEqual([{ id: 'lec-old' }]);
      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_TEACHER_PATTERNS.LECTURES_PENDING,
        expect.objectContaining({
          actor: {
            userId: teacherPayload.userId,
            role: Role.TEACHER,
          },
        }),
      );
    });
  });

  describe('GET /teacher/lectures/range', () => {
    it('returns 400 when missing query params', async () => {
      const teacherToken = await generateAccessToken(teacherPayload);
      await request(app.getHttpServer())
        .get('/teacher/lectures/range')
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 400 when date format is invalid', async () => {
      const teacherToken = await generateAccessToken(teacherPayload);
      await request(app.getHttpServer())
        .get('/teacher/lectures/range?fromDate=bad-date&toDate=2026-10-21')
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 200 when valid range provided by TEACHER', async () => {
      const teacherToken = await generateAccessToken(teacherPayload);
      mockAcademicClient.send.mockReturnValue(of([]));

      const res = await request(app.getHttpServer())
        .get('/teacher/lectures/range?fromDate=2026-10-01&toDate=2026-10-21')
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(HttpStatus.OK);

      expect(res.body).toEqual([]);
      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_TEACHER_PATTERNS.LECTURES_RANGE,
        expect.objectContaining({
          actor: {
            userId: teacherPayload.userId,
            role: Role.TEACHER,
          },
          fromDate: '2026-10-01',
          toDate: '2026-10-21',
        }),
      );
    });
  });

  describe('GET /teacher/lectures/:lectureId/roster', () => {
    it('returns 400 when lectureId is not a valid UUID', async () => {
      const teacherToken = await generateAccessToken(teacherPayload);
      await request(app.getHttpServer())
        .get('/teacher/lectures/not-a-uuid/roster')
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 200 when called with valid UUID by TEACHER', async () => {
      const teacherToken = await generateAccessToken(teacherPayload);
      const lectureId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44';
      mockAcademicClient.send.mockReturnValue(
        of({
          lecture: { id: lectureId },
          roster: [],
          session: null,
          unassignedStudentsWarningCount: 0,
        }),
      );

      const res = await request(app.getHttpServer())
        .get(`/teacher/lectures/${lectureId}/roster`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(HttpStatus.OK);

      expect(res.body.lecture.id).toBe(lectureId);
      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_TEACHER_PATTERNS.LECTURE_ROSTER,
        expect.objectContaining({
          actor: {
            userId: teacherPayload.userId,
            role: Role.TEACHER,
          },
          lectureId,
        }),
      );
    });
  });
});
