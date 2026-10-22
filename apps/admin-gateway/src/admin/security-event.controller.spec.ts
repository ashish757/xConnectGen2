import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import {
  AUTH_PATTERNS,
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

describe('Admin Gateway SecurityEventController Tests', () => {
  let app: INestApplication;
  let keyPair: jose.GenerateKeyPairResult;
  let mockAuthClient: { send: jest.Mock };

  beforeAll(async () => {
    keyPair = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
    const spkiPem = await jose.exportSPKI(keyPair.publicKey);
    process.env.JWT_PUBLIC_KEY = Buffer.from(spkiPem, 'utf8').toString('base64');
    process.env.ADMIN_CORS_ORIGINS = 'http://localhost:5174';
    process.env.COOKIE_NAME = 'xc_admin_refresh';
  });

  beforeEach(async () => {
    mockAuthClient = { send: jest.fn().mockReturnValue(of({})) };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SERVICES.USER)
      .useValue({ send: jest.fn().mockReturnValue(of({})) })
      .overrideProvider(SERVICES.AUTH)
      .useValue(mockAuthClient)
      .overrideProvider(SERVICES.QUIZ)
      .useValue({ send: jest.fn().mockReturnValue(of({})) })
      .overrideProvider(SERVICES.ACADEMIC)
      .useValue({ send: jest.fn().mockReturnValue(of({})) })
      .compile();

    app = moduleRef.createNestApplication(new ExpressAdapter());
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  async function createToken(
    role: Role,
    aud: string = TOKEN_AUDIENCE.ADMIN,
    scope: TokenScope = TokenScope.FULL,
  ): Promise<string> {
    return new jose.SignJWT({
      role,
      scope,
      mustResetPassword: false,
    })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer('xconnect-auth')
      .setSubject('00000000-0000-0000-0000-000000000001')
      .setAudience(aud)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(keyPair.privateKey);
  }

  it('GET /admin/security/events returns security events list for SUPER_ADMIN', async () => {
    const token = await createToken(Role.SUPER_ADMIN);
    const mockResponse = {
      total: 1,
      page: 1,
      pageSize: 20,
      items: [
        {
          id: 'sec-1',
          eventType: 'LOGIN_SUCCESS',
          userId: 'u1',
          ipAddress: '127.0.0.1',
          userAgent: 'test-agent',
          details: null,
          createdAt: new Date().toISOString(),
        },
      ],
    };
    mockAuthClient.send.mockReturnValue(of(mockResponse));

    const res = await request(app.getHttpServer())
      .get('/admin/security/events')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Requested-With', 'xconnect-admin');

    expect(res.status).toBe(HttpStatus.OK);
    expect(res.body.total).toBe(1);
    expect(mockAuthClient.send).toHaveBeenCalledWith(
      AUTH_PATTERNS.SECURITY_EVENT.LIST,
      expect.anything(),
    );
  });

  it('GET /admin/security/summary returns summary stats for SUPER_ADMIN', async () => {
    const token = await createToken(Role.SUPER_ADMIN);
    const mockSummary = {
      loginSuccessCount: 42,
      loginFailureCount: 5,
      lockoutCount: 1,
      refreshReuseCount: 0,
      passwordChangedCount: 3,
      recentEvents: [],
    };
    mockAuthClient.send.mockReturnValue(of(mockSummary));

    const res = await request(app.getHttpServer())
      .get('/admin/security/summary')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Requested-With', 'xconnect-admin');

    expect(res.status).toBe(HttpStatus.OK);
    expect(res.body.loginSuccessCount).toBe(42);
    expect(res.body.loginFailureCount).toBe(5);
  });

  it('rejects non-SUPER_ADMIN tokens with 403 Forbidden', async () => {
    const studentToken = await createToken(Role.STUDENT);

    const res = await request(app.getHttpServer())
      .get('/admin/security/events')
      .set('Authorization', `Bearer ${studentToken}`)
      .set('X-Requested-With', 'xconnect-admin');

    expect(res.status).toBe(HttpStatus.FORBIDDEN);
  });
});
