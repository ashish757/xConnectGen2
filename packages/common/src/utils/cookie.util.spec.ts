import {
  clearRefreshCookie,
  getClearCookieOptions,
  getRefreshCookieName,
  getRefreshCookieOptions,
  setRefreshCookie,
} from './cookie.util';

describe('Cookie Utilities', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, NODE_ENV: 'test' };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('getRefreshCookieName', () => {
    it('returns default cookie name when not configured', () => {
      delete process.env.COOKIE_NAME;
      delete process.env.REFRESH_COOKIE_NAME;
      expect(getRefreshCookieName()).toBe('xc_refresh');
    });

    it('returns name from env', () => {
      process.env.REFRESH_COOKIE_NAME = 'custom_refresh';
      expect(getRefreshCookieName()).toBe('custom_refresh');
    });

    it('returns name from config over env', () => {
      process.env.REFRESH_COOKIE_NAME = 'custom_refresh';
      expect(getRefreshCookieName({ cookieName: 'admin_refresh' })).toBe('admin_refresh');
    });
  });

  describe('getRefreshCookieOptions', () => {
    it('returns default options', () => {
      const options = getRefreshCookieOptions();
      expect(options.httpOnly).toBe(true);
      expect(options.sameSite).toBe('lax');
      expect(options.path).toBe('/auth');
      expect(options.secure).toBe(false); // NODE_ENV !== 'production'
      expect(options.maxAge).toBe(7 * 24 * 60 * 60 * 1000);
    });

    it('respects configuration overrides', () => {
      const options = getRefreshCookieOptions({
        sameSite: 'strict',
        secure: true,
        path: '/admin/auth',
        maxAgeMs: 3600000,
        domain: 'example.com',
      });
      expect(options.httpOnly).toBe(true);
      expect(options.sameSite).toBe('strict');
      expect(options.secure).toBe(true);
      expect(options.path).toBe('/admin/auth');
      expect(options.maxAge).toBe(3600000);
      expect(options.domain).toBe('example.com');
    });
  });

  describe('getClearCookieOptions', () => {
    it('returns options without maxAge', () => {
      const clearOptions = getClearCookieOptions();
      expect(clearOptions.httpOnly).toBe(true);
      expect(clearOptions.path).toBe('/auth');
      expect((clearOptions as any).maxAge).toBeUndefined();
    });
  });

  describe('setRefreshCookie and clearRefreshCookie', () => {
    it('invokes res.cookie with configured name and options', () => {
      const mockRes: any = {
        cookie: jest.fn(),
        clearCookie: jest.fn(),
      };
      setRefreshCookie(mockRes, 'token123', { cookieName: 'test_cookie' });
      expect(mockRes.cookie).toHaveBeenCalledWith(
        'test_cookie',
        'token123',
        expect.objectContaining({ httpOnly: true }),
      );
    });

    it('invokes res.clearCookie with configured name and options', () => {
      const mockRes: any = {
        cookie: jest.fn(),
        clearCookie: jest.fn(),
      };
      clearRefreshCookie(mockRes, { cookieName: 'test_cookie' });
      expect(mockRes.clearCookie).toHaveBeenCalledWith(
        'test_cookie',
        expect.objectContaining({ httpOnly: true }),
      );
    });
  });
});
