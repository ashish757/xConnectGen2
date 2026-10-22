import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import {
  Role,
  SERVICES,
  TOKEN_AUDIENCE,
  TokenScope,
} from '@xconnect/contracts';
import cookieParser from 'cookie-parser';
import * as jose from 'jose';
import { of } from 'rxjs';
import request from 'supertest';
import { AppModule } from './app.module';

describe('A20 Automated Authorization Matrix Suite (Public Gateway)', () => {
  let app: INestApplication;
  let keyPair: jose.GenerateKeyPairResult;

  beforeAll(async () => {
    keyPair = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
    const spkiPem = await jose.exportSPKI(keyPair.publicKey);
    process.env.JWT_PUBLIC_KEY = Buffer.from(spkiPem, 'utf8').toString('base64');
    process.env.CORS_ORIGINS = 'http://localhost:5173';
    process.env.COOKIE_NAME = 'xc_refresh';
    process.env.THROTTLE_LIMIT = '1000';
  });

  beforeEach(async () => {
    const mockClient = {
      send: jest.fn().mockReturnValue(of({ ok: true, items: [], total: 0 })),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SERVICES.AUTH)
      .useValue(mockClient)
      .overrideProvider(SERVICES.USER)
      .useValue(mockClient)
      .overrideProvider(SERVICES.QUIZ)
      .useValue(mockClient)
      .overrideProvider(SERVICES.ACADEMIC)
      .useValue(mockClient)
      .compile();

    app = moduleRef.createNestApplication(new ExpressAdapter());
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  // Token Generation Matrix
  async function generateMatrixToken(options: {
    role?: Role;
    aud?: string;
    iss?: string;
    expired?: boolean;
    scope?: TokenScope;
  }): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    const exp = options.expired ? now - 3600 : now + 3600;

    return new jose.SignJWT({
      role: options.role ?? Role.STUDENT,
      scope: options.scope ?? TokenScope.FULL,
      mustResetPassword: false,
    })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer(options.iss ?? 'xconnect-auth')
      .setSubject('00000000-0000-0000-0000-000000000001')
      .setAudience(options.aud ?? TOKEN_AUDIENCE.DEFAULT)
      .setIssuedAt(now - 60)
      .setExpirationTime(exp)
      .sign(keyPair.privateKey);
  }

  describe('Public Unauthenticated Routes', () => {
    it('/health is open without token', async () => {
      const res = await request(app.getHttpServer()).get('/health');
      expect([HttpStatus.OK, HttpStatus.SERVICE_UNAVAILABLE]).toContain(res.status);
    });

    it('/auth/forgot-password/request is open without token', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/forgot-password/request')
        .send({ identifier: 'student@example.com' });
      expect(res.status).not.toBe(HttpStatus.UNAUTHORIZED);
    });
  });

  describe('Student-Protected Routes Matrix (/me/* & /student/*)', () => {
    const studentRoutes = [
      '/me/attendance/summary',
      '/me/attendance/calendar?month=2026-10',
      '/me/attendance/records',
      '/me/timetable',
      '/student/quizzes',
    ];

    for (const route of studentRoutes) {
      describe(`Route: ${route}`, () => {
        it('rejects MISSING token with 401', async () => {
          const res = await request(app.getHttpServer()).get(route);
          expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
        });

        it('rejects EXPIRED token with 401', async () => {
          const expiredToken = await generateMatrixToken({
            role: Role.STUDENT,
            expired: true,
          });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${expiredToken}`);
          expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
        });

        it('rejects WRONG AUDIENCE token (admin aud) with 401', async () => {
          const wrongAudToken = await generateMatrixToken({
            role: Role.STUDENT,
            aud: TOKEN_AUDIENCE.ADMIN,
          });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${wrongAudToken}`);
          expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
        });

        it('rejects WRONG ISSUER token with 401', async () => {
          const wrongIssToken = await generateMatrixToken({
            role: Role.STUDENT,
            iss: 'malicious-issuer',
          });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${wrongIssToken}`);
          expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
        });

        it('rejects TEACHER role with 403 Forbidden', async () => {
          const teacherToken = await generateMatrixToken({ role: Role.TEACHER });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${teacherToken}`);
          expect(res.status).toBe(HttpStatus.FORBIDDEN);
        });

        it('rejects SUPER_ADMIN role with 403 Forbidden', async () => {
          const adminToken = await generateMatrixToken({ role: Role.SUPER_ADMIN });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${adminToken}`);
          expect(res.status).toBe(HttpStatus.FORBIDDEN);
        });

        it('ALLOWS STUDENT role with 200 OK', async () => {
          const studentToken = await generateMatrixToken({ role: Role.STUDENT });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${studentToken}`);
          expect(res.status).toBe(HttpStatus.OK);
        });
      });
    }
  });

  describe('Teacher-Protected Routes Matrix (/teacher/*)', () => {
    const teacherRoutes = [
      '/teacher/lectures/today',
      '/teacher/lectures/pending',
      '/teacher/reports/shortage',
      '/teacher/reports/unmarked',
      '/teacher/reports/late-marked',
    ];

    for (const route of teacherRoutes) {
      describe(`Route: ${route}`, () => {
        it('rejects MISSING token with 401', async () => {
          const res = await request(app.getHttpServer()).get(route);
          expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
        });

        it('rejects EXPIRED token with 401', async () => {
          const expiredToken = await generateMatrixToken({
            role: Role.TEACHER,
            expired: true,
          });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${expiredToken}`);
          expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
        });

        it('rejects WRONG AUDIENCE token (admin aud) with 401', async () => {
          const wrongAudToken = await generateMatrixToken({
            role: Role.TEACHER,
            aud: TOKEN_AUDIENCE.ADMIN,
          });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${wrongAudToken}`);
          expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
        });

        it('rejects STUDENT role with 403 Forbidden', async () => {
          const studentToken = await generateMatrixToken({ role: Role.STUDENT });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${studentToken}`);
          expect(res.status).toBe(HttpStatus.FORBIDDEN);
        });

        it('rejects SUPER_ADMIN role with 403 Forbidden', async () => {
          const adminToken = await generateMatrixToken({ role: Role.SUPER_ADMIN });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${adminToken}`);
          expect(res.status).toBe(HttpStatus.FORBIDDEN);
        });

        it('ALLOWS TEACHER role with 200 OK', async () => {
          const teacherToken = await generateMatrixToken({ role: Role.TEACHER });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${teacherToken}`);
          expect(res.status).toBe(HttpStatus.OK);
        });
      });
    }
  });

  describe('Password-Change Scope Guard Matrix', () => {
    it('accepts token with PASSWORD_CHANGE scope on /auth/change-password', async () => {
      const scopeToken = await generateMatrixToken({
        role: Role.STUDENT,
        scope: TokenScope.PASSWORD_CHANGE,
      });

      const res = await request(app.getHttpServer())
        .post('/auth/change-password')
        .set('Authorization', `Bearer ${scopeToken}`)
        .send({ currentPassword: 'old', newPassword: 'newPassword123' });

      // Accepts scope, reaches service/controller validation
      expect(res.status).not.toBe(HttpStatus.FORBIDDEN);
      expect(res.status).not.toBe(HttpStatus.UNAUTHORIZED);
    });

    it('rejects token with PASSWORD_CHANGE scope on full routes like /me/timetable', async () => {
      const scopeToken = await generateMatrixToken({
        role: Role.STUDENT,
        scope: TokenScope.PASSWORD_CHANGE,
      });

      const res = await request(app.getHttpServer())
        .get('/me/timetable')
        .set('Authorization', `Bearer ${scopeToken}`);

      expect(res.status).toBe(HttpStatus.FORBIDDEN);
    });
  });
});
