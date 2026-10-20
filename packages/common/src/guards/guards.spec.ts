import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role, TOKEN_AUDIENCE, TokenScope } from '@xconnect/contracts';
import * as jose from 'jose';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { ALLOW_PASSWORD_CHANGE_SCOPE_KEY } from '../decorators/scope.decorator';
import { AUTH_GUARD_OPTIONS, AuthGuard } from './auth.guard';
import { RolesGuard } from './roles.guard';
import { ScopeGuard } from './scope.guard';

describe('Shared Guards', () => {
  let keyPair: jose.GenerateKeyPairResult;
  let publicKeyB64: string;
  let reflector: Reflector;

  beforeAll(async () => {
    // Generate real Ed25519 keypair
    keyPair = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
    const spkiPem = await jose.exportSPKI(keyPair.publicKey);
    publicKeyB64 = Buffer.from(spkiPem, 'utf8').toString('base64');
    process.env.JWT_PUBLIC_KEY = publicKeyB64;
  });

  beforeEach(() => {
    reflector = new Reflector();
  });

  const createMockContext = (options: {
    headers?: Record<string, string>;
    user?: any;
    handlerMeta?: Record<string, any>;
    classMeta?: Record<string, any>;
  }): ExecutionContext => {
    const handler = () => {};
    const classTarget = class {};

    const req: any = {
      headers: options.headers || {},
      user: options.user,
    };

    jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key: any) => {
      if (options.handlerMeta && key in options.handlerMeta) {
        return options.handlerMeta[key];
      }
      if (options.classMeta && key in options.classMeta) {
        return options.classMeta[key];
      }
      return undefined;
    });

    return {
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => ({}),
        getNext: () => ({}),
      }),
      getHandler: () => handler,
      getClass: () => classTarget,
    } as unknown as ExecutionContext;
  };

  const signToken = async (
    payload: any,
    options: {
      issuer?: string;
      audience?: string;
      expiration?: string | number;
      key?: any;
    } = {},
  ) => {
    const jwt = new jose.SignJWT(payload)
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer(options.issuer ?? 'xconnect-auth')
      .setAudience(options.audience ?? 'xconnect')
      .setSubject(payload.sub ?? 'test-user-id');

    if (options.expiration !== undefined) {
      jwt.setExpirationTime(options.expiration);
    } else {
      jwt.setExpirationTime('10m');
    }

    return await jwt.sign(options.key ?? keyPair.privateKey);
  };

  describe('AuthGuard', () => {
    let guard: AuthGuard;

    beforeEach(() => {
      guard = new AuthGuard(reflector);
    });

    it('should allow access without a token if route is marked @Public()', async () => {
      const ctx = createMockContext({
        handlerMeta: { [IS_PUBLIC_KEY]: true },
      });

      const canActivate = await guard.canActivate(ctx);
      expect(canActivate).toBe(true);
    });

    it('should throw 401 if authorization header is missing on protected route', async () => {
      const ctx = createMockContext({});

      await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
    });

    it('should throw 401 if authorization header is not Bearer', async () => {
      const ctx = createMockContext({
        headers: { authorization: 'Basic some-credentials' },
      });

      await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
    });

    it('should throw 401 if token signature is invalid', async () => {
      const foreignKeyPair = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
      const token = await signToken(
        { sub: 'user-1', role: Role.STUDENT, scope: TokenScope.FULL },
        { key: foreignKeyPair.privateKey },
      );

      const ctx = createMockContext({
        headers: { authorization: `Bearer ${token}` },
      });

      await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
    });

    it('should throw 401 if token is expired', async () => {
      const token = await signToken(
        { sub: 'user-1', role: Role.STUDENT, scope: TokenScope.FULL },
        { expiration: '-1s' },
      );

      const ctx = createMockContext({
        headers: { authorization: `Bearer ${token}` },
      });

      await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
    });

    it('should throw 401 if issuer or audience is invalid', async () => {
      const wrongIssuerToken = await signToken(
        { sub: 'user-1', role: Role.STUDENT, scope: TokenScope.FULL },
        { issuer: 'wrong-issuer' },
      );

      const ctx = createMockContext({
        headers: { authorization: `Bearer ${wrongIssuerToken}` },
      });

      await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
    });

    it('should attach user payload to request and allow valid token', async () => {
      const token = await signToken({
        sub: 'student-uuid-1',
        role: Role.STUDENT,
        scope: TokenScope.FULL,
      });

      const ctx = createMockContext({
        headers: { authorization: `Bearer ${token}` },
      });

      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);

      const req = ctx.switchToHttp().getRequest();
      expect(req.user).toEqual({
        userId: 'student-uuid-1',
        role: Role.STUDENT,
        scope: TokenScope.FULL,
      });
    });

    it('should reject a token with admin audience with 401 when configured with default audience', async () => {
      const adminToken = await signToken(
        { sub: 'admin-uuid-1', role: Role.SUPER_ADMIN, scope: TokenScope.FULL },
        { audience: TOKEN_AUDIENCE.ADMIN },
      );

      const ctx = createMockContext({
        headers: { authorization: `Bearer ${adminToken}` },
      });

      await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
    });

    it('should accept a token with admin audience and reject default audience when configured with admin audience', async () => {
      const adminGuard = new AuthGuard(reflector, { audience: TOKEN_AUDIENCE.ADMIN });

      const adminToken = await signToken(
        { sub: 'admin-uuid-1', role: Role.SUPER_ADMIN, scope: TokenScope.FULL },
        { audience: TOKEN_AUDIENCE.ADMIN },
      );

      const validCtx = createMockContext({
        headers: { authorization: `Bearer ${adminToken}` },
      });
      const result = await adminGuard.canActivate(validCtx);
      expect(result).toBe(true);
      expect(validCtx.switchToHttp().getRequest().user.userId).toBe('admin-uuid-1');

      // The other audience token must be rejected with 401
      const defaultToken = await signToken(
        { sub: 'user-uuid-1', role: Role.STUDENT, scope: TokenScope.FULL },
        { audience: TOKEN_AUDIENCE.DEFAULT },
      );
      const invalidCtx = createMockContext({
        headers: { authorization: `Bearer ${defaultToken}` },
      });
      await expect(adminGuard.canActivate(invalidCtx)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('ScopeGuard', () => {
    let guard: ScopeGuard;

    beforeEach(() => {
      guard = new ScopeGuard(reflector);
    });

    it('should allow public routes regardless of scope', () => {
      const ctx = createMockContext({
        handlerMeta: { [IS_PUBLIC_KEY]: true },
        user: { userId: '1', role: Role.STUDENT, scope: TokenScope.PASSWORD_CHANGE },
      });

      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('should allow full scope tokens on any route', () => {
      const ctx = createMockContext({
        user: { userId: '1', role: Role.STUDENT, scope: TokenScope.FULL },
      });

      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('should reject password-change scope with 403 on routes without @AllowPasswordChangeScope()', () => {
      const ctx = createMockContext({
        user: { userId: '1', role: Role.STUDENT, scope: TokenScope.PASSWORD_CHANGE },
      });

      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    });

    it('should allow password-change scope on routes marked with @AllowPasswordChangeScope()', () => {
      const ctx = createMockContext({
        handlerMeta: { [ALLOW_PASSWORD_CHANGE_SCOPE_KEY]: true },
        user: { userId: '1', role: Role.STUDENT, scope: TokenScope.PASSWORD_CHANGE },
      });

      expect(guard.canActivate(ctx)).toBe(true);
    });
  });

  describe('RolesGuard', () => {
    let guard: RolesGuard;

    beforeEach(() => {
      guard = new RolesGuard(reflector);
    });

    it('should allow public routes', () => {
      const ctx = createMockContext({
        handlerMeta: { [IS_PUBLIC_KEY]: true, [ROLES_KEY]: [Role.TEACHER] },
        user: { userId: '1', role: Role.STUDENT, scope: TokenScope.FULL },
      });

      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('should allow routes without @Roles restriction', () => {
      const ctx = createMockContext({
        user: { userId: '1', role: Role.STUDENT, scope: TokenScope.FULL },
      });

      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('should allow if user has matching role', () => {
      const ctx = createMockContext({
        handlerMeta: { [ROLES_KEY]: [Role.TEACHER, Role.STUDENT] },
        user: { userId: '1', role: Role.STUDENT, scope: TokenScope.FULL },
      });

      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('should throw 403 if user role does not match', () => {
      const ctx = createMockContext({
        handlerMeta: { [ROLES_KEY]: [Role.TEACHER] },
        user: { userId: '1', role: Role.STUDENT, scope: TokenScope.FULL },
      });

      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    });

    it('should throw 403 if user is missing on role-protected route', () => {
      const ctx = createMockContext({
        handlerMeta: { [ROLES_KEY]: [Role.TEACHER] },
      });

      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    });

    describe('with defaultRoles configured', () => {
      let defaultRoleGuard: RolesGuard;

      beforeEach(() => {
        defaultRoleGuard = new RolesGuard(reflector, {
          defaultRoles: [Role.SUPER_ADMIN],
        });
      });

      it('should allow routes marked @Public() even with defaultRoles', () => {
        const ctx = createMockContext({
          handlerMeta: { [IS_PUBLIC_KEY]: true },
        });

        expect(defaultRoleGuard.canActivate(ctx)).toBe(true);
      });

      it('should enforce defaultRoles on routes without explicit @Roles()', () => {
        const allowedCtx = createMockContext({
          user: { userId: 'admin-1', role: Role.SUPER_ADMIN, scope: TokenScope.FULL },
        });
        expect(defaultRoleGuard.canActivate(allowedCtx)).toBe(true);

        const deniedCtx = createMockContext({
          user: { userId: 'student-1', role: Role.STUDENT, scope: TokenScope.FULL },
        });
        expect(() => defaultRoleGuard.canActivate(deniedCtx)).toThrow(ForbiddenException);

        const noUserCtx = createMockContext({});
        expect(() => defaultRoleGuard.canActivate(noUserCtx)).toThrow(ForbiddenException);
      });

      it('should let explicit @Roles() override defaultRoles', () => {
        const ctx = createMockContext({
          handlerMeta: { [ROLES_KEY]: [Role.TEACHER] },
          user: { userId: 'teacher-1', role: Role.TEACHER, scope: TokenScope.FULL },
        });
        expect(defaultRoleGuard.canActivate(ctx)).toBe(true);

        const adminCtx = createMockContext({
          handlerMeta: { [ROLES_KEY]: [Role.TEACHER] },
          user: { userId: 'admin-1', role: Role.SUPER_ADMIN, scope: TokenScope.FULL },
        });
        expect(() => defaultRoleGuard.canActivate(adminCtx)).toThrow(ForbiddenException);
      });
    });
  });
});

