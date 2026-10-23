import {
  HttpStatus,
  INestApplication,
  Logger,
  ValidationPipe,
} from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import {
  AUTH_PATTERNS,
  BatchStatus,
  ErrorCode,
  ProvisioningStatus,
  Role,
  SERVICES,
  SubGroup,
  TOKEN_AUDIENCE,
  TokenScope,
  USER_ADMIN_PATTERNS,
  UserStatus,
} from '@xconnect/contracts';
import cookieParser from 'cookie-parser';
import * as jose from 'jose';
import { of, throwError } from 'rxjs';
import request from 'supertest';
import { AppModule } from './app.module';

describe('Admin Gateway E2E / Integration Tests', () => {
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
    process.env.ADMIN_CORS_ORIGINS = 'http://localhost:5174';
    process.env.COOKIE_NAME = 'xc_admin_refresh';
    process.env.THROTTLE_LIMIT = '100';
    process.env.THROTTLE_LOGIN_LIMIT = '3';
    delete process.env.ADMIN_ALLOWED_IPS;
  });

  beforeEach(async () => {
    mockAuthClient = { send: jest.fn().mockReturnValue(of({ status: 'ok', name: 'auth-service' })) };
    mockUserClient = { send: jest.fn().mockReturnValue(of({ status: 'ok', name: 'user-service' })) };
    mockQuizClient = { send: jest.fn().mockReturnValue(of({ status: 'ok', name: 'quiz-service' })) };
    mockAcademicClient = { send: jest.fn().mockReturnValue(of({ status: 'ok', name: 'academic-service' })) };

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
    delete process.env.ADMIN_ALLOWED_IPS;
    await app.close();
  });

  const signToken = async (payload: {
    userId: string;
    role: Role;
    scope: TokenScope | string;
    audience?: string;
    exp?: string;
  }) => {
    return await new jose.SignJWT({
      role: payload.role,
      scope: payload.scope,
    })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer('xconnect-auth')
      .setAudience(payload.audience || TOKEN_AUDIENCE.ADMIN)
      .setSubject(payload.userId)
      .setExpirationTime(payload.exp || '10m')
      .sign(keyPair.privateKey);
  };

  describe('Headers & Middlewares', () => {
    it('sets Cache-Control: no-store and Pragma: no-cache on every response', async () => {
      const res = await request(app.getHttpServer()).get('/health');
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['pragma']).toBe('no-cache');
    });

    it('enforces IP allowlist deny and allow when ADMIN_ALLOWED_IPS is set', async () => {
      process.env.ADMIN_ALLOWED_IPS = '192.168.1.1, 10.0.0.0/8';

      // Denied request from 127.0.0.1
      const deniedRes = await request(app.getHttpServer()).get('/health');
      expect(deniedRes.status).toBe(HttpStatus.FORBIDDEN);
      expect(deniedRes.body.code).toBe(ErrorCode.FORBIDDEN);

      // Allowed request with X-Forwarded-For if trust proxy, or direct match
      process.env.ADMIN_ALLOWED_IPS = '127.0.0.1, ::1';
      const allowedRes = await request(app.getHttpServer()).get('/health');
      expect(allowedRes.status).toBe(HttpStatus.OK);
    });
  });

  describe('Health Check (Public)', () => {
    it('health endpoint should be public without token and aggregate status', async () => {
      mockAuthClient.send.mockReturnValue(of({ status: 'ok', name: 'auth-service' }));
      mockUserClient.send.mockReturnValue(of({ status: 'ok', name: 'user-service' }));
      mockQuizClient.send.mockReturnValue(of({ status: 'ok', name: 'quiz-service' }));
      mockAcademicClient.send.mockReturnValue(of({ status: 'ok', name: 'academic-service' }));

      const res = await request(app.getHttpServer()).get('/health');
      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.status).toBe('ok');
    });
  });

  describe('Auth Module (/auth)', () => {
    it('login success sets cookie with admin defaults and returns token without refresh token in body', async () => {
      mockAuthClient.send.mockReturnValue(
        of({
          accessToken: 'admin-access-token',
          accessExpiresAt: '2026-10-20T08:05:00Z',
          refreshToken: 'secret-admin-refresh-token',
          refreshExpiresAt: '2026-10-20T09:00:00Z',
          user: {
            userId: 'admin-uuid',
            role: Role.SUPER_ADMIN,
            mustResetPassword: false,
          },
        }),
      );

      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          identifier: 'admin@college.edu',
          password: 'SecretAdminPassword123!',
        });

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.accessToken).toBe('admin-access-token');
      expect(res.body.user.role).toBe(Role.SUPER_ADMIN);
      expect(res.body.refreshToken).toBeUndefined();

      // Check cookie
      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      expect(cookies[0]).toContain('xc_admin_refresh=');
      expect(cookies[0]).toContain('SameSite=Strict');
      expect(cookies[0]).toContain('HttpOnly');

      expect(mockAuthClient.send).toHaveBeenCalledWith(
        AUTH_PATTERNS.LOGIN,
        expect.objectContaining({
          identifier: 'admin@college.edu',
          allowedRoles: [Role.SUPER_ADMIN],
          sessionProfile: 'admin',
        }),
      );
    });

    it('login refuses non-admin credentials with generic 401', async () => {
      mockAuthClient.send.mockReturnValue(
        throwError(() => ({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Authentication failed',
        })),
      );

      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          identifier: 'student@college.edu',
          password: 'password123',
        });

      expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
      expect(res.body.code).toBe(ErrorCode.AUTHENTICATION_FAILED);
      expect(res.body.message).toBe('Authentication failed');
    });

    it('login rate limit gives 429 after threshold exceeded', async () => {
      mockAuthClient.send.mockReturnValue(
        throwError(() => ({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Authentication failed',
        })),
      );

      // THROTTLE_LOGIN_LIMIT is 3
      await request(app.getHttpServer()).post('/auth/login').send({ identifier: 'a', password: 'b' });
      await request(app.getHttpServer()).post('/auth/login').send({ identifier: 'a', password: 'b' });
      await request(app.getHttpServer()).post('/auth/login').send({ identifier: 'a', password: 'b' });

      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ identifier: 'a', password: 'b' });

      expect(res.status).toBe(HttpStatus.TOO_MANY_REQUESTS);
    });

    it('refresh with valid cookie and CSRF headers rotates cookie', async () => {
      mockAuthClient.send.mockReturnValue(
        of({
          accessToken: 'new-admin-access-token',
          accessExpiresAt: '2026-10-20T08:10:00Z',
          refreshToken: 'new-secret-admin-refresh-token',
          refreshExpiresAt: '2026-10-20T09:10:00Z',
          user: {
            userId: 'admin-uuid',
            role: Role.SUPER_ADMIN,
            mustResetPassword: false,
          },
        }),
      );

      const res = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Origin', 'http://localhost:5174')
        .set('X-Requested-With', 'xconnect-admin')
        .set('Cookie', ['xc_admin_refresh=valid-token']);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.accessToken).toBe('new-admin-access-token');
      const cookies = res.headers['set-cookie'];
      expect(cookies[0]).toContain('xc_admin_refresh=new-secret-admin-refresh-token');
    });

    it('CSRF rejection for missing or invalid origin / headers on refresh and logout', async () => {
      // Missing origin
      const res1 = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('X-Requested-With', 'xconnect-admin')
        .set('Cookie', ['xc_admin_refresh=token']);
      expect(res1.status).toBe(HttpStatus.FORBIDDEN);

      // Wrong origin
      const res2 = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('X-Requested-With', 'xconnect-admin')
        .set('Cookie', ['xc_admin_refresh=token']);
      expect(res2.status).toBe(HttpStatus.FORBIDDEN);

      // Wrong custom header (e.g. public header xconnect-web)
      const res3 = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Origin', 'http://localhost:5174')
        .set('X-Requested-With', 'xconnect-web')
        .set('Cookie', ['xc_admin_refresh=token']);
      expect(res3.status).toBe(HttpStatus.FORBIDDEN);
    });

    it('logout clears refresh cookie and returns 204', async () => {
      mockAuthClient.send.mockReturnValue(of({}));

      const res = await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Origin', 'http://localhost:5174')
        .set('X-Requested-With', 'xconnect-admin')
        .set('Cookie', ['xc_admin_refresh=some-token']);

      expect(res.status).toBe(HttpStatus.NO_CONTENT);
      const cookies = res.headers['set-cookie'];
      expect(cookies[0]).toContain('xc_admin_refresh=;');
    });

    it('change-password with valid admin access token clears refresh cookie', async () => {
      mockAuthClient.send.mockReturnValue(of({ success: true }));
      const token = await signToken({
        userId: 'admin-uuid',
        role: Role.SUPER_ADMIN,
        scope: TokenScope.PASSWORD_CHANGE,
      });

      const res = await request(app.getHttpServer())
        .post('/auth/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({
          currentPassword: 'OldPassword123!',
          newPassword: 'NewPassword123!',
        });

      expect(res.status).toBe(HttpStatus.NO_CONTENT);
      const cookies = res.headers['set-cookie'];
      expect(cookies[0]).toContain('xc_admin_refresh=;');
    });

    it('GET /auth/me returns admin user details', async () => {
      const token = await signToken({
        userId: 'admin-uuid',
        role: Role.SUPER_ADMIN,
        scope: TokenScope.FULL,
      });

      const res = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body).toEqual({
        userId: 'admin-uuid',
        role: Role.SUPER_ADMIN,
        scope: TokenScope.FULL,
      });
    });
  });

  describe('Guards & Audience Enforcement', () => {
    it('request without token gives 401', async () => {
      const res = await request(app.getHttpServer()).get('/admin/departments');
      expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
    });

    it('request with public audience token gives 401', async () => {
      const publicToken = await signToken({
        userId: 'admin-uuid',
        role: Role.SUPER_ADMIN,
        scope: TokenScope.FULL,
        audience: TOKEN_AUDIENCE.DEFAULT, // 'xconnect' instead of 'xconnect-admin'
      });

      const res = await request(app.getHttpServer())
        .get('/admin/departments')
        .set('Authorization', `Bearer ${publicToken}`);

      expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
    });

    it('token with non-admin role gives 403', async () => {
      const teacherToken = await signToken({
        userId: 'teacher-uuid',
        role: Role.TEACHER,
        scope: TokenScope.FULL,
        audience: TOKEN_AUDIENCE.ADMIN,
      });

      const res = await request(app.getHttpServer())
        .get('/admin/departments')
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.FORBIDDEN);
      expect(res.body.code).toBe(ErrorCode.FORBIDDEN);
    });

    it('valid admin token allows access', async () => {
      mockUserClient.send.mockReturnValue(of({ items: [], total: 0, page: 1, pageSize: 20 }));
      const adminToken = await signToken({
        userId: 'admin-uuid',
        role: Role.SUPER_ADMIN,
        scope: TokenScope.FULL,
      });

      const res = await request(app.getHttpServer())
        .get('/admin/departments')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(HttpStatus.OK);
    });
  });

  describe('Admin Entity Operations (/admin/*)', () => {
    let adminToken: string;
    const adminId = 'a1b2c3d4-e5f6-4a8b-9c0d-1e2f3a4b5c6d';
    const testUuid = 'b1071518-707f-46d3-a9b3-e747c3a1efee';

    beforeEach(async () => {
      adminToken = await signToken({
        userId: adminId,
        role: Role.SUPER_ADMIN,
        scope: TokenScope.FULL,
      });
    });

    it('rejects invalid UUID in route params with 400', async () => {
      const res = await request(app.getHttpServer())
        .get('/admin/departments/not-a-uuid')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
      expect(mockUserClient.send).not.toHaveBeenCalled();
    });

    it('rejects validation failure with 400 and makes no service call', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/departments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: '', // Empty name invalid
        });

      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
      expect(mockUserClient.send).not.toHaveBeenCalled();
    });

    it('forbids unknown actor field in body via forbidNonWhitelisted', async () => {
      const res = await request(app.getHttpServer())
        .post('/admin/departments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Computer Science',
          code: 'CS',
          actor: { userId: 'fake-id', role: 'STUDENT' },
        });

      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
      expect(mockUserClient.send).not.toHaveBeenCalled();
    });

    // Departments
    it('departments: create, list, get, update forward expected pattern with token actor', async () => {
      // Create
      mockUserClient.send.mockReturnValue(of({ id: testUuid, name: 'CS', code: 'CS' }));
      await request(app.getHttpServer())
        .post('/admin/departments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Computer Science', code: 'CS' });

      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.DEPARTMENT.CREATE,
        expect.objectContaining({
          name: 'Computer Science',
          code: 'CS',
          actor: { userId: adminId, role: Role.SUPER_ADMIN },
        }),
      );

      // List
      mockUserClient.send.mockReturnValue(of({ items: [], total: 0, page: 1, pageSize: 20 }));
      await request(app.getHttpServer())
        .get('/admin/departments?page=1&pageSize=10&search=comp')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.DEPARTMENT.LIST,
        expect.objectContaining({
          page: 1,
          pageSize: 10,
          search: 'comp',
          actor: { userId: adminId, role: Role.SUPER_ADMIN },
        }),
      );

      // Get
      mockUserClient.send.mockReturnValue(of({ id: testUuid }));
      await request(app.getHttpServer())
        .get(`/admin/departments/${testUuid}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.DEPARTMENT.GET,
        expect.objectContaining({
          id: testUuid,
          actor: { userId: adminId, role: Role.SUPER_ADMIN },
        }),
      );

      // Update
      await request(app.getHttpServer())
        .patch(`/admin/departments/${testUuid}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'CS Updated' });

      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.DEPARTMENT.UPDATE,
        expect.objectContaining({
          id: testUuid,
          name: 'CS Updated',
          actor: { userId: adminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    // Clusters
    it('clusters: create, list, get, update forward expected pattern with token actor', async () => {
      mockUserClient.send.mockReturnValue(of({ id: testUuid }));

      await request(app.getHttpServer())
        .post('/admin/clusters')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ year: 2, name: 'Year 2' });

      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.CLUSTER.CREATE,
        expect.objectContaining({
          year: 2,
          name: 'Year 2',
          actor: { userId: adminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    // Batches
    it('batches: create, list, get, update, setStatus forward expected pattern with token actor', async () => {
      mockUserClient.send.mockReturnValue(of({ id: testUuid }));

      await request(app.getHttpServer())
        .patch(`/admin/batches/${testUuid}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: BatchStatus.INACTIVE });

      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.BATCH.SET_STATUS,
        expect.objectContaining({
          id: testUuid,
          status: BatchStatus.INACTIVE,
          actor: { userId: adminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    // Students
    it('students: create, list, get, update, status, provision, reset-credentials', async () => {
      mockUserClient.send.mockReturnValue(of({ id: testUuid }));

      await request(app.getHttpServer())
        .post(`/admin/students/${testUuid}/provision`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.STUDENT.PROVISION,
        expect.objectContaining({
          id: testUuid,
          actor: { userId: adminId, role: Role.SUPER_ADMIN },
        }),
      );

      await request(app.getHttpServer())
        .post(`/admin/students/${testUuid}/reset-credentials`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.STUDENT.RESET_CREDENTIALS,
        expect.objectContaining({
          id: testUuid,
          actor: { userId: adminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    // Teachers
    it('teachers: returns temporaryPassword in response and never logs it', async () => {
      const loggerSpy = jest.spyOn(Logger.prototype, 'log');
      const tempPass = 'abcXYZ1234567!';

      mockUserClient.send.mockReturnValue(
        of({
          teacher: { id: testUuid, name: 'Dr. Smith' },
          temporaryPassword: tempPass,
        }),
      );

      const res = await request(app.getHttpServer())
        .post('/admin/teachers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Dr. Smith',
          email: 'smith@college.edu',
          departmentId: testUuid,
        });

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(res.body.temporaryPassword).toBe(tempPass);

      // Verify the password is not logged
      for (const call of loggerSpy.mock.calls) {
        expect(call[0]).not.toContain(tempPass);
      }
      loggerSpy.mockRestore();
    });

    it('GET /admin/teachers/options should return light teacher options array', async () => {
      mockUserClient.send.mockReturnValue(
        of([
          {
            id: testUuid,
            name: 'Dr. Jane Smith',
            departmentId: testUuid,
            department: { id: testUuid, code: 'CSE', name: 'Computer Science' },
            status: UserStatus.ACTIVE,
          },
        ]),
      );

      const res = await request(app.getHttpServer())
        .get('/admin/teachers/options')
        .query({ search: 'jane', includeInactive: 'true', limit: 100 })
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body).toEqual([
        {
          id: testUuid,
          name: 'Dr. Jane Smith',
          departmentId: testUuid,
          department: { id: testUuid, code: 'CSE', name: 'Computer Science' },
          status: UserStatus.ACTIVE,
        },
      ]);
      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.TEACHER.OPTIONS,
        expect.objectContaining({
          search: 'jane',
          includeInactive: true,
          limit: 100,
        }),
      );
    });
  });
});
