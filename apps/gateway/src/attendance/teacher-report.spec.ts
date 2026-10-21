import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ACADEMIC_REPORT_PATTERNS,
  ReportType,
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

describe('Gateway Teacher Report Endpoints (A13)', () => {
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

  describe('Authorization Checks', () => {
    it('returns 401 when calling /teacher/reports/lectures without token', async () => {
      await request(app.getHttpServer())
        .get('/teacher/reports/lectures')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when calling /teacher/reports/lectures as STUDENT', async () => {
      const token = await generateAccessToken(studentPayload);
      await request(app.getHttpServer())
        .get('/teacher/reports/lectures')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.FORBIDDEN);
    });

    it('returns 401 when calling /teacher/reports/batches without token', async () => {
      await request(app.getHttpServer())
        .get('/teacher/reports/batches')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when calling /teacher/reports/batches as STUDENT', async () => {
      const token = await generateAccessToken(studentPayload);
      await request(app.getHttpServer())
        .get('/teacher/reports/batches')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.FORBIDDEN);
    });

    it('returns 401 when calling /teacher/reports/shortage without token', async () => {
      await request(app.getHttpServer())
        .get('/teacher/reports/shortage')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when calling /teacher/reports/shortage as STUDENT', async () => {
      const token = await generateAccessToken(studentPayload);
      await request(app.getHttpServer())
        .get('/teacher/reports/shortage')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.FORBIDDEN);
    });

    it('returns 401 when calling /teacher/reports/unmarked without token', async () => {
      await request(app.getHttpServer())
        .get('/teacher/reports/unmarked')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when calling /teacher/reports/unmarked as STUDENT', async () => {
      const token = await generateAccessToken(studentPayload);
      await request(app.getHttpServer())
        .get('/teacher/reports/unmarked')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.FORBIDDEN);
    });

    it('returns 401 when calling /teacher/reports/late-marked without token', async () => {
      await request(app.getHttpServer())
        .get('/teacher/reports/late-marked')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when calling /teacher/reports/late-marked as STUDENT', async () => {
      const token = await generateAccessToken(studentPayload);
      await request(app.getHttpServer())
        .get('/teacher/reports/late-marked')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.FORBIDDEN);
    });

    it('returns 401 when calling /teacher/reports/export without token', async () => {
      await request(app.getHttpServer())
        .get('/teacher/reports/export?reportType=LECTURES')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when calling /teacher/reports/export as STUDENT', async () => {
      const token = await generateAccessToken(studentPayload);
      await request(app.getHttpServer())
        .get('/teacher/reports/export?reportType=LECTURES')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.FORBIDDEN);
    });
  });

  describe('Validation Checks', () => {
    it('returns 400 when startDate is formatted incorrectly', async () => {
      const token = await generateAccessToken(teacherPayload);
      await request(app.getHttpServer())
        .get('/teacher/reports/lectures?startDate=21-10-2026')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 400 when pageSize is above 100', async () => {
      const token = await generateAccessToken(teacherPayload);
      await request(app.getHttpServer())
        .get('/teacher/reports/lectures?pageSize=101')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 400 when export is missing reportType', async () => {
      const token = await generateAccessToken(teacherPayload);
      await request(app.getHttpServer())
        .get('/teacher/reports/export')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 400 when export has invalid reportType', async () => {
      const token = await generateAccessToken(teacherPayload);
      await request(app.getHttpServer())
        .get('/teacher/reports/export?reportType=INVALID_REPORT')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.BAD_REQUEST);
    });
  });

  describe('Successful Report Endpoints', () => {
    it('GET /teacher/reports/lectures delegates to academic service with teacher actor', async () => {
      const token = await generateAccessToken(teacherPayload);
      const mockResult = {
        items: [
          {
            lectureId: 'lec-1',
            lectureDate: '2026-10-20',
            period: 1,
            batchId: 'batch-1',
            batchName: 'ME202',
            subjectCode: 'ME101',
            subjectName: 'Thermodynamics',
            isMarked: true,
            totalStudents: 30,
            presentCount: 28,
            absentCount: 2,
            attendancePercentage: 93.33,
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
      };

      mockAcademicClient.send.mockReturnValue(of(mockResult));

      const res = await request(app.getHttpServer())
        .get('/teacher/reports/lectures?startDate=2026-10-01&endDate=2026-10-20')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_REPORT_PATTERNS.TEACHER_LECTURES,
        expect.objectContaining({
          actor: {
            userId: teacherPayload.userId,
            role: teacherPayload.role,
          },
          startDate: '2026-10-01',
          endDate: '2026-10-20',
        }),
      );
      expect(res.body).toEqual(mockResult);
    });

    it('GET /teacher/reports/batches delegates to academic service', async () => {
      const token = await generateAccessToken(teacherPayload);
      const mockResult = {
        items: [
          {
            batchId: 'batch-1',
            batchName: 'ME202',
            subjectCode: 'ME101',
            subjectName: 'Thermodynamics',
            totalLecturesScheduled: 10,
            totalLecturesConducted: 8,
            avgAttendancePercentage: 88.5,
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
      };

      mockAcademicClient.send.mockReturnValue(of(mockResult));

      const res = await request(app.getHttpServer())
        .get('/teacher/reports/batches')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_REPORT_PATTERNS.TEACHER_BATCHES,
        expect.objectContaining({
          actor: {
            userId: teacherPayload.userId,
            role: teacherPayload.role,
          },
        }),
      );
      expect(res.body).toEqual(mockResult);
    });

    it('GET /teacher/reports/shortage delegates to academic service', async () => {
      const token = await generateAccessToken(teacherPayload);
      const mockResult = {
        items: [
          {
            studentId: 'student-1',
            admissionNumber: 'ZZIMP01',
            name: 'Fake Student One',
            batchId: 'batch-1',
            batchName: 'ME202',
            subjectCode: 'ME101',
            subjectName: 'Thermodynamics',
            totalLectures: 10,
            attendedCount: 6,
            attendancePercentage: 60.0,
            minimumRequiredPercentage: 75.0,
            belowMinimum: true,
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
      };

      mockAcademicClient.send.mockReturnValue(of(mockResult));

      const res = await request(app.getHttpServer())
        .get('/teacher/reports/shortage')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_REPORT_PATTERNS.TEACHER_SHORTAGE,
        expect.objectContaining({
          actor: {
            userId: teacherPayload.userId,
            role: teacherPayload.role,
          },
        }),
      );
      expect(res.body).toEqual(mockResult);
    });

    it('GET /teacher/reports/unmarked delegates to academic service', async () => {
      const token = await generateAccessToken(teacherPayload);
      const mockResult = {
        items: [
          {
            lectureId: 'lec-unmarked-1',
            lectureDate: '2026-10-21',
            period: 2,
            batchId: 'batch-1',
            batchName: 'ME202',
            subjectCode: 'ME101',
            subjectName: 'Thermodynamics',
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
      };

      mockAcademicClient.send.mockReturnValue(of(mockResult));

      const res = await request(app.getHttpServer())
        .get('/teacher/reports/unmarked')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_REPORT_PATTERNS.TEACHER_UNMARKED,
        expect.objectContaining({
          actor: {
            userId: teacherPayload.userId,
            role: teacherPayload.role,
          },
        }),
      );
      expect(res.body).toEqual(mockResult);
    });

    it('GET /teacher/reports/late-marked delegates to academic service', async () => {
      const token = await generateAccessToken(teacherPayload);
      const mockResult = {
        items: [
          {
            lectureId: 'lec-late-1',
            lectureDate: '2026-10-15',
            period: 3,
            batchId: 'batch-1',
            batchName: 'ME202',
            subjectCode: 'ME101',
            subjectName: 'Thermodynamics',
            firstMarkedAt: '2026-10-17T10:00:00.000Z',
            firstMarkedDateIST: '2026-10-17',
            daysLate: 2,
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
      };

      mockAcademicClient.send.mockReturnValue(of(mockResult));

      const res = await request(app.getHttpServer())
        .get('/teacher/reports/late-marked')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_REPORT_PATTERNS.TEACHER_LATE_MARKED,
        expect.objectContaining({
          actor: {
            userId: teacherPayload.userId,
            role: teacherPayload.role,
          },
        }),
      );
      expect(res.body).toEqual(mockResult);
    });

    it('GET /teacher/reports/export returns CSV file with content-type and disposition headers', async () => {
      const token = await generateAccessToken(teacherPayload);
      const mockResult = {
        fileName: 'attendance_shortage_2026-10-21.csv',
        contentType: 'text/csv; charset=utf-8',
        csvContent: 'Admission Number,Student Name,Batch,Subject Code,Subject Name,Total Lectures,Attended,Attendance %\nZZIMP01,\'=SUM(1+2),ME202,ME101,Thermodynamics,10,6,60.00%\n',
        rowCount: 1,
        byteLength: 145,
      };

      mockAcademicClient.send.mockReturnValue(of(mockResult));

      const res = await request(app.getHttpServer())
        .get('/teacher/reports/export?reportType=SHORTAGE')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_REPORT_PATTERNS.EXPORT_CSV,
        expect.objectContaining({
          actor: {
            userId: teacherPayload.userId,
            role: teacherPayload.role,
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
