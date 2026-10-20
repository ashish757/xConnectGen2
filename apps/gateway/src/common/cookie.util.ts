import { CookieOptions } from 'express';

export function getRefreshCookieName(): string {
  return process.env.COOKIE_NAME || process.env.REFRESH_COOKIE_NAME || 'xc_refresh';
}

export function getRefreshCookieOptions(): CookieOptions {
  const isProd = process.env.NODE_ENV === 'production';
  const sameSiteEnv = (process.env.COOKIE_SAMESITE || 'lax').toLowerCase();
  const sameSite: 'lax' | 'strict' | 'none' =
    sameSiteEnv === 'strict' ? 'strict' : sameSiteEnv === 'none' ? 'none' : 'lax';

  const secure =
    process.env.COOKIE_SECURE !== undefined
      ? process.env.COOKIE_SECURE === 'true'
      : isProd;

  const defaultLifetimeMs = 7 * 24 * 60 * 60 * 1000; // 7 days default
  const maxAge = process.env.COOKIE_MAX_AGE_MS
    ? parseInt(process.env.COOKIE_MAX_AGE_MS, 10)
    : defaultLifetimeMs;

  return {
    httpOnly: true,
    secure,
    sameSite,
    path: '/auth',
    maxAge,
  };
}

export function getClearCookieOptions(): CookieOptions {
  const options = getRefreshCookieOptions();
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { maxAge, ...clearOptions } = options;
  return clearOptions;
}
