import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ACADEMIC_TEACHER_PATTERNS,
  AttendanceRecordStatus,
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

describe('Gateway Teacher Attendance Endpoints (A11)', () => {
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

  const validLectureId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44';
  const validStudentId = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a55';

  describe('POST /teacher/attendance/:lectureId', () => {
    it('returns 401 when unauthenticated', async () => {
      await request(app.getHttpServer())
        .post(`/teacher/attendance/${validLectureId}`)
        .send({
          records: [{ studentId: validStudentId, status: AttendanceRecordStatus.PRESENT }],
        })
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when called by a STUDENT', async () => {
      const studentToken = await generateAccessToken(studentPayload);
      await request(app.getHttpServer())
        .post(`/teacher/attendance/${validLectureId}`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          records: [{ studentId: validStudentId, status: AttendanceRecordStatus.PRESENT }],
        })
        .expect(HttpStatus.FORBIDDEN);
    });

    it('returns 400 when records array is empty', async () => {
      const teacherToken = await generateAccessToken(teacherPayload);
      await request(app.getHttpServer())
        .post(`/teacher/attendance/${validLectureId}`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ records: [] })
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 201 when called by a TEACHER with valid records', async () => {
      const teacherToken = await generateAccessToken(teacherPayload);
      mockAcademicClient.send.mockReturnValue(
        of({ id: 'sess-1', version: 1, editableUntil: '2026-10-21T18:29:59.999Z' }),
      );

      const res = await request(app.getHttpServer())
        .post(`/teacher/attendance/${validLectureId}`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          records: [{ studentId: validStudentId, status: AttendanceRecordStatus.PRESENT }],
        })
        .expect(HttpStatus.CREATED);

      expect(res.body.id).toBe('sess-1');
      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_TEACHER_PATTERNS.MARK,
        expect.objectContaining({
          actor: {
            userId: teacherPayload.userId,
            role: Role.TEACHER,
          },
          lectureId: validLectureId,
          records: [{ studentId: validStudentId, status: AttendanceRecordStatus.PRESENT }],
        }),
      );
    });
  });

  describe('PUT /teacher/attendance/:lectureId', () => {
    it('returns 401 when unauthenticated', async () => {
      await request(app.getHttpServer())
        .put(`/teacher/attendance/${validLectureId}`)
        .send({
          expectedVersion: 1,
          changes: [{ studentId: validStudentId, status: AttendanceRecordStatus.ABSENT }],
        })
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when called by a STUDENT', async () => {
      const studentToken = await generateAccessToken(studentPayload);
      await request(app.getHttpServer())
        .put(`/teacher/attendance/${validLectureId}`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          expectedVersion: 1,
          changes: [{ studentId: validStudentId, status: AttendanceRecordStatus.ABSENT }],
        })
        .expect(HttpStatus.FORBIDDEN);
    });

    it('returns 400 when expectedVersion is missing', async () => {
      const teacherToken = await generateAccessToken(teacherPayload);
      await request(app.getHttpServer())
        .put(`/teacher/attendance/${validLectureId}`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          changes: [{ studentId: validStudentId, status: AttendanceRecordStatus.ABSENT }],
        })
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 200 when called by a TEACHER with valid changes', async () => {
      const teacherToken = await generateAccessToken(teacherPayload);
      mockAcademicClient.send.mockReturnValue(
        of({ id: 'sess-1', version: 2, editableUntil: '2026-10-21T18:29:59.999Z' }),
      );

      const res = await request(app.getHttpServer())
        .put(`/teacher/attendance/${validLectureId}`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          expectedVersion: 1,
          changes: [{ studentId: validStudentId, status: AttendanceRecordStatus.ABSENT }],
          reason: 'Correction',
        })
        .expect(HttpStatus.OK);

      expect(res.body.version).toBe(2);
      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_TEACHER_PATTERNS.EDIT,
        expect.objectContaining({
          actor: {
            userId: teacherPayload.userId,
            role: Role.TEACHER,
          },
          lectureId: validLectureId,
          expectedVersion: 1,
          changes: [{ studentId: validStudentId, status: AttendanceRecordStatus.ABSENT }],
          reason: 'Correction',
        }),
      );
    });
  });
});
