// `pnpm seed:admin`. Reads DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD only. Never prints the password.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../db/generated/client.js';
import { seedAdmin } from '../modules/auth/seed-admin.js';

const { DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!DATABASE_URL || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error('seed:admin needs DATABASE_URL, ADMIN_EMAIL and ADMIN_PASSWORD in the environment');
  process.exit(1);
}
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });
try {
  const r = await seedAdmin(db, ADMIN_EMAIL, ADMIN_PASSWORD);
  console.log(r === 'created' ? 'Admin created. Remove ADMIN_EMAIL and ADMIN_PASSWORD from your env now.' : 'An admin already exists; nothing changed. Remove ADMIN_EMAIL and ADMIN_PASSWORD from your env.');
} catch (e) {
  console.error(e instanceof Error ? e.message : 'seed failed');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
