import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ACADEMIC_STUDENT_PATTERNS,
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

describe('Gateway Student Attendance Endpoints (A12)', () => {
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

  const studentPayload = {
    userId: '33333333-3333-3333-3333-333333333333',
    role: Role.STUDENT,
    scope: TokenScope.FULL,
  };

  const teacherPayload = {
    userId: '11111111-1111-1111-1111-111111111111',
    role: Role.TEACHER,
    scope: TokenScope.FULL,
  };

  describe('Authorization Checks', () => {
    it('returns 401 when calling /me/attendance/summary without token', async () => {
      await request(app.getHttpServer())
        .get('/me/attendance/summary')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when calling /me/attendance/summary as TEACHER', async () => {
      const token = await generateAccessToken(teacherPayload);
      await request(app.getHttpServer())
        .get('/me/attendance/summary')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.FORBIDDEN);
    });

    it('returns 401 when calling /me/attendance/calendar without token', async () => {
      await request(app.getHttpServer())
        .get('/me/attendance/calendar?month=2026-10')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when calling /me/attendance/calendar as TEACHER', async () => {
      const token = await generateAccessToken(teacherPayload);
      await request(app.getHttpServer())
        .get('/me/attendance/calendar?month=2026-10')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.FORBIDDEN);
    });

    it('returns 401 when calling /me/attendance/records without token', async () => {
      await request(app.getHttpServer())
        .get('/me/attendance/records')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when calling /me/attendance/records as TEACHER', async () => {
      const token = await generateAccessToken(teacherPayload);
      await request(app.getHttpServer())
        .get('/me/attendance/records')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.FORBIDDEN);
    });

    it('returns 401 when calling /me/timetable without token', async () => {
      await request(app.getHttpServer())
        .get('/me/timetable')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when calling /me/timetable as TEACHER', async () => {
      const token = await generateAccessToken(teacherPayload);
      await request(app.getHttpServer())
        .get('/me/timetable')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.FORBIDDEN);
    });
  });

  describe('GET /me/attendance/summary', () => {
    it('returns 200 with summary when called by STUDENT', async () => {
      const token = await generateAccessToken(studentPayload);

      mockAcademicClient.send.mockImplementation((pattern) => {
        if (pattern === ACADEMIC_STUDENT_PATTERNS.SUMMARY) {
          return of({
            studentId: studentPayload.userId,
            overallPercentage: 85.0,
            belowMinimum: false,
            minimumRequired: 75.0,
            subjects: [
              {
                subjectCode: 'CS101',
                subjectName: 'Computer Science',
                present: 17,
                absent: 3,
                exempt: 0,
                leave: 0,
                totalCounted: 20,
                percentage: 85.0,
                belowMinimum: false,
              },
            ],
          });
        }
        return of({});
      });

      const res = await request(app.getHttpServer())
        .get('/me/attendance/summary?startDate=2026-10-01&endDate=2026-10-21')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(res.body.studentId).toBe(studentPayload.userId);
      expect(res.body.overallPercentage).toBe(85.0);
      expect(res.body.belowMinimum).toBe(false);
      expect(res.body.subjects).toHaveLength(1);
    });

    it('validates invalid date format and returns 400', async () => {
      const token = await generateAccessToken(studentPayload);
      await request(app.getHttpServer())
        .get('/me/attendance/summary?startDate=bad-date')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.BAD_REQUEST);
    });
  });

  describe('GET /me/attendance/calendar', () => {
    it('returns 400 when month parameter is missing', async () => {
      const token = await generateAccessToken(studentPayload);
      await request(app.getHttpServer())
        .get('/me/attendance/calendar')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 400 when month format is invalid', async () => {
      const token = await generateAccessToken(studentPayload);
      await request(app.getHttpServer())
        .get('/me/attendance/calendar?month=2026-1')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 200 with calendar data when valid month provided', async () => {
      const token = await generateAccessToken(studentPayload);

      mockAcademicClient.send.mockImplementation((pattern) => {
        if (pattern === ACADEMIC_STUDENT_PATTERNS.CALENDAR) {
          return of({
            month: '2026-10',
            days: [
              {
                date: '2026-10-21',
                lectures: [
                  {
                    lectureId: 'lec-1',
                    periodNumber: 1,
                    subjectCode: 'CS101',
                    subjectName: 'Computer Science',
                    status: AttendanceRecordStatus.PRESENT,
                  },
                ],
              },
            ],
          });
        }
        return of({});
      });

      const res = await request(app.getHttpServer())
        .get('/me/attendance/calendar?month=2026-10')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(res.body.month).toBe('2026-10');
      expect(res.body.days).toHaveLength(1);
      expect(res.body.days[0].lectures[0].status).toBe(AttendanceRecordStatus.PRESENT);
    });
  });

  describe('GET /me/attendance/records', () => {
    it('returns 200 with paginated records', async () => {
      const token = await generateAccessToken(studentPayload);

      mockAcademicClient.send.mockImplementation((pattern) => {
        if (pattern === ACADEMIC_STUDENT_PATTERNS.LIST) {
          return of({
            total: 1,
            page: 1,
            pageSize: 20,
            items: [
              {
                lectureId: 'lec-1',
                date: '2026-10-21',
                periodNumber: 1,
                subjectCode: 'CS101',
                subjectName: 'Computer Science',
                teacherName: 'Dr. John Davis',
                status: AttendanceRecordStatus.PRESENT,
              },
            ],
          });
        }
        return of({});
      });

      const res = await request(app.getHttpServer())
        .get('/me/attendance/records?subjectCode=CS101&page=1&pageSize=20')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(res.body.total).toBe(1);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].subjectCode).toBe('CS101');
    });
  });

  describe('GET /me/timetable', () => {
    it('returns 200 with weekly timetable', async () => {
      const token = await generateAccessToken(studentPayload);

      mockAcademicClient.send.mockImplementation((pattern) => {
        if (pattern === ACADEMIC_STUDENT_PATTERNS.TIMETABLE_WEEK) {
          return of({
            weekStart: '2026-10-19',
            lectures: [
              {
                lectureId: 'lec-1',
                date: '2026-10-19',
                periodNumber: 1,
                startsAt: '2026-10-19T09:00:00.000Z',
                endsAt: '2026-10-19T09:50:00.000Z',
                subjectCode: 'CS101',
                subjectName: 'Computer Science',
                teacherName: 'Dr. John Davis',
                kind: 'LECTURE',
                subGroup: null,
                status: 'SCHEDULED',
                cancelReason: null,
                attendanceStatus: AttendanceRecordStatus.PRESENT,
              },
            ],
          });
        }
        return of({});
      });

      const res = await request(app.getHttpServer())
        .get('/me/timetable?weekStart=2026-10-19')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(res.body.weekStart).toBe('2026-10-19');
      expect(res.body.lectures).toHaveLength(1);
      expect(res.body.lectures[0].teacherName).toBe('Dr. John Davis');
      expect(res.body.lectures[0].attendanceStatus).toBe(AttendanceRecordStatus.PRESENT);
    });

    it('returns 400 when weekStart format is invalid', async () => {
      const token = await generateAccessToken(studentPayload);
      await request(app.getHttpServer())
        .get('/me/timetable?weekStart=not-a-date')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.BAD_REQUEST);
    });
  });
});
