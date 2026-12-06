import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import pg from 'pg';

/** Superuser URL of a pgvector server; DB suites skip when unset. */
export const TEST_DB_ADMIN_URL = process.env.TEST_DATABASE_URL;

/** Fresh migrated database on the test server. Call drop() in afterAll. */
export async function createTestDb(prefix = 'ax_test'): Promise<{ url: string; drop: () => Promise<void> }> {
  const name = `${prefix}_${randomBytes(4).toString('hex')}`;
  const admin = new pg.Client({ connectionString: TEST_DB_ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const u = new URL(TEST_DB_ADMIN_URL ?? '');
  u.pathname = `/${name}`;
  const url = u.toString();
  const r = spawnSync('npx', ['prisma', 'migrate', 'deploy'], { env: { ...process.env, DATABASE_URL: url }, encoding: 'utf8', shell: true });
  if (r.status !== 0) throw new Error(`migrate failed: ${r.stdout}${r.stderr}`);
  return {
    url,
    drop: async () => {
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await admin.end();
    },
  };
}
