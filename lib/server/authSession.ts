import { createHmac, timingSafeEqual } from 'crypto';

export const SESSION_COOKIE_NAME = 'dv_session';

/** 30 days */
export const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function signSession(secret: string): string {
  const exp = Date.now() + SESSION_MAX_AGE_MS;
  const sig = createHmac('sha256', secret).update(String(exp)).digest('base64url');
  return `${exp}.${sig}`;
}

export function verifySessionToken(token: string | undefined, secret: string): boolean {
  if (!token || !secret) return false;
  const lastDot = token.lastIndexOf('.');
  if (lastDot <= 0) return false;
  const expStr = token.slice(0, lastDot);
  const sig = token.slice(lastDot + 1);
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const expected = createHmac('sha256', secret).update(expStr).digest('base64url');
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function readCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return part.slice(idx + 1).trim();
  }
  return undefined;
}

export function sessionCookieFlags(): { secure: boolean; maxAgeSec: number } {
  const secure = process.env.VERCEL_ENV === 'production';
  return { secure, maxAgeSec: Math.floor(SESSION_MAX_AGE_MS / 1000) };
}

export function buildSetSessionCookie(value: string): string {
  const { secure, maxAgeSec } = sessionCookieFlags();
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearSessionCookie(): string {
  const { secure } = sessionCookieFlags();
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}
