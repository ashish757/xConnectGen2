import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ACADEMIC_REPORT_PATTERNS,
  ReportType,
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

describe('Admin Gateway Report Controller Tests (A13)', () => {
  let app: INestApplication;
  let keyPair: jose.GenerateKeyPairResult;
  let mockAcademicClient: { send: jest.Mock };

  const validAdminId = '11111111-1111-4111-8111-111111111111';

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

  describe('Authorization Checks', () => {
    it('returns 401 when calling /admin/reports/overview unauthenticated', async () => {
      await request(app.getHttpServer())
        .get('/admin/reports/overview')
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when calling /admin/reports/overview with TEACHER role', async () => {
      const teacherToken = await signAdminToken(Role.TEACHER);
      await request(app.getHttpServer())
        .get('/admin/reports/overview')
        .set('Authorization', `Bearer ${teacherToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.FORBIDDEN);
    });

    it('returns 401 when calling /admin/reports/lectures unauthenticated', async () => {
      await request(app.getHttpServer())
        .get('/admin/reports/lectures')
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when calling /admin/reports/lectures with STUDENT role', async () => {
      const studentToken = await signAdminToken(Role.STUDENT);
      await request(app.getHttpServer())
        .get('/admin/reports/lectures')
        .set('Authorization', `Bearer ${studentToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.FORBIDDEN);
    });

    it('returns 401 when calling /admin/reports/batches unauthenticated', async () => {
      await request(app.getHttpServer())
        .get('/admin/reports/batches')
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 401 when calling /admin/reports/shortage unauthenticated', async () => {
      await request(app.getHttpServer())
        .get('/admin/reports/shortage')
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 401 when calling /admin/reports/unmarked unauthenticated', async () => {
      await request(app.getHttpServer())
        .get('/admin/reports/unmarked')
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 401 when calling /admin/reports/late-marked unauthenticated', async () => {
      await request(app.getHttpServer())
        .get('/admin/reports/late-marked')
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 401 when calling /admin/reports/export unauthenticated', async () => {
      await request(app.getHttpServer())
        .get('/admin/reports/export?reportType=SHORTAGE')
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.UNAUTHORIZED);
    });
  });

  describe('Validation Checks', () => {
    it('returns 400 when startDate is formatted incorrectly', async () => {
      const adminToken = await signAdminToken();
      await request(app.getHttpServer())
        .get('/admin/reports/overview?startDate=2026/10/01')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 400 when pageSize is above 100', async () => {
      const adminToken = await signAdminToken();
      await request(app.getHttpServer())
        .get('/admin/reports/lectures?pageSize=105')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 400 when export is missing reportType', async () => {
      const adminToken = await signAdminToken();
      await request(app.getHttpServer())
        .get('/admin/reports/export')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 400 when export has invalid reportType', async () => {
      const adminToken = await signAdminToken();
      await request(app.getHttpServer())
        .get('/admin/reports/export?reportType=NOT_A_REPORT')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.BAD_REQUEST);
    });
  });

  describe('Report Delegation Endpoints', () => {
    it('GET /admin/reports/overview forwards to ACADEMIC_REPORT_PATTERNS.ADMIN_OVERVIEW', async () => {
      const adminToken = await signAdminToken();
      const mockOverview = {
        totalBatches: 12,
        totalTeachers: 45,
        totalLecturesScheduled: 350,
        totalLecturesConducted: 320,
        unmarkedLecturesCount: 30,
        lateMarkedLecturesCount: 8,
        overallAttendancePercentage: 84.5,
        studentsBelowShortageCount: 14,
      };
      mockAcademicClient.send.mockReturnValue(of(mockOverview));

      const res = await request(app.getHttpServer())
        .get('/admin/reports/overview?startDate=2026-10-01&endDate=2026-10-21')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_REPORT_PATTERNS.ADMIN_OVERVIEW,
        expect.objectContaining({
          actor: {
            userId: validAdminId,
            role: Role.SUPER_ADMIN,
          },
          startDate: '2026-10-01',
          endDate: '2026-10-21',
        }),
      );
      expect(res.body).toEqual(mockOverview);
    });

    it('GET /admin/reports/lectures forwards to ACADEMIC_REPORT_PATTERNS.ADMIN_LECTURES', async () => {
      const adminToken = await signAdminToken();
      const mockLectures = {
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      };
      mockAcademicClient.send.mockReturnValue(of(mockLectures));

      const res = await request(app.getHttpServer())
        .get('/admin/reports/lectures?batchId=batch-1')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_REPORT_PATTERNS.ADMIN_LECTURES,
        expect.objectContaining({
          actor: {
            userId: validAdminId,
            role: Role.SUPER_ADMIN,
          },
          batchId: 'batch-1',
        }),
      );
      expect(res.body).toEqual(mockLectures);
    });

    it('GET /admin/reports/batches forwards to ACADEMIC_REPORT_PATTERNS.ADMIN_BATCHES', async () => {
      const adminToken = await signAdminToken();
      const mockBatches = {
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      };
      mockAcademicClient.send.mockReturnValue(of(mockBatches));

      const res = await request(app.getHttpServer())
        .get('/admin/reports/batches')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_REPORT_PATTERNS.ADMIN_BATCHES,
        expect.objectContaining({
          actor: {
            userId: validAdminId,
            role: Role.SUPER_ADMIN,
          },
        }),
      );
      expect(res.body).toEqual(mockBatches);
    });

    it('GET /admin/reports/shortage forwards to ACADEMIC_REPORT_PATTERNS.ADMIN_SHORTAGE', async () => {
      const adminToken = await signAdminToken();
      const mockShortage = {
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      };
      mockAcademicClient.send.mockReturnValue(of(mockShortage));

      const res = await request(app.getHttpServer())
        .get('/admin/reports/shortage')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_REPORT_PATTERNS.ADMIN_SHORTAGE,
        expect.objectContaining({
          actor: {
            userId: validAdminId,
            role: Role.SUPER_ADMIN,
          },
        }),
      );
      expect(res.body).toEqual(mockShortage);
    });

    it('GET /admin/reports/unmarked forwards to ACADEMIC_REPORT_PATTERNS.ADMIN_UNMARKED', async () => {
      const adminToken = await signAdminToken();
      const mockUnmarked = {
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      };
      mockAcademicClient.send.mockReturnValue(of(mockUnmarked));

      const res = await request(app.getHttpServer())
        .get('/admin/reports/unmarked')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_REPORT_PATTERNS.ADMIN_UNMARKED,
        expect.objectContaining({
          actor: {
            userId: validAdminId,
            role: Role.SUPER_ADMIN,
          },
        }),
      );
      expect(res.body).toEqual(mockUnmarked);
    });

    it('GET /admin/reports/late-marked forwards to ACADEMIC_REPORT_PATTERNS.ADMIN_LATE_MARKED', async () => {
      const adminToken = await signAdminToken();
      const mockLate = {
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      };
      mockAcademicClient.send.mockReturnValue(of(mockLate));

      const res = await request(app.getHttpServer())
        .get('/admin/reports/late-marked')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_REPORT_PATTERNS.ADMIN_LATE_MARKED,
        expect.objectContaining({
          actor: {
            userId: validAdminId,
            role: Role.SUPER_ADMIN,
          },
        }),
      );
      expect(res.body).toEqual(mockLate);
    });

    it('GET /admin/reports/export returns CSV content with download headers', async () => {
      const adminToken = await signAdminToken();
      const mockResult = {
        fileName: 'attendance_shortage_2026-10-21.csv',
        contentType: 'text/csv; charset=utf-8',
        csvContent: 'Metric,Value\nTotal Batches,12\nTotal Teachers,45\n',
        rowCount: 2,
        byteLength: 48,
      };
      mockAcademicClient.send.mockReturnValue(of(mockResult));

      const res = await request(app.getHttpServer())
        .get('/admin/reports/export?reportType=SHORTAGE')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Requested-With', 'xconnect-admin')
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_REPORT_PATTERNS.EXPORT_CSV,
        expect.objectContaining({
          actor: {
            userId: validAdminId,
            role: Role.SUPER_ADMIN,
          },
          reportType: ReportType.SHORTAGE,
        }),
      );
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toBe(
        'attachment; filename="attendance_shortage_2026-10-21.csv"',
      );
      expect(res.text).toBe(mockResult.csvContent);
    });
  });
});
