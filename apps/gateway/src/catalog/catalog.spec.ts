import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  BatchGroup,
  BatchStatus,
  Role,
  SERVICES,
  TokenScope,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import cookieParser from 'cookie-parser';
import * as jose from 'jose';
import { ExpressAdapter } from '@nestjs/platform-express';
import { of } from 'rxjs';
import request from 'supertest';
import { AppModule } from '../app.module';

describe('Gateway Catalog Endpoints', () => {
  let app: INestApplication;
  let keyPair: jose.GenerateKeyPairResult;
  let mockAuthClient: { send: jest.Mock };
  let mockUserClient: { send: jest.Mock };
  let mockQuizClient: { send: jest.Mock };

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

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SERVICES.AUTH)
      .useValue(mockAuthClient)
      .overrideProvider(SERVICES.USER)
      .useValue(mockUserClient)
      .overrideProvider(SERVICES.QUIZ)
      .useValue(mockQuizClient)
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
    scope?: TokenScope | string;
    exp?: string;
  }) => {
    return await new jose.SignJWT({
      role: payload.role,
      scope: payload.scope || TokenScope.FULL,
    })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer('xconnect-auth')
      .setAudience('xconnect')
      .setSubject(payload.userId)
      .setExpirationTime(payload.exp || '10m')
      .sign(keyPair.privateKey);
  };

  const teacherUserId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const studentUserId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
  const validBatchId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';

  describe('GET /catalog/batches', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await request(app.getHttpServer()).get('/catalog/batches');
      expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when called by a STUDENT', async () => {
      const studentToken = await signAccessToken({
        userId: studentUserId,
        role: Role.STUDENT,
      });

      const res = await request(app.getHttpServer())
        .get('/catalog/batches')
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(HttpStatus.FORBIDDEN);
    });

    it('returns 200 when called by a TEACHER, coerces numbers and forwards actor', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const mockResponse = {
        items: [
          {
            id: validBatchId,
            code: 'CSE11',
            year: 1,
            batchGroup: BatchGroup.GROUP_1,
            cluster: { id: 'c-1', name: 'Cluster 1' },
            department: { id: 'd-1', code: 'CSE', name: 'Computer Science' },
          },
        ],
        total: 1,
        page: 1,
        pageSize: 50,
      };

      mockUserClient.send.mockReturnValue(of(mockResponse));

      const res = await request(app.getHttpServer())
        .get('/catalog/batches?year=1&page=1&pageSize=50')
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body).toEqual(mockResponse);

      // Verify microservice call received coerced numbers and actor
      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_CATALOG_PATTERNS.BATCHES.LIST,
        {
          year: 1,
          page: 1,
          pageSize: 50,
          actor: {
            userId: teacherUserId,
            role: Role.TEACHER,
          },
        },
      );
    });

    it('returns 400 when query parameter validation fails', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      // Invalid departmentId (not a UUID)
      const res = await request(app.getHttpServer())
        .get('/catalog/batches?departmentId=not-a-uuid')
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
    });
  });

  describe('GET /catalog/batches/:id', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await request(app.getHttpServer()).get(
        `/catalog/batches/${validBatchId}`,
      );
      expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when called by a STUDENT', async () => {
      const studentToken = await signAccessToken({
        userId: studentUserId,
        role: Role.STUDENT,
      });

      const res = await request(app.getHttpServer())
        .get(`/catalog/batches/${validBatchId}`)
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(HttpStatus.FORBIDDEN);
    });

    it('returns 400 when id is not a valid UUID (ParseUUIDPipe)', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const res = await request(app.getHttpServer())
        .get('/catalog/batches/invalid-batch-id')
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
    });

    it('returns 200 when called by a TEACHER with valid UUID', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const mockDetail = {
        id: validBatchId,
        code: 'CSE11',
        year: 1,
        batchGroup: BatchGroup.GROUP_1,
        status: BatchStatus.ACTIVE,
        cluster: { id: 'c-1', name: 'Cluster 1' },
        department: { id: 'd-1', code: 'CSE', name: 'Computer Science' },
      };

      mockUserClient.send.mockReturnValue(of(mockDetail));

      const res = await request(app.getHttpServer())
        .get(`/catalog/batches/${validBatchId}`)
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body).toEqual(mockDetail);

      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_CATALOG_PATTERNS.BATCHES.GET,
        {
          id: validBatchId,
          actor: {
            userId: teacherUserId,
            role: Role.TEACHER,
          },
        },
      );
    });
  });

  describe('GET /catalog/filters', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await request(app.getHttpServer()).get('/catalog/filters');
      expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
    });

    it('returns 403 when called by a STUDENT', async () => {
      const studentToken = await signAccessToken({
        userId: studentUserId,
        role: Role.STUDENT,
      });

      const res = await request(app.getHttpServer())
        .get('/catalog/filters')
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(HttpStatus.FORBIDDEN);
    });

    it('returns 200 when called by a TEACHER', async () => {
      const teacherToken = await signAccessToken({
        userId: teacherUserId,
        role: Role.TEACHER,
      });

      const mockFilters = {
        departments: [
          { id: 'd-1', code: 'CSE', name: 'Computer Science' },
          { id: 'd-2', code: 'ECE', name: 'Electronics' },
        ],
        clusters: [
          { id: 'c-1', year: 1, name: 'Cluster 1' },
          { id: 'c-2', year: 2, name: 'Cluster 2' },
        ],
      };

      mockUserClient.send.mockReturnValue(of(mockFilters));

      const res = await request(app.getHttpServer())
        .get('/catalog/filters')
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body).toEqual(mockFilters);

      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_CATALOG_PATTERNS.FILTERS.GET,
        {
          actor: {
            userId: teacherUserId,
            role: Role.TEACHER,
          },
        },
      );
    });
  });
});
