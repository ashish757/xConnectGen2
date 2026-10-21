import {
  Controller,
  Get,
  HttpStatus,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { Roles } from '@xconnect/common';
import {
  AUTH_PATTERNS,
  ErrorCode,
  Role,
  SERVICES,
  TokenScope,
} from '@xconnect/contracts';
import cookieParser from 'cookie-parser';
import * as jose from 'jose';
import { ExpressAdapter } from '@nestjs/platform-express';
import { of, throwError } from 'rxjs';
import request from 'supertest';
import { AppModule } from './app.module';

@Controller('test-role-protected')
class TestRolesController {
  @Roles(Role.TEACHER)
  @Get()
  teacherOnly() {
    return { ok: true };
  }
}

describe('Gateway E2E / Integration Tests', () => {
  let app: INestApplication;
  let keyPair: jose.GenerateKeyPairResult;
  let mockAuthClient: { send: jest.Mock };
  let mockUserClient: { send: jest.Mock };
  let mockQuizClient: { send: jest.Mock };
  let mockAcademicClient: { send: jest.Mock };

  beforeAll(async () => {
    // Generate real Ed25519 keypair
    keyPair = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
    const spkiPem = await jose.exportSPKI(keyPair.publicKey);
    const publicKeyB64 = Buffer.from(spkiPem, 'utf8').toString('base64');

    process.env.JWT_PUBLIC_KEY = publicKeyB64;
    process.env.CORS_ORIGINS = 'http://localhost:5173';
    process.env.COOKIE_NAME = 'xc_refresh';
    process.env.THROTTLE_LIMIT = '100';
    process.env.THROTTLE_LOGIN_LIMIT = '3';
    process.env.THROTTLE_FORGOT_LIMIT = '3';
  });

  beforeEach(async () => {
    mockAuthClient = { send: jest.fn() };
    mockUserClient = { send: jest.fn().mockReturnValue(of({ status: 'ok', name: 'user-service' })) };
    mockQuizClient = { send: jest.fn().mockReturnValue(of({ status: 'ok', name: 'quiz-service' })) };
    mockAcademicClient = { send: jest.fn().mockReturnValue(of({ status: 'ok', name: 'academic-service' })) };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestRolesController],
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

  const signAccessToken = async (payload: {
    userId: string;
    role: Role;
    scope: TokenScope | string;
    exp?: string;
  }) => {
    return await new jose.SignJWT({
      role: payload.role,
      scope: payload.scope,
    })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer('xconnect-auth')
      .setAudience('xconnect')
      .setSubject(payload.userId)
      .setExpirationTime(payload.exp || '10m')
      .sign(keyPair.privateKey);
  };

  describe('Health Check', () => {
    it('health endpoint should be public without token', async () => {
      mockAuthClient.send.mockReturnValue(of({ status: 'ok', name: 'auth-service' }));

      const res = await request(app.getHttpServer()).get('/health');
      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.status).toBe('ok');
    });
  });

  describe('POST /auth/login', () => {
    it('login success sets cookie and returns tokens without refresh token in body', async () => {
      mockAuthClient.send.mockReturnValue(
        of({
          accessToken: 'test-access-token',
          accessExpiresAt: '2026-10-20T08:00:00Z',
          refreshToken: 'secret-refresh-token',
          refreshExpiresAt: '2026-10-27T08:00:00Z',
          user: {
            userId: 'student-uuid',
            role: Role.STUDENT,
            mustResetPassword: true,
          },
        }),
      );

      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ identifier: 'STD123', password: 'ValidPassword123!' });

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body).toEqual({
        accessToken: 'test-access-token',
        accessExpiresAt: '2026-10-20T08:00:00Z',
        user: {
          userId: 'student-uuid',
          role: Role.STUDENT,
          mustResetPassword: true,
        },
      });
      // The refresh token must never appear in any response body
      expect(res.body.refreshToken).toBeUndefined();

      // Check cookie
      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      expect(cookies[0]).toContain('xc_refresh=secret-refresh-token');
      expect(cookies[0]).toContain('HttpOnly');
    });

    it('generic 401 on authentication failure', async () => {
      mockAuthClient.send.mockReturnValue(
        throwError(() => ({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Invalid credentials',
        })),
      );

      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ identifier: 'STD123', password: 'WrongPassword!' });

      expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
      expect(res.body).toEqual({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Authentication failed',
      });
    });

    it('validation errors on invalid login payload', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ identifier: '' });

      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
      expect(res.body.code).toBe(ErrorCode.VALIDATION_FAILED);
    });
  });

  describe('POST /auth/refresh', () => {
    it('refresh with valid cookie and CSRF headers rotates cookie and returns tokens', async () => {
      mockAuthClient.send.mockReturnValue(
        of({
          accessToken: 'rotated-access-token',
          accessExpiresAt: '2026-10-20T08:15:00Z',
          refreshToken: 'new-refresh-token',
          refreshExpiresAt: '2026-10-27T08:15:00Z',
          user: {
            userId: 'student-uuid',
            role: Role.STUDENT,
            mustResetPassword: false,
          },
        }),
      );

      const res = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('X-Requested-With', 'xconnect-web')
        .set('Cookie', 'xc_refresh=old-refresh-token');

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.accessToken).toBe('rotated-access-token');
      expect(res.body.refreshToken).toBeUndefined();

      const cookies = res.headers['set-cookie'];
      expect(cookies[0]).toContain('xc_refresh=new-refresh-token');
    });

    it('refresh without cookie returns generic 401', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('X-Requested-With', 'xconnect-web');

      expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
      expect(res.body).toEqual({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Authentication failed',
      });
    });

    it('CSRF rejection for missing Origin header', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('X-Requested-With', 'xconnect-web')
        .set('Cookie', 'xc_refresh=old-refresh-token');

      expect(res.status).toBe(HttpStatus.FORBIDDEN);
      expect(res.body.code).toBe(ErrorCode.FORBIDDEN);
    });

    it('CSRF rejection for wrong Origin header', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Origin', 'http://malicious-site.com')
        .set('X-Requested-With', 'xconnect-web')
        .set('Cookie', 'xc_refresh=old-refresh-token');

      expect(res.status).toBe(HttpStatus.FORBIDDEN);
      expect(res.body.code).toBe(ErrorCode.FORBIDDEN);
    });

    it('CSRF rejection for missing or invalid X-Requested-With header', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', 'xc_refresh=old-refresh-token');

      expect(res.status).toBe(HttpStatus.FORBIDDEN);
      expect(res.body.code).toBe(ErrorCode.FORBIDDEN);
    });
  });

  describe('POST /auth/logout', () => {
    it('logout always returns 204 and clears cookie', async () => {
      mockAuthClient.send.mockReturnValue(of(undefined));

      const res = await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Origin', 'http://localhost:5173')
        .set('X-Requested-With', 'xconnect-web')
        .set('Cookie', 'xc_refresh=token-to-revoke');

      expect(res.status).toBe(HttpStatus.NO_CONTENT);
      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      expect(cookies[0]).toContain('xc_refresh=;');
    });

    it('logout returns 204 even without cookie', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Origin', 'http://localhost:5173')
        .set('X-Requested-With', 'xconnect-web');

      expect(res.status).toBe(HttpStatus.NO_CONTENT);
    });
  });

  describe('Password Change & ScopeGuard', () => {
    it('change-password with password-change scope allowed and blocked on GET /auth/me', async () => {
      const resetToken = await signAccessToken({
        userId: 'user-must-reset',
        role: Role.STUDENT,
        scope: TokenScope.PASSWORD_CHANGE,
      });

      // 1. GET /auth/me with password-change token is blocked by ScopeGuard (403)
      const meRes = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${resetToken}`);

      expect(meRes.status).toBe(HttpStatus.FORBIDDEN);
      expect(meRes.body.code).toBe(ErrorCode.FORBIDDEN);

      // 2. POST /auth/change-password with password-change token is allowed (@AllowPasswordChangeScope)
      mockAuthClient.send.mockReturnValue(
        of({ userId: 'user-must-reset', mustResetPassword: false }),
      );

      const changeRes = await request(app.getHttpServer())
        .post('/auth/change-password')
        .set('Authorization', `Bearer ${resetToken}`)
        .send({
          currentPassword: 'OldTempPassword1!',
          newPassword: 'BrandNewSecurePassword123!',
        });

      expect(changeRes.status).toBe(HttpStatus.NO_CONTENT);
      const cookies = changeRes.headers['set-cookie'];
      expect(cookies[0]).toContain('xc_refresh=;');

      // Verify userId was sent from token, never body
      expect(mockAuthClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.PASSWORD.CHANGE,
        expect.objectContaining({
          userId: 'user-must-reset',
          currentPassword: 'OldTempPassword1!',
          newPassword: 'BrandNewSecurePassword123!',
        }),
      );
    });
  });

  describe('Guards & Token Verification', () => {
    it('route without token returns 401', async () => {
      const res = await request(app.getHttpServer()).get('/auth/me');
      expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
      expect(res.body).toEqual({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Authentication failed',
      });
    });

    it('GET /auth/me returns userId, role, scope with valid full-scope token', async () => {
      const token = await signAccessToken({
        userId: 'student-valid-id',
        role: Role.STUDENT,
        scope: TokenScope.FULL,
      });

      const res = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body).toEqual({
        userId: 'student-valid-id',
        role: Role.STUDENT,
        scope: TokenScope.FULL,
      });
    });

    it('role guard returns 403 on role mismatch', async () => {
      const studentToken = await signAccessToken({
        userId: 'student-id',
        role: Role.STUDENT,
        scope: TokenScope.FULL,
      });

      const res = await request(app.getHttpServer())
        .get('/test-role-protected')
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(HttpStatus.FORBIDDEN);
      expect(res.body.code).toBe(ErrorCode.FORBIDDEN);
    });
  });

  describe('POST /auth/forgot-password', () => {
    it('returns generic 202 on success', async () => {
      mockAuthClient.send.mockReturnValue(of(undefined));

      const res = await request(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ identifier: 'student@example.com' });

      expect(res.status).toBe(HttpStatus.ACCEPTED);
      expect(res.body).toEqual({
        message:
          'If the account exists, a code has been sent to the registered email',
      });
      expect(mockAuthClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.PASSWORD.FORGOT.REQUEST,
        {
          identifier: 'student@example.com',
          allowedRoles: [Role.STUDENT, Role.TEACHER],
        },
      );
    });

    it('returns validation error 400 on empty identifier', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ identifier: '' });

      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
      expect(res.body.code).toBe(ErrorCode.VALIDATION_FAILED);
    });

    it('returns 429 when rate limit is exceeded', async () => {
      mockAuthClient.send.mockReturnValue(of(undefined));

      // Limit is 3 per minute
      await request(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ identifier: 'user1@example.com' });
      await request(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ identifier: 'user2@example.com' });
      await request(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ identifier: 'user3@example.com' });

      const res = await request(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ identifier: 'user4@example.com' });

      expect(res.status).toBe(HttpStatus.TOO_MANY_REQUESTS);
      expect(res.body.code).toBe('TOO_MANY_REQUESTS');
    });
  });

  describe('POST /auth/reset-password', () => {
    it('returns 204 on success and clears refresh cookie', async () => {
      mockAuthClient.send.mockReturnValue(of(undefined));

      const res = await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({
          identifier: 'student@example.com',
          otp: '123456',
          newPassword: 'BrandNewSecurePassword123!',
        });

      expect(res.status).toBe(HttpStatus.NO_CONTENT);
      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      expect(cookies[0]).toContain('xc_refresh=;');
      expect(mockAuthClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.PASSWORD.FORGOT.RESET,
        {
          identifier: 'student@example.com',
          otp: '123456',
          newPassword: 'BrandNewSecurePassword123!',
          allowedRoles: [Role.STUDENT, Role.TEACHER],
        },
      );
    });

    it('returns generic 400 on INVALID_OR_EXPIRED_CODE failure', async () => {
      mockAuthClient.send.mockReturnValue(
        throwError(() => ({
          code: ErrorCode.INVALID_OR_EXPIRED_CODE,
          message: 'Invalid or expired code',
        })),
      );

      const res = await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({
          identifier: 'student@example.com',
          otp: '123456',
          newPassword: 'BrandNewSecurePassword123!',
        });

      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
      expect(res.body).toEqual({
        code: ErrorCode.INVALID_OR_EXPIRED_CODE,
        message: 'Invalid or expired code',
      });
    });

    it('returns validation error 400 when otp is not 6 digits', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({
          identifier: 'student@example.com',
          otp: '12345',
          newPassword: 'BrandNewSecurePassword123!',
        });

      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
      expect(res.body.code).toBe(ErrorCode.VALIDATION_FAILED);
    });

    it('returns validation error 400 when newPassword is too short', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({
          identifier: 'student@example.com',
          otp: '123456',
          newPassword: 'short',
        });

      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
      expect(res.body.code).toBe(ErrorCode.VALIDATION_FAILED);
    });
  });

  describe('Rate Limiting', () => {
    it('rate limit on login returns 429 when threshold exceeded', async () => {
      mockAuthClient.send.mockReturnValue(
        throwError(() => ({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Invalid credentials',
        })),
      );

      // We configured THROTTLE_LOGIN_LIMIT=3
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ identifier: 'STD1', password: 'pass' });
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ identifier: 'STD1', password: 'pass' });
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ identifier: 'STD1', password: 'pass' });

      // 4th request must be throttled
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ identifier: 'STD1', password: 'pass' });

      expect(res.status).toBe(HttpStatus.TOO_MANY_REQUESTS);
      expect(res.body.code).toBe('TOO_MANY_REQUESTS');
    });
  });
});
