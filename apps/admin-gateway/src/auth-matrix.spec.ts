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

describe('A20 Automated Authorization Matrix Suite (Admin Gateway)', () => {
  let app: INestApplication;
  let keyPair: jose.GenerateKeyPairResult;

  beforeAll(async () => {
    keyPair = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
    const spkiPem = await jose.exportSPKI(keyPair.publicKey);
    process.env.JWT_PUBLIC_KEY = Buffer.from(spkiPem, 'utf8').toString('base64');
    process.env.ADMIN_CORS_ORIGINS = 'http://localhost:5174';
    process.env.COOKIE_NAME = 'xc_admin_refresh';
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
      role: options.role ?? Role.SUPER_ADMIN,
      scope: options.scope ?? TokenScope.FULL,
      mustResetPassword: false,
    })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer(options.iss ?? 'xconnect-auth')
      .setSubject('00000000-0000-0000-0000-000000000001')
      .setAudience(options.aud ?? TOKEN_AUDIENCE.ADMIN)
      .setIssuedAt(now - 60)
      .setExpirationTime(exp)
      .sign(keyPair.privateKey);
  }

  describe('Public Unauthenticated Routes', () => {
    it('/health is open without token', async () => {
      const res = await request(app.getHttpServer()).get('/health');
      expect([HttpStatus.OK, HttpStatus.SERVICE_UNAVAILABLE]).toContain(res.status);
    });
  });

  describe('Super Admin-Protected Routes Matrix (/admin/*)', () => {
    const adminRoutes = [
      '/admin/departments',
      '/admin/batches',
      '/admin/teachers',
      '/admin/teachers/options',
      '/admin/students',
      '/admin/subjects',
      '/admin/timetables',
      '/admin/lectures',
      '/admin/calendar',
      '/admin/group-subjects',
      '/admin/audit',
      '/admin/security/events',
      '/admin/security/summary',
    ];

    for (const route of adminRoutes) {
      describe(`Route: ${route}`, () => {
        it('rejects MISSING token with 401', async () => {
          const res = await request(app.getHttpServer())
            .get(route)
            .set('X-Requested-With', 'xconnect-admin');
          expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
        });

        it('rejects EXPIRED token with 401', async () => {
          const expiredToken = await generateMatrixToken({
            role: Role.SUPER_ADMIN,
            expired: true,
          });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${expiredToken}`)
            .set('X-Requested-With', 'xconnect-admin');
          expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
        });

        it('rejects WRONG AUDIENCE token (client aud) with 401', async () => {
          const wrongAudToken = await generateMatrixToken({
            role: Role.SUPER_ADMIN,
            aud: TOKEN_AUDIENCE.DEFAULT,
          });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${wrongAudToken}`)
            .set('X-Requested-With', 'xconnect-admin');
          expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
        });

        it('rejects STUDENT role with 403 Forbidden', async () => {
          const studentToken = await generateMatrixToken({ role: Role.STUDENT });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${studentToken}`)
            .set('X-Requested-With', 'xconnect-admin');
          expect(res.status).toBe(HttpStatus.FORBIDDEN);
        });

        it('rejects TEACHER role with 403 Forbidden', async () => {
          const teacherToken = await generateMatrixToken({ role: Role.TEACHER });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${teacherToken}`)
            .set('X-Requested-With', 'xconnect-admin');
          expect(res.status).toBe(HttpStatus.FORBIDDEN);
        });

        it('ALLOWS SUPER_ADMIN role with 200 OK', async () => {
          const adminToken = await generateMatrixToken({ role: Role.SUPER_ADMIN });
          const res = await request(app.getHttpServer())
            .get(route)
            .set('Authorization', `Bearer ${adminToken}`)
            .set('X-Requested-With', 'xconnect-admin');
          expect(res.status).toBe(HttpStatus.OK);
        });
      });
    }
  });
});
