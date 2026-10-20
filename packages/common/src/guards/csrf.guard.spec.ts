import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { CsrfGuard } from './csrf.guard';

describe('CsrfGuard', () => {
  function createMockContext(headers: Record<string, string>): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: <T = any>() => ({ headers }) as unknown as T,
        getResponse: jest.fn(),
        getNext: jest.fn(),
      }),
      getHandler: jest.fn(),
      getClass: jest.fn(),
    } as unknown as ExecutionContext;
  }

  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, CORS_ORIGINS: 'http://localhost:5173,http://localhost:3000' };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('allows request with valid Origin and default X-Requested-With header', () => {
    const guard = new CsrfGuard();
    const context = createMockContext({
      origin: 'http://localhost:5173',
      'x-requested-with': 'xconnect-web',
    });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('throws 403 if Origin header is missing', () => {
    const guard = new CsrfGuard();
    const context = createMockContext({
      'x-requested-with': 'xconnect-web',
    });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('throws 403 if Origin header is not allowed', () => {
    const guard = new CsrfGuard();
    const context = createMockContext({
      origin: 'http://evil.com',
      'x-requested-with': 'xconnect-web',
    });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('throws 403 if X-Requested-With header is missing or wrong', () => {
    const guard = new CsrfGuard();
    const context = createMockContext({
      origin: 'http://localhost:5173',
      'x-requested-with': 'other-app',
    });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('respects custom configuration for allowedOrigins and requiredHeaderValue', () => {
    const guard = new CsrfGuard({
      allowedOrigins: ['http://localhost:5174'],
      requiredHeaderValue: 'xconnect-admin',
    });

    const validContext = createMockContext({
      origin: 'http://localhost:5174',
      'x-requested-with': 'xconnect-admin',
    });
    expect(guard.canActivate(validContext)).toBe(true);

    const wrongOriginContext = createMockContext({
      origin: 'http://localhost:5173',
      'x-requested-with': 'xconnect-admin',
    });
    expect(() => guard.canActivate(wrongOriginContext)).toThrow(ForbiddenException);

    const wrongHeaderContext = createMockContext({
      origin: 'http://localhost:5174',
      'x-requested-with': 'xconnect-web',
    });
    expect(() => guard.canActivate(wrongHeaderContext)).toThrow(ForbiddenException);
  });
});
