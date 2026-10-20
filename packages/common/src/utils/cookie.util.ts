import { Response } from 'express';

export interface RefreshCookieConfig {
  cookieName?: string;
  sameSite?: 'lax' | 'strict' | 'none';
  secure?: boolean;
  maxAgeMs?: number;
  path?: string;
  domain?: string;
}

export interface RefreshCookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax' | 'strict' | 'none';
  path: string;
  maxAge?: number;
  domain?: string;
}

export function getRefreshCookieName(config?: RefreshCookieConfig): string {
  return (
    config?.cookieName ||
    process.env.COOKIE_NAME ||
    process.env.REFRESH_COOKIE_NAME ||
    'xc_refresh'
  );
}

export function getRefreshCookieOptions(config?: RefreshCookieConfig): RefreshCookieOptions {
  const isProd = process.env.NODE_ENV === 'production';
  const sameSiteEnv = (config?.sameSite || process.env.COOKIE_SAMESITE || 'lax').toLowerCase();
  const sameSite: 'lax' | 'strict' | 'none' =
    sameSiteEnv === 'strict' ? 'strict' : sameSiteEnv === 'none' ? 'none' : 'lax';

  const secure =
    config?.secure !== undefined
      ? config.secure
      : process.env.COOKIE_SECURE !== undefined
        ? process.env.COOKIE_SECURE === 'true'
        : isProd;

  const defaultLifetimeMs = 7 * 24 * 60 * 60 * 1000; // 7 days default
  const maxAge =
    config?.maxAgeMs !== undefined
      ? config.maxAgeMs
      : process.env.COOKIE_MAX_AGE_MS
        ? parseInt(process.env.COOKIE_MAX_AGE_MS, 10)
        : defaultLifetimeMs;

  const path = config?.path || '/auth';

  const options: RefreshCookieOptions = {
    httpOnly: true,
    secure,
    sameSite,
    path,
    maxAge,
  };

  if (config?.domain) {
    options.domain = config.domain;
  }

  return options;
}

export function getClearCookieOptions(
  config?: RefreshCookieConfig,
): Omit<RefreshCookieOptions, 'maxAge'> {
  const options = getRefreshCookieOptions(config);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { maxAge, ...clearOptions } = options;
  return clearOptions;
}

export function setRefreshCookie(
  res: Response,
  token: string,
  config?: RefreshCookieConfig,
): void {
  const name = getRefreshCookieName(config);
  const options = getRefreshCookieOptions(config);
  res.cookie(name, token, options);
}

export function clearRefreshCookie(res: Response, config?: RefreshCookieConfig): void {
  const name = getRefreshCookieName(config);
  const options = getClearCookieOptions(config);
  res.clearCookie(name, options);
}
