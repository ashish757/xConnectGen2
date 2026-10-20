import * as jose from 'jose';
import { SessionService } from './session.service';
import { TokenService } from '../token/token.service';
import { CredentialService } from '../credential/credential.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ErrorCode,
  Role,
  SessionProfile,
  TOKEN_AUDIENCE,
  TokenScope,
} from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';

describe('SessionService', () => {
  let sessionService: SessionService;
  let tokenService: TokenService;
  let mockPrisma: any;
  let mockCredentialService: any;

  beforeAll(async () => {
    // Generate valid Ed25519 key pair for tests
    const { publicKey, privateKey } = await jose.generateKeyPair('EdDSA', {
      extractable: true,
    });
    process.env.JWT_PRIVATE_KEY = Buffer.from(
      await jose.exportPKCS8(privateKey),
    ).toString('base64');
    process.env.JWT_PUBLIC_KEY = Buffer.from(
      await jose.exportSPKI(publicKey),
    ).toString('base64');
  });

  beforeEach(() => {
    tokenService = new TokenService();

    mockPrisma = {
      refreshSession: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      credential: {
        findUnique: jest.fn(),
      },
      $transaction: jest.fn((callback) => callback(mockPrisma)),
    };

    mockCredentialService = {
      verify: jest.fn(),
    };

    sessionService = new SessionService(
      mockPrisma as unknown as PrismaService,
      tokenService,
      mockCredentialService as unknown as CredentialService,
    );
  });

  describe('login', () => {
    it('returns tokens with full scope when mustResetPassword is false and verifies claims', async () => {
      mockCredentialService.verify.mockResolvedValue({
        userId: 'user-123',
        role: Role.STUDENT,
        mustResetPassword: false,
      });

      mockPrisma.refreshSession.create.mockResolvedValue({});

      const res = await sessionService.login({
        identifier: 'student001',
        password: 'ValidPassword123!',
        userAgent: 'TestBrowser/1.0',
      });

      expect(res.user.userId).toBe('user-123');
      expect(res.user.role).toBe(Role.STUDENT);
      expect(res.user.mustResetPassword).toBe(false);
      expect(res.accessToken).toBeDefined();
      expect(res.refreshToken).toBeDefined();

      // Verify access token claims using public key
      const claims = await tokenService.verifyAccessToken(res.accessToken);
      expect(claims.sub).toBe('user-123');
      expect(claims.role).toBe(Role.STUDENT);
      expect(claims.scope).toBe(TokenScope.FULL);
      expect(claims.iss).toBe('xconnect-auth');
      expect(claims.aud).toBe('xconnect');
      expect(claims.jti).toBeDefined();

      // Verify that SHA-256 hash was stored, not raw token
      const createCall = mockPrisma.refreshSession.create.mock.calls[0][0];
      expect(createCall.data.tokenHash).toBe(
        tokenService.hashRefreshToken(res.refreshToken),
      );
      expect(createCall.data.tokenHash).not.toBe(res.refreshToken);
      expect(createCall.data.userId).toBe('user-123');
    });

    it('returns tokens with password-change scope when mustResetPassword is true', async () => {
      mockCredentialService.verify.mockResolvedValue({
        userId: 'user-456',
        role: Role.TEACHER,
        mustResetPassword: true,
      });

      mockPrisma.refreshSession.create.mockResolvedValue({});

      const res = await sessionService.login({
        identifier: 'teacher@college.edu',
        password: 'TempPassword123!',
      });

      expect(res.user.mustResetPassword).toBe(true);

      const claims = await tokenService.verifyAccessToken(res.accessToken);
      expect(claims.sub).toBe('user-456');
      expect(claims.role).toBe(Role.TEACHER);
      expect(claims.scope).toBe(TokenScope.PASSWORD_CHANGE);
    });

    it('fails when credential verification fails (e.g. wrong password)', async () => {
      mockCredentialService.verify.mockRejectedValue(
        new RpcException({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Invalid credentials',
        }),
      );

      await expect(
        sessionService.login({
          identifier: 'student001',
          password: 'WrongPassword!',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
        }),
      });
    });

    it('fails with AUTHENTICATION_FAILED and creates no session when role is not in allowedRoles', async () => {
      mockCredentialService.verify.mockResolvedValue({
        userId: 'teacher-1',
        role: Role.TEACHER,
        mustResetPassword: false,
      });

      await expect(
        sessionService.login({
          identifier: 'teacher@college.edu',
          password: 'TeacherPassword123!',
          allowedRoles: [Role.STUDENT],
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Invalid credentials',
        }),
      });

      expect(mockPrisma.refreshSession.create).not.toHaveBeenCalled();
    });

    it('succeeds when role is included in allowedRoles', async () => {
      mockCredentialService.verify.mockResolvedValue({
        userId: 'student-1',
        role: Role.STUDENT,
        mustResetPassword: false,
      });

      mockPrisma.refreshSession.create.mockResolvedValue({});

      const res = await sessionService.login({
        identifier: 'student001',
        password: 'ValidPassword123!',
        allowedRoles: [Role.STUDENT, Role.TEACHER],
      });

      expect(res.user.userId).toBe('student-1');
      expect(mockPrisma.refreshSession.create).toHaveBeenCalled();
    });
  });

  describe('refresh & rotation', () => {
    it('successfully rotates refresh token and links replacedById in transaction', async () => {
      const rawOldToken = 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890';
      const oldHash = tokenService.hashRefreshToken(rawOldToken);

      const now = new Date();
      const session = {
        id: 'session-old',
        userId: 'user-123',
        familyId: 'family-1',
        tokenHash: oldHash,
        rotatedAt: null,
        revokedAt: null,
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
        absoluteExpiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        userAgent: 'OldAgent',
      };

      mockPrisma.refreshSession.findUnique.mockResolvedValue(session);
      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'user-123',
        role: Role.STUDENT,
        mustResetPassword: false,
        status: 'ACTIVE',
      });

      // Claim succeeds
      mockPrisma.refreshSession.updateMany.mockResolvedValue({ count: 1 });
      // Create new session
      mockPrisma.refreshSession.create.mockResolvedValue({ id: 'session-new' });
      mockPrisma.refreshSession.update.mockResolvedValue({});

      const res = await sessionService.refresh({
        refreshToken: rawOldToken,
        userAgent: 'NewAgent',
      });

      expect(res.user.userId).toBe('user-123');
      expect(res.refreshToken).toBeDefined();
      expect(res.refreshToken).not.toBe(rawOldToken);

      // Verify replacedById link
      expect(mockPrisma.refreshSession.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'session-old' },
          data: expect.objectContaining({ replacedById: 'session-new' }),
        }),
      );
    });

    it('triggers reuse detection and revokes the whole family when presenting an already-rotated token', async () => {
      const rawToken = 'rotatedtoken1234567890rotatedtoken1234567890rotatedtoken12345678';
      const hash = tokenService.hashRefreshToken(rawToken);

      mockPrisma.refreshSession.findUnique.mockResolvedValue({
        id: 'session-old',
        userId: 'user-123',
        familyId: 'family-compromised',
        tokenHash: hash,
        rotatedAt: new Date(), // Already rotated!
        revokedAt: null,
        expiresAt: new Date(Date.now() + 100000),
        absoluteExpiresAt: new Date(Date.now() + 100000),
      });

      await expect(
        sessionService.refresh({ refreshToken: rawToken }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
        }),
      });

      // Entire family must be revoked with ROTATED_REUSE_DETECTED
      expect(mockPrisma.refreshSession.updateMany).toHaveBeenCalledWith({
        where: {
          familyId: 'family-compromised',
          revokedAt: null,
        },
        data: expect.objectContaining({
          revokedReason: 'ROTATED_REUSE_DETECTED',
        }),
      });
    });

    it('fails when token has expired (sliding expiration)', async () => {
      const rawToken = 'expiredtoken1234567890expiredtoken1234567890expiredtoken12345678';
      const hash = tokenService.hashRefreshToken(rawToken);

      mockPrisma.refreshSession.findUnique.mockResolvedValue({
        id: 'session-expired',
        userId: 'user-123',
        familyId: 'family-1',
        tokenHash: hash,
        rotatedAt: null,
        revokedAt: null,
        expiresAt: new Date(Date.now() - 10000), // Expired!
        absoluteExpiresAt: new Date(Date.now() + 100000),
      });

      await expect(
        sessionService.refresh({ refreshToken: rawToken }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
        }),
      });

      expect(mockPrisma.refreshSession.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'session-expired' },
          data: expect.objectContaining({ revokedReason: 'EXPIRED' }),
        }),
      );
    });

    it('fails when token has exceeded absolute expiration', async () => {
      const rawToken = 'absexpiredtoken1234567890absexpiredtoken1234567890absexpiredt';
      const hash = tokenService.hashRefreshToken(rawToken);

      mockPrisma.refreshSession.findUnique.mockResolvedValue({
        id: 'session-abs-expired',
        userId: 'user-123',
        familyId: 'family-1',
        tokenHash: hash,
        rotatedAt: null,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 10000),
        absoluteExpiresAt: new Date(Date.now() - 1000), // Absolute expired!
      });

      await expect(
        sessionService.refresh({ refreshToken: rawToken }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
        }),
      });

      expect(mockPrisma.refreshSession.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'session-abs-expired' },
          data: expect.objectContaining({ revokedReason: 'EXPIRED' }),
        }),
      );
    });

    it('fails when user credential is no longer ACTIVE', async () => {
      const rawToken = 'activetoken1234567890activetoken1234567890activetoken1234567890';
      const hash = tokenService.hashRefreshToken(rawToken);

      mockPrisma.refreshSession.findUnique.mockResolvedValue({
        id: 'session-1',
        userId: 'user-123',
        familyId: 'family-1',
        tokenHash: hash,
        rotatedAt: null,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 100000),
        absoluteExpiresAt: new Date(Date.now() + 100000),
      });

      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'user-123',
        status: 'INACTIVE', // Inactive user!
      });

      await expect(
        sessionService.refresh({ refreshToken: rawToken }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
        }),
      });

      expect(mockPrisma.refreshSession.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'session-1' },
          data: expect.objectContaining({ revokedReason: 'ADMIN' }),
        }),
      );
    });
  });

  describe('logout & logout-all', () => {
    it('succeeds silently when logging out with an unknown refresh token', async () => {
      mockPrisma.refreshSession.findUnique.mockResolvedValue(null);

      const res = await sessionService.logout({
        refreshToken: 'unknowntoken1234567890unknowntoken1234567890unknowntoken123456',
      });

      expect(res.success).toBe(true);
      expect(mockPrisma.refreshSession.update).not.toHaveBeenCalled();
    });

    it('revokes session with LOGOUT reason on logout', async () => {
      const rawToken = 'validtoken1234567890validtoken1234567890validtoken1234567890';
      const hash = tokenService.hashRefreshToken(rawToken);

      mockPrisma.refreshSession.findUnique.mockResolvedValue({
        id: 'session-1',
        userId: 'user-123',
        tokenHash: hash,
        revokedAt: null,
      });
      mockPrisma.refreshSession.update.mockResolvedValue({});

      const res = await sessionService.logout({ refreshToken: rawToken });
      expect(res.success).toBe(true);

      expect(mockPrisma.refreshSession.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'session-1' },
          data: expect.objectContaining({ revokedReason: 'LOGOUT' }),
        }),
      );
    });

    it('revokes all active sessions for a user on logoutAll', async () => {
      mockPrisma.refreshSession.updateMany.mockResolvedValue({ count: 3 });

      const res = await sessionService.revokeAllUserSessions('user-123', 'LOGOUT');
      expect(res.success).toBe(true);
      expect(res.count).toBe(3);

      expect(mockPrisma.refreshSession.updateMany).toHaveBeenCalledWith({
        where: {
          userId: 'user-123',
          revokedAt: null,
        },
        data: expect.objectContaining({ revokedReason: 'LOGOUT' }),
      });
    });
  });

  describe('session profiles (admin and default)', () => {
    it('successfully logs in with admin profile for SUPER_ADMIN', async () => {
      mockCredentialService.verify.mockResolvedValue({
        userId: 'admin-123',
        role: Role.SUPER_ADMIN,
        mustResetPassword: false,
      });
      mockPrisma.refreshSession.create.mockResolvedValue({});

      const res = await sessionService.login({
        identifier: 'superadmin',
        password: 'AdminPassword123!',
        sessionProfile: 'admin',
      });

      expect(res.user.userId).toBe('admin-123');
      expect(res.user.role).toBe(Role.SUPER_ADMIN);

      // Verify audience and lifetimes
      const claims = await tokenService.verifyAccessToken(
        res.accessToken,
        TOKEN_AUDIENCE.ADMIN,
      );
      expect(claims.aud).toBe(TOKEN_AUDIENCE.ADMIN);
      expect(claims.role).toBe(Role.SUPER_ADMIN);

      // Token lifetime should be approx 5 minutes (300 seconds)
      const lifetimeSec = claims.exp! - claims.iat!;
      expect(lifetimeSec).toBeCloseTo(300, -1);

      // Refresh session created with profile: 'admin' and 1 hour sliding / 8 hours absolute
      const createCall = mockPrisma.refreshSession.create.mock.calls[0][0];
      expect(createCall.data.profile).toBe('admin');
      const slidingHours =
        (createCall.data.expiresAt.getTime() -
          createCall.data.createdAt.getTime()) /
        (1000 * 60 * 60);
      expect(slidingHours).toBeCloseTo(1, 0.1);
      const absHours =
        (createCall.data.absoluteExpiresAt.getTime() -
          createCall.data.createdAt.getTime()) /
        (1000 * 60 * 60);
      expect(absHours).toBeCloseTo(8, 0.1);
    });

    it('refuses admin login for non-admin credentials (STUDENT or TEACHER)', async () => {
      // Student
      mockCredentialService.verify.mockResolvedValue({
        userId: 'student-1',
        role: Role.STUDENT,
        mustResetPassword: false,
      });

      await expect(
        sessionService.login({
          identifier: 'student001',
          password: 'Password123!',
          sessionProfile: 'admin',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Invalid credentials',
        }),
      });
      expect(mockPrisma.refreshSession.create).not.toHaveBeenCalled();

      // Teacher
      mockCredentialService.verify.mockResolvedValue({
        userId: 'teacher-1',
        role: Role.TEACHER,
        mustResetPassword: false,
      });

      await expect(
        sessionService.login({
          identifier: 'teacher001',
          password: 'Password123!',
          sessionProfile: 'admin',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Invalid credentials',
        }),
      });
      expect(mockPrisma.refreshSession.create).not.toHaveBeenCalled();
    });

    it('refuses default login for SUPER_ADMIN, regardless of allowedRoles', async () => {
      mockCredentialService.verify.mockResolvedValue({
        userId: 'admin-1',
        role: Role.SUPER_ADMIN,
        mustResetPassword: false,
      });

      // Default profile explicitly
      await expect(
        sessionService.login({
          identifier: 'superadmin',
          password: 'AdminPassword123!',
          sessionProfile: 'default',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Invalid credentials',
        }),
      });

      // Default profile implicitly (omitted)
      await expect(
        sessionService.login({
          identifier: 'superadmin',
          password: 'AdminPassword123!',
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Invalid credentials',
        }),
      });

      // Default profile with allowedRoles including SUPER_ADMIN
      await expect(
        sessionService.login({
          identifier: 'superadmin',
          password: 'AdminPassword123!',
          sessionProfile: 'default',
          allowedRoles: [Role.SUPER_ADMIN],
        }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
          message: 'Invalid credentials',
        }),
      });

      expect(mockPrisma.refreshSession.create).not.toHaveBeenCalled();
    });

    it('enforces lifetimes and audience per profile', async () => {
      // Default profile
      mockCredentialService.verify.mockResolvedValue({
        userId: 'student-1',
        role: Role.STUDENT,
        mustResetPassword: false,
      });
      mockPrisma.refreshSession.create.mockResolvedValue({});

      const defaultRes = await sessionService.login({
        identifier: 'student001',
        password: 'Password123!',
        sessionProfile: 'default',
      });

      const defaultClaims = await tokenService.verifyAccessToken(
        defaultRes.accessToken,
        TOKEN_AUDIENCE.DEFAULT,
      );
      expect(defaultClaims.aud).toBe(TOKEN_AUDIENCE.DEFAULT);
      // Default lifetime is 10 minutes (JWT_ACCESS_LIFETIME in .env) = 600s
      expect(defaultClaims.exp! - defaultClaims.iat!).toBeCloseTo(10 * 60, -1);

      const defaultCreate = mockPrisma.refreshSession.create.mock.calls[0][0];
      expect(defaultCreate.data.profile).toBe('default');
      const defaultSlidingDays =
        (defaultCreate.data.expiresAt.getTime() -
          defaultCreate.data.createdAt.getTime()) /
        (1000 * 60 * 60 * 24);
      expect(defaultSlidingDays).toBeCloseTo(7, 0.1);

      mockPrisma.refreshSession.create.mockClear();

      // Admin profile
      mockCredentialService.verify.mockResolvedValue({
        userId: 'admin-1',
        role: Role.SUPER_ADMIN,
        mustResetPassword: false,
      });

      const adminRes = await sessionService.login({
        identifier: 'superadmin',
        password: 'AdminPassword123!',
        sessionProfile: 'admin',
      });

      const adminClaims = await tokenService.verifyAccessToken(
        adminRes.accessToken,
        TOKEN_AUDIENCE.ADMIN,
      );
      expect(adminClaims.aud).toBe(TOKEN_AUDIENCE.ADMIN);
      expect(adminClaims.exp! - adminClaims.iat!).toBeCloseTo(5 * 60, -1);

      const adminCreate = mockPrisma.refreshSession.create.mock.calls[0][0];
      expect(adminCreate.data.profile).toBe('admin');
      const adminSlidingHours =
        (adminCreate.data.expiresAt.getTime() -
          adminCreate.data.createdAt.getTime()) /
        (1000 * 60 * 60);
      expect(adminSlidingHours).toBeCloseTo(1, 0.1);
    });

    it('refresh preserves the profile of the session it rotates', async () => {
      const rawOldToken = 'adminrawtoken1234567890adminrawtoken1234567890adminrawtoken123';
      const oldHash = tokenService.hashRefreshToken(rawOldToken);

      const now = new Date();
      const adminSession = {
        id: 'admin-session-old',
        userId: 'admin-123',
        familyId: 'admin-family-1',
        tokenHash: oldHash,
        profile: 'admin',
        rotatedAt: null,
        revokedAt: null,
        expiresAt: new Date(now.getTime() + 1 * 60 * 60 * 1000), // 1 hour sliding
        absoluteExpiresAt: new Date(now.getTime() + 8 * 60 * 60 * 1000), // 8 hours absolute
        userAgent: 'AdminBrowser',
      };

      mockPrisma.refreshSession.findUnique.mockResolvedValue(adminSession);
      mockPrisma.credential.findUnique.mockResolvedValue({
        userId: 'admin-123',
        role: Role.SUPER_ADMIN,
        mustResetPassword: false,
        status: 'ACTIVE',
      });

      mockPrisma.refreshSession.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.refreshSession.create.mockResolvedValue({ id: 'admin-session-new' });
      mockPrisma.refreshSession.update.mockResolvedValue({});

      const res = await sessionService.refresh({
        refreshToken: rawOldToken,
      });

      expect(res.user.userId).toBe('admin-123');

      // Access token must have admin audience
      const claims = await tokenService.verifyAccessToken(
        res.accessToken,
        TOKEN_AUDIENCE.ADMIN,
      );
      expect(claims.aud).toBe(TOKEN_AUDIENCE.ADMIN);

      // New session must preserve profile: 'admin' and 1 hour sliding
      const createCall = mockPrisma.refreshSession.create.mock.calls[0][0];
      expect(createCall.data.profile).toBe('admin');
      const slidingHours =
        (createCall.data.expiresAt.getTime() -
          createCall.data.createdAt.getTime()) /
        (1000 * 60 * 60);
      expect(slidingHours).toBeCloseTo(1, 0.1);
      // Absolute expiration remains linked to original session absolute expiration
      expect(createCall.data.absoluteExpiresAt).toEqual(
        adminSession.absoluteExpiresAt,
      );
    });

    it('enforces absolute lifetime for admin sessions on refresh', async () => {
      const rawToken = 'adminabsexpiredtoken1234567890adminabsexpiredtoken1234567890ab';
      const hash = tokenService.hashRefreshToken(rawToken);

      mockPrisma.refreshSession.findUnique.mockResolvedValue({
        id: 'admin-session-abs-expired',
        userId: 'admin-123',
        familyId: 'family-admin-1',
        tokenHash: hash,
        profile: 'admin',
        rotatedAt: null,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 10000),
        absoluteExpiresAt: new Date(Date.now() - 1000), // Expired absolute limit
      });

      await expect(
        sessionService.refresh({ refreshToken: rawToken }),
      ).rejects.toMatchObject({
        error: expect.objectContaining({
          code: ErrorCode.AUTHENTICATION_FAILED,
        }),
      });

      expect(mockPrisma.refreshSession.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'admin-session-abs-expired' },
          data: expect.objectContaining({ revokedReason: 'EXPIRED' }),
        }),
      );
    });
  });
});

