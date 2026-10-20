import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ErrorCode,
  Role,
  SERVICES,
  TOKEN_AUDIENCE,
  TokenScope,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import cookieParser from 'cookie-parser';
import * as jose from 'jose';
import { of, throwError } from 'rxjs';
import request from 'supertest';
import { AppModule } from '../app.module';

describe('Admin Gateway AuditController Tests', () => {
  let app: INestApplication;
  let keyPair: jose.GenerateKeyPairResult;
  let mockUserClient: { send: jest.Mock };

  beforeAll(async () => {
    keyPair = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
    const spkiPem = await jose.exportSPKI(keyPair.publicKey);
    process.env.JWT_PUBLIC_KEY = Buffer.from(spkiPem, 'utf8').toString('base64');
    process.env.ADMIN_CORS_ORIGINS = 'http://localhost:5174';
    process.env.COOKIE_NAME = 'xc_admin_refresh';
  });

  beforeEach(async () => {
    mockUserClient = { send: jest.fn() };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SERVICES.USER)
      .useValue(mockUserClient)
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
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  async function createAdminToken(userId: string = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'): Promise<string> {
    return new jose.SignJWT({
      role: Role.SUPER_ADMIN,
      scope: TokenScope.FULL,
      tokenFamily: 'family-1',
    })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer('xconnect-auth')
      .setSubject(userId)
      .setAudience(TOKEN_AUDIENCE.ADMIN)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(keyPair.privateKey);
  }

  async function createStudentToken(userId: string = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22'): Promise<string> {
    return new jose.SignJWT({
      role: Role.STUDENT,
      scope: TokenScope.FULL,
      tokenFamily: 'family-2',
    })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer('xconnect-auth')
      .setSubject(userId)
      .setAudience(TOKEN_AUDIENCE.ADMIN)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(keyPair.privateKey);
  }

  describe('Authentication & Authorization', () => {
    it('rejects unauthenticated requests to GET /admin/audit with 401', async () => {
      await request(app.getHttpServer())
        .get('/admin/audit')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('rejects unauthenticated requests to GET /admin/audit/:id with 401', async () => {
      const validUuid = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
      await request(app.getHttpServer())
        .get(`/admin/audit/${validUuid}`)
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('rejects non-admin (e.g. STUDENT) tokens with 403', async () => {
      const studentToken = await createStudentToken();
      await request(app.getHttpServer())
        .get('/admin/audit')
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(HttpStatus.FORBIDDEN);
    });
  });

  describe('GET /admin/audit', () => {
    it('lists audit entries with default query and forwards actor', async () => {
      const adminToken = await createAdminToken('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
      const mockResult = {
        items: [
          {
            id: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
            occurredAt: new Date().toISOString(),
            actorId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
            actorRole: Role.SUPER_ADMIN,
            action: 'STUDENT_CREATED',
            entityType: 'Student',
            entityId: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33',
            summary: 'Created student with phone ******1234',
            changes: null,
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
      };

      mockUserClient.send.mockReturnValue(of(mockResult));

      const res = await request(app.getHttpServer())
        .get('/admin/audit')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(HttpStatus.OK);

      expect(res.body).toEqual(mockResult);
      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.AUDIT.LIST,
        expect.objectContaining({
          actor: { userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', role: Role.SUPER_ADMIN },
          page: 1,
          pageSize: 20,
        }),
      );
    });

    it('applies query filters: actorId, entityType, entityId, action, from, to', async () => {
      const adminToken = await createAdminToken();
      const mockResult = { items: [], total: 0, page: 1, pageSize: 10 };
      mockUserClient.send.mockReturnValue(of(mockResult));

      const actorId = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44';
      const entityId = 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a55';
      const from = '2026-10-01T00:00:00.000Z';
      const to = '2026-10-15T23:59:59.000Z';

      await request(app.getHttpServer())
        .get('/admin/audit')
        .query({
          actorId,
          entityType: 'Batch',
          entityId,
          action: 'BATCH_CREATED',
          from,
          to,
          page: 2,
          pageSize: 10,
        })
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(HttpStatus.OK);

      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.AUDIT.LIST,
        expect.objectContaining({
          actorId,
          entityType: 'Batch',
          entityId,
          action: 'BATCH_CREATED',
          from,
          to,
          page: 2,
          pageSize: 10,
        }),
      );
    });

    it('rejects when from > to with 400 Bad Request', async () => {
      const adminToken = await createAdminToken();

      const res = await request(app.getHttpServer())
        .get('/admin/audit')
        .query({
          from: '2026-10-20T00:00:00Z',
          to: '2026-10-10T00:00:00Z',
        })
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(HttpStatus.BAD_REQUEST);

      expect(res.body.message).toBeDefined();
    });

    it('rejects when date range between from and to exceeds 90 days with 400 Bad Request', async () => {
      const adminToken = await createAdminToken();

      const res = await request(app.getHttpServer())
        .get('/admin/audit')
        .query({
          from: '2026-01-01T00:00:00Z',
          to: '2026-06-01T00:00:00Z',
        })
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(HttpStatus.BAD_REQUEST);

      expect(res.body.message).toBeDefined();
    });

    it('rejects invalid UUIDs for actorId or entityId with 400', async () => {
      const adminToken = await createAdminToken();

      await request(app.getHttpServer())
        .get('/admin/audit')
        .query({ actorId: 'not-a-valid-uuid' })
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(HttpStatus.BAD_REQUEST);

      await request(app.getHttpServer())
        .get('/admin/audit')
        .query({ entityId: 'not-a-valid-uuid' })
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('rejects pageSize > 100 with 400 Bad Request', async () => {
      const adminToken = await createAdminToken();

      await request(app.getHttpServer())
        .get('/admin/audit')
        .query({ pageSize: 101 })
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(HttpStatus.BAD_REQUEST);
    });
  });

  describe('GET /admin/audit/:id', () => {
    it('returns audit entry by ID when found', async () => {
      const adminToken = await createAdminToken('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
      const validUuid = 'f0eebc99-9c0b-4ef8-bb6d-6bb9bd380a66';
      const mockEntry = {
        id: validUuid,
        occurredAt: new Date().toISOString(),
        actorId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        actorRole: Role.SUPER_ADMIN,
        action: 'DEPARTMENT_CREATED',
        entityType: 'Department',
        entityId: 'a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a77',
        summary: 'Created department CSE',
        changes: null,
      };

      mockUserClient.send.mockReturnValue(of(mockEntry));

      const res = await request(app.getHttpServer())
        .get(`/admin/audit/${validUuid}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(HttpStatus.OK);

      expect(res.body).toEqual(mockEntry);
      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.AUDIT.GET,
        expect.objectContaining({
          id: validUuid,
          actor: { userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('rejects non-UUID id with 400', async () => {
      const adminToken = await createAdminToken();

      await request(app.getHttpServer())
        .get('/admin/audit/not-a-uuid')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(HttpStatus.BAD_REQUEST);
    });

    it('returns 404 NOT_FOUND when entry does not exist', async () => {
      const adminToken = await createAdminToken();
      const validUuid = 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380a88';

      mockUserClient.send.mockReturnValue(
        throwError(() => ({
          code: ErrorCode.NOT_FOUND,
          message: `Audit entry with ID '${validUuid}' not found`,
        })),
      );

      const res = await request(app.getHttpServer())
        .get(`/admin/audit/${validUuid}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(HttpStatus.NOT_FOUND);

      expect(res.body.code).toBe(ErrorCode.NOT_FOUND);
    });
  });

  describe('Explicit prohibition: strictly append-only (no modifying routes)', () => {
    it('confirms NO modifying route exists on /admin/audit (POST, PUT, PATCH, DELETE all 404)', async () => {
      const adminToken = await createAdminToken();

      await request(app.getHttpServer())
        .post('/admin/audit')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'MALICIOUS_LOG' })
        .expect(HttpStatus.NOT_FOUND);

      await request(app.getHttpServer())
        .put('/admin/audit')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'MALICIOUS_LOG' })
        .expect(HttpStatus.NOT_FOUND);

      await request(app.getHttpServer())
        .patch('/admin/audit')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'MALICIOUS_LOG' })
        .expect(HttpStatus.NOT_FOUND);

      await request(app.getHttpServer())
        .delete('/admin/audit')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(HttpStatus.NOT_FOUND);

      const validUuid = '99999999-9999-9999-9999-999999999999';
      await request(app.getHttpServer())
        .delete(`/admin/audit/${validUuid}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(HttpStatus.NOT_FOUND);
    });
  });
});
