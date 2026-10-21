import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ACADEMIC_ADMIN_PATTERNS,
  AttendanceRecordStatus,
  Role,
  SERVICES,
  TOKEN_AUDIENCE,
  TokenScope,
} from '@xconnect/contracts';
import cookieParser from 'cookie-parser';
import * as jose from 'jose';
import { of } from 'rxjs';
import request from 'supertest';
import { AppModule } from '../app.module';

describe('Admin Gateway Attendance Controller Tests (A11)', () => {
  let app: INestApplication;
  let keyPair: jose.GenerateKeyPairResult;
  let mockAcademicClient: { send: jest.Mock };

  const validAdminId = '11111111-1111-4111-8111-111111111111';
  const testLectureId = '22222222-2222-4222-8222-222222222222';
  const testStudentId = '33333333-3333-4333-8333-333333333333';

  beforeAll(async () => {
    keyPair = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
    const spkiPem = await jose.exportSPKI(keyPair.publicKey);
    process.env.JWT_PUBLIC_KEY = Buffer.from(spkiPem, 'utf8').toString('base64');
    process.env.ADMIN_CORS_ORIGINS = 'http://localhost:5174';
    process.env.COOKIE_NAME = 'xc_admin_refresh';
  });

  beforeEach(async () => {
    mockAcademicClient = { send: jest.fn().mockReturnValue(of({ success: true })) };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SERVICES.ACADEMIC)
      .useValue(mockAcademicClient)
      .overrideProvider(SERVICES.USER)
      .useValue({ send: jest.fn().mockReturnValue(of({})) })
      .overrideProvider(SERVICES.AUTH)
      .useValue({ send: jest.fn().mockReturnValue(of({})) })
      .overrideProvider(SERVICES.QUIZ)
      .useValue({ send: jest.fn().mockReturnValue(of({})) })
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

  const signAdminToken = async (
    role: Role = Role.SUPER_ADMIN,
    audience: string = TOKEN_AUDIENCE.ADMIN,
  ) => {
    return await new jose.SignJWT({
      role,
      scope: TokenScope.FULL,
    })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer('xconnect-auth')
      .setAudience(audience)
      .setSubject(validAdminId)
      .setExpirationTime('15m')
      .sign(keyPair.privateKey);
  };

  describe('POST /admin/attendance/:lectureId/mark', () => {
    it('returns 401 when unauthenticated', async () => {
      await request(app.getHttpServer())
        .post(`/admin/attendance/${testLectureId}/mark`)
        .set('X-Requested-With', 'xconnect-admin')
        .send({
          records: [{ studentId: testStudentId, status: AttendanceRecordStatus.PRESENT }],
          reason: 'Manual sync',
        })
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when called with non-admin role', async () => {
      const teacherToken = await signAdminToken(Role.TEACHER);
      await request(app.getHttpServer())
        .post(`/admin/attendance/${testLectureId}/mark`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .send({
          records: [{ studentId: testStudentId, status: AttendanceRecordStatus.PRESENT }],
          reason: 'Manual sync',
        })
        .expect(HttpStatus.FORBIDDEN);
    });

    it('returns 400 when reason is missing', async () => {
      const adminToken = await signAdminToken();
      await request(app.getHttpServer())
        .post(`/admin/attendance/${testLectureId}/mark`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .send({
          records: [{ studentId: testStudentId, status: AttendanceRecordStatus.PRESENT }],
        })
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 201 and forwards to microservice when valid', async () => {
      const adminToken = await signAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: 'sess-1', version: 1 }));

      const res = await request(app.getHttpServer())
        .post(`/admin/attendance/${testLectureId}/mark`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .send({
          records: [{ studentId: testStudentId, status: AttendanceRecordStatus.PRESENT }],
          reason: 'Office manual sync',
        })
        .expect(HttpStatus.CREATED);

      expect(res.body.id).toBe('sess-1');
      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.ATTENDANCE.MARK,
        expect.objectContaining({
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
          lectureId: testLectureId,
          reason: 'Office manual sync',
        }),
      );
    });
  });

  describe('PUT /admin/attendance/:lectureId/edit', () => {
    it('returns 400 when reason is missing', async () => {
      const adminToken = await signAdminToken();
      await request(app.getHttpServer())
        .put(`/admin/attendance/${testLectureId}/edit`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .send({
          expectedVersion: 1,
          changes: [{ studentId: testStudentId, status: AttendanceRecordStatus.EXEMPT }],
        })
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 200 and forwards to microservice when valid', async () => {
      const adminToken = await signAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: 'sess-1', version: 2 }));

      const res = await request(app.getHttpServer())
        .put(`/admin/attendance/${testLectureId}/edit`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .send({
          expectedVersion: 1,
          changes: [{ studentId: testStudentId, status: AttendanceRecordStatus.EXEMPT }],
          reason: 'Sports exemption approved',
        })
        .expect(HttpStatus.OK);

      expect(res.body.version).toBe(2);
      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.ATTENDANCE.EDIT,
        expect.objectContaining({
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
          lectureId: testLectureId,
          expectedVersion: 1,
          reason: 'Sports exemption approved',
        }),
      );
    });
  });

  describe('GET /admin/attendance/:lectureId/history', () => {
    it('returns 400 when lectureId is invalid UUID', async () => {
      const adminToken = await signAdminToken();
      await request(app.getHttpServer())
        .get('/admin/attendance/not-a-uuid/history')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 200 and forwards to microservice with valid UUID', async () => {
      const adminToken = await signAdminToken();
      mockAcademicClient.send.mockReturnValue(of([{ id: 'edit-1' }]));

      const res = await request(app.getHttpServer())
        .get(`/admin/attendance/${testLectureId}/history`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.OK);

      expect(res.body).toEqual([{ id: 'edit-1' }]);
      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.ATTENDANCE.HISTORY,
        expect.objectContaining({
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
          lectureId: testLectureId,
        }),
      );
    });
  });

  describe('GET /admin/attendance/policy & PUT /admin/attendance/policy', () => {
    it('GET /admin/attendance/policy returns 200', async () => {
      const adminToken = await signAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ minimumPercentage: 75 }));

      const res = await request(app.getHttpServer())
        .get('/admin/attendance/policy')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.OK);

      expect(res.body.minimumPercentage).toBe(75);
    });

    it('PUT /admin/attendance/policy validates bounds and returns 400 on invalid input', async () => {
      const adminToken = await signAdminToken();
      await request(app.getHttpServer())
        .put('/admin/attendance/policy')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .send({ minimumPercentage: 150 }) // Invalid!
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('PUT /admin/attendance/policy returns 200 on valid input', async () => {
      const adminToken = await signAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ minimumPercentage: 80 }));

      const res = await request(app.getHttpServer())
        .put('/admin/attendance/policy')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .send({ minimumPercentage: 80 })
        .expect(HttpStatus.OK);

      expect(res.body.minimumPercentage).toBe(80);
    });
  });
});
