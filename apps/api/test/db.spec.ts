import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { PrismaClient } from '../src/db/generated/client.js';

// Needs a Postgres+pgvector server; TEST_DATABASE_URL = superuser URL of any db on it. Skipped when unset.
const admin = process.env.TEST_DATABASE_URL;

describe.skipIf(!admin)('db baseline migration (fresh throwaway DB)', () => {
  const name = `ax_t004_${randomBytes(4).toString('hex')}`;
  const url = new URL(admin ?? 'postgresql://x');
  const adminClient = new pg.Client({ connectionString: admin });
  let dbUrl = '';
  let sql: pg.Client;
  let prisma: PrismaClient;

  beforeAll(async () => {
    await adminClient.connect();
    await adminClient.query(`CREATE DATABASE ${name}`);
    url.pathname = `/${name}`;
    dbUrl = url.toString();
    const r = spawnSync('npx', ['prisma', 'migrate', 'deploy'], {
      env: { ...process.env, DATABASE_URL: dbUrl },
      encoding: 'utf8',
      shell: true,
    });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    sql = new pg.Client({ connectionString: dbUrl });
    await sql.connect();
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl }) });
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    await sql?.end();
    await adminClient.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await adminClient.end();
  });

  const mkUser = (email: string) => prisma.user.create({ data: { email, passwordHash: 'h' } });
  const soon = () => new Date(Date.now() + 86_400_000);

  it('has the vector extension and a second deploy is a no-op', async () => {
    const r = await sql.query("SELECT 1 FROM pg_extension WHERE extname='vector'");
    expect(r.rowCount).toBe(1);
    const again = spawnSync('npx', ['prisma', 'migrate', 'deploy'], { env: { ...process.env, DATABASE_URL: dbUrl }, encoding: 'utf8', shell: true });
    expect(again.status).toBe(0);
  });

  it('every table has timestamps and user ownership', async () => {
    const r = await sql.query(
      `SELECT table_name, array_agg(column_name::text) cols FROM information_schema.columns
       WHERE table_schema='public' AND table_name <> '_prisma_migrations' GROUP BY table_name`,
    );
    const owner: Record<string, string> = { users: 'id', refresh_tokens: 'user_id', invites: 'created_by', profiles: 'user_id', audit_log: 'user_id', resume_uploads: 'user_id' };
    expect(r.rows.map((x) => x.table_name).sort()).toEqual(Object.keys(owner).sort());
    for (const row of r.rows) {
      expect(row.cols).toEqual(expect.arrayContaining(['id', 'created_at', 'updated_at', owner[row.table_name]]));
    }
  });

  it('email and invite code_hash are unique', async () => {
    const u = await mkUser('a@x.test');
    await expect(mkUser('a@x.test')).rejects.toThrow();
    await prisma.invite.create({ data: { codeHash: 'c1', createdBy: u.id, expiresAt: soon() } });
    await expect(prisma.invite.create({ data: { codeHash: 'c1', createdBy: u.id, expiresAt: soon() } })).rejects.toThrow();
  });

  it('deleting a user cascades tokens, invites, profile; audit row survives unlinked', async () => {
    const u = await mkUser('b@x.test');
    await prisma.refreshToken.create({ data: { userId: u.id, tokenHash: 't1', familyId: crypto.randomUUID(), expiresAt: soon() } });
    await prisma.invite.create({ data: { codeHash: 'c2', createdBy: u.id, expiresAt: soon() } });
    await prisma.profile.create({ data: { userId: u.id } });
    await expect(prisma.profile.create({ data: { userId: u.id } })).rejects.toThrow();
    await prisma.auditLog.create({ data: { userId: u.id, action: 'login' } });
    await prisma.user.delete({ where: { id: u.id } });
    expect(await prisma.refreshToken.count({ where: { userId: u.id } })).toBe(0);
    expect(await prisma.invite.count({ where: { createdBy: u.id } })).toBe(0);
    expect(await prisma.profile.count({ where: { userId: u.id } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: 'login', userId: null } })).toBe(1);
  });
});
