import type { PrismaClient } from '../../db/generated/client.js';
import { hashPassword } from './passwords.js';

/** Creates the first admin. No-op when any admin exists, so re-running (or leaving the env vars set) is safe. */
export async function seedAdmin(db: PrismaClient, email: string, password: string): Promise<'created' | 'exists'> {
  const e = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error('ADMIN_EMAIL is not a valid email');
  if (password.length < 12) throw new Error('ADMIN_PASSWORD must be at least 12 characters');
  if ((await db.user.count({ where: { role: 'admin' } })) > 0) return 'exists';
  await db.user.create({ data: { email: e, passwordHash: await hashPassword(password), role: 'admin' } });
  return 'created';
}
