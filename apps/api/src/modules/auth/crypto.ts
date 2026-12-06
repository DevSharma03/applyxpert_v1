import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Keyed hash for stored tokens/invites/IPs: a DB leak alone cannot be brute-forced or matched. */
export const hmac = (key: string, value: string): string => createHmac('sha256', key).update(value).digest('hex');
export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
