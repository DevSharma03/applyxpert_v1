import type { Request, Response } from 'express';
import { ACCESS_COOKIE, ACCESS_TTL_S, CSRF_COOKIE, REFRESH_COOKIE, REFRESH_PATH, REFRESH_TTL_S } from './auth.constants.js';

export function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return undefined; // malformed %-escape
      }
    }
  }
  return undefined;
}

export function setSessionCookies(res: Response, secure: boolean, t: { access: string; refresh: string; csrf: string }): void {
  const base = { secure, sameSite: 'lax' as const };
  res.cookie(ACCESS_COOKIE, t.access, { ...base, httpOnly: true, path: '/', maxAge: ACCESS_TTL_S * 1000 });
  res.cookie(REFRESH_COOKIE, t.refresh, { ...base, httpOnly: true, path: REFRESH_PATH, maxAge: REFRESH_TTL_S * 1000 });
  res.cookie(CSRF_COOKIE, t.csrf, { ...base, httpOnly: false, path: '/', maxAge: REFRESH_TTL_S * 1000 }); // JS must read it
}

export function clearSessionCookies(res: Response, secure: boolean): void {
  const base = { secure, sameSite: 'lax' as const };
  res.clearCookie(ACCESS_COOKIE, { ...base, httpOnly: true, path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...base, httpOnly: true, path: REFRESH_PATH });
  res.clearCookie(CSRF_COOKIE, { ...base, path: '/' });
}
