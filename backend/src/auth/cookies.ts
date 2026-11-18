import { CookieOptions, Response } from 'express';
import { AppConfig } from '../config/configuration';

export const ACCESS_COOKIE = 'mella_at';
export const REFRESH_COOKIE = 'mella_rt';
/** Non-secret marker so the Next.js edge middleware can redirect quickly. Real auth is always server-side. */
export const FLAG_COOKIE = 'mella_auth';
export const REFRESH_PATH = '/api/v1/auth';

function base(config: AppConfig, path: string): CookieOptions {
  return { httpOnly: true, secure: config.cookieSecure, sameSite: config.cookieSameSite, domain: config.cookieDomain, path };
}

export function setAuthCookies(
  res: Response, config: AppConfig,
  tokens: { accessToken: string; refreshToken: string }, session: { expiresAt: Date; rememberMe: boolean },
) {
  const persistent = session.rememberMe ? { expires: session.expiresAt } : {};
  res.cookie(ACCESS_COOKIE, tokens.accessToken, { ...base(config, '/'), maxAge: config.accessTokenTtlSeconds * 1000 });
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, { ...base(config, REFRESH_PATH), ...persistent });
  res.cookie(FLAG_COOKIE, '1', { ...base(config, '/'), ...persistent });
}

export function clearAuthCookies(res: Response, config: AppConfig) {
  res.clearCookie(ACCESS_COOKIE, base(config, '/'));
  res.clearCookie(REFRESH_COOKIE, base(config, REFRESH_PATH));
  res.clearCookie(FLAG_COOKIE, base(config, '/'));
}
