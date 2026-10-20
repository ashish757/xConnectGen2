import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ErrorCode,
  ImportJobStatus,
  ImportJobType,
  Role,
  SERVICES,
  TOKEN_AUDIENCE,
  TokenScope,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import cookieParser from 'cookie-parser';
import * as jose from 'jose';
import { of } from 'rxjs';
import request from 'supertest';
import { AppModule } from '../app.module';

describe('Admin Gateway ImportController Tests', () => {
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

  const signAdminToken = async () => {
    return await new jose.SignJWT({
      role: Role.SUPER_ADMIN,
      scope: TokenScope.FULL,
    })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer('xconnect-auth')
      .setAudience(TOKEN_AUDIENCE.ADMIN)
      .setSubject('11111111-1111-4111-8111-111111111111')
      .setExpirationTime('10m')
      .sign(keyPair.privateKey);
  };

  describe('POST /admin/imports/students (Upload & Staging)', () => {
    it('accepts a valid CSV file upload and forwards to USER_ADMIN_PATTERNS.IMPORT.STAGE', async () => {
      const token = await signAdminToken();
      const csvContent =
        'admission_number,name,phone,college_email,batch_code\nADM001,John,9000000001,j@example.com,ME202\n';

      mockUserClient.send.mockReturnValue(
        of({
          id: 'job-uuid-1',
          type: ImportJobType.STUDENTS,
          status: ImportJobStatus.STAGED,
          fileName: 'students.csv',
          totalRows: 1,
          validRows: 1,
          errorRows: 0,
        }),
      );

      const res = await request(app.getHttpServer())
        .post('/admin/imports/students')
        .set('Authorization', `Bearer ${token}`)
        .attach('file', Buffer.from(csvContent, 'utf-8'), 'students.csv');

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(res.body.id).toBe('job-uuid-1');
      expect(res.body.status).toBe(ImportJobStatus.STAGED);

      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.IMPORT.STAGE,
        expect.objectContaining({
          type: ImportJobType.STUDENTS,
          fileName: 'students.csv',
          actor: {
            userId: '11111111-1111-4111-8111-111111111111',
            role: Role.SUPER_ADMIN,
          },
          fileContentBase64: Buffer.from(csvContent, 'utf-8').toString('base64'),
        }),
      );
    });

    it('rejects uploads with invalid file extensions (.txt)', async () => {
      const token = await signAdminToken();

      const res = await request(app.getHttpServer())
        .post('/admin/imports/students')
        .set('Authorization', `Bearer ${token}`)
        .attach('file', Buffer.from('hello world'), 'students.txt');

      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
      expect(res.body.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(res.body.message).toContain('Only .csv and .xlsx files are accepted');
    });

    it('rejects upload when no file is attached', async () => {
      const token = await signAdminToken();

      const res = await request(app.getHttpServer())
        .post('/admin/imports/students')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
      expect(res.body.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(res.body.message).toContain('File is required');
    });
  });

  describe('Import Jobs & Rows endpoints', () => {
    it('GET /admin/imports forwards to LIST_JOBS with actor', async () => {
      const token = await signAdminToken();
      mockUserClient.send.mockReturnValue(
        of({ items: [], total: 0, page: 1, pageSize: 20 }),
      );

      const res = await request(app.getHttpServer())
        .get('/admin/imports?page=1&pageSize=20')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.IMPORT.LIST_JOBS,
        expect.objectContaining({
          page: 1,
          pageSize: 20,
          actor: {
            userId: '11111111-1111-4111-8111-111111111111',
            role: Role.SUPER_ADMIN,
          },
        }),
      );
    });

    it('GET /admin/imports/:id forwards to GET_JOB with actor', async () => {
      const token = await signAdminToken();
      const jobId = '22222222-2222-4222-8222-222222222222';
      mockUserClient.send.mockReturnValue(of({ id: jobId, status: ImportJobStatus.STAGED }));

      const res = await request(app.getHttpServer())
        .get(`/admin/imports/${jobId}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.IMPORT.GET_JOB,
        expect.objectContaining({
          id: jobId,
          actor: expect.any(Object),
        }),
      );
    });

    it('GET /admin/imports/:id/rows forwards to LIST_ROWS with actor', async () => {
      const token = await signAdminToken();
      const jobId = '22222222-2222-4222-8222-222222222222';
      mockUserClient.send.mockReturnValue(
        of({ items: [], total: 0, page: 1, pageSize: 20 }),
      );

      const res = await request(app.getHttpServer())
        .get(`/admin/imports/${jobId}/rows?page=1&pageSize=20`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(HttpStatus.OK);
      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.IMPORT.LIST_ROWS,
        expect.objectContaining({
          jobId,
          page: 1,
          pageSize: 20,
          actor: expect.any(Object),
        }),
      );
    });

    it('PATCH /admin/imports/:id/rows/:rowId forwards to UPDATE_ROW with actor', async () => {
      const token = await signAdminToken();
      const jobId = '22222222-2222-4222-8222-222222222222';
      const rowId = '33333333-3333-4333-8333-333333333333';
      mockUserClient.send.mockReturnValue(of({ id: rowId, status: 'VALID' }));

      const res = await request(app.getHttpServer())
        .patch(`/admin/imports/${jobId}/rows/${rowId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          fields: {
            name: 'Updated Name',
          },
        });

      expect(res.status).toBe(HttpStatus.OK);
      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.IMPORT.UPDATE_ROW,
        expect.objectContaining({
          jobId,
          rowId,
          fields: { name: 'Updated Name' },
          actor: expect.any(Object),
        }),
      );
    });

    it('POST /admin/imports/:id/rows/:rowId/remove forwards to REMOVE_ROW with actor', async () => {
      const token = await signAdminToken();
      const jobId = '22222222-2222-4222-8222-222222222222';
      const rowId = '33333333-3333-4333-8333-333333333333';
      mockUserClient.send.mockReturnValue(of({ id: rowId, status: 'REMOVED' }));

      const res = await request(app.getHttpServer())
        .post(`/admin/imports/${jobId}/rows/${rowId}/remove`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.IMPORT.REMOVE_ROW,
        expect.objectContaining({
          jobId,
          rowId,
          actor: expect.any(Object),
        }),
      );
    });

    it('POST /admin/imports/:id/commit forwards to COMMIT with actor and skipErrorRows', async () => {
      const token = await signAdminToken();
      const jobId = '22222222-2222-4222-8222-222222222222';
      mockUserClient.send.mockReturnValue(of({ id: jobId, status: ImportJobStatus.COMMITTING }));

      const res = await request(app.getHttpServer())
        .post(`/admin/imports/${jobId}/commit`)
        .set('Authorization', `Bearer ${token}`)
        .send({ skipErrorRows: true });

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.IMPORT.COMMIT,
        expect.objectContaining({
          jobId,
          skipErrorRows: true,
          actor: expect.any(Object),
        }),
      );
    });

    it('POST /admin/imports/:id/cancel forwards to CANCEL with actor', async () => {
      const token = await signAdminToken();
      const jobId = '22222222-2222-4222-8222-222222222222';
      mockUserClient.send.mockReturnValue(of({ id: jobId, status: ImportJobStatus.CANCELLED }));

      const res = await request(app.getHttpServer())
        .post(`/admin/imports/${jobId}/cancel`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.IMPORT.CANCEL,
        expect.objectContaining({
          jobId,
          actor: expect.any(Object),
        }),
      );
    });

    it('POST /admin/imports/teachers accepts a valid file upload and forwards with type TEACHERS', async () => {
      const token = await signAdminToken();
      const csvContent = 'name,email\nProf. X,x@example.org\n';

      mockUserClient.send.mockReturnValue(
        of({
          id: 'job-uuid-t1',
          type: ImportJobType.TEACHERS,
          status: ImportJobStatus.STAGED,
          fileName: 'teachers.csv',
          totalRows: 1,
          validRows: 1,
          errorRows: 0,
        }),
      );

      const res = await request(app.getHttpServer())
        .post('/admin/imports/teachers')
        .set('Authorization', `Bearer ${token}`)
        .attach('file', Buffer.from(csvContent, 'utf-8'), 'teachers.csv');

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(res.body.id).toBe('job-uuid-t1');
      expect(res.body.type).toBe(ImportJobType.TEACHERS);
      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.IMPORT.STAGE,
        expect.objectContaining({
          type: ImportJobType.TEACHERS,
          fileName: 'teachers.csv',
          actor: expect.any(Object),
        }),
      );
    });

    it('POST /admin/imports/:id/credentials/retrieve forwards to RETRIEVE_CREDENTIALS and sets no-store header', async () => {
      const token = await signAdminToken();
      const jobId = '22222222-2222-4222-8222-222222222222';
      mockUserClient.send.mockReturnValue(
        of({
          alreadyRetrieved: false,
          credentials: [
            {
              rowNumber: 2,
              name: 'Prof. X',
              email: 'x@example.org',
              temporaryPassword: 'TempPassword123!',
            },
          ],
        }),
      );

      const res = await request(app.getHttpServer())
        .post(`/admin/imports/${jobId}/credentials/retrieve`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(HttpStatus.CREATED);
      expect(res.headers['cache-control']).toContain('no-store');
      expect(res.body.alreadyRetrieved).toBe(false);
      expect(res.body.credentials).toHaveLength(1);
      expect(mockUserClient.send).toHaveBeenCalledWith(
        USER_ADMIN_PATTERNS.IMPORT.RETRIEVE_CREDENTIALS,
        expect.objectContaining({
          jobId,
          actor: expect.any(Object),
        }),
      );
    });
  });
});
