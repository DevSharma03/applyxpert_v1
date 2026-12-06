import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import { SignJWT } from 'jose';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { goodEnv } from '../src/core/config/env.spec.js';
import { PrismaClient } from '../src/db/generated/client.js';
import { hmac } from '../src/modules/auth/crypto.js';
import { hashPassword } from '../src/modules/auth/passwords.js';
import { seedAdmin } from '../src/modules/auth/seed-admin.js';
import { createTestDb, TEST_DB_ADMIN_URL } from './helpers/testdb.js';

const PW = 'correct horse battery';
type Jar = Record<string, string>;
const jarOf = (res: request.Response): Jar => {
  const out: Jar = {};
  for (const c of (res.headers['set-cookie'] as unknown as string[] | undefined) ?? []) {
    const [kv] = c.split(';');
    const i = kv!.indexOf('=');
    out[kv!.slice(0, i)] = kv!.slice(i + 1);
  }
  return out;
};
const cookie = (j: Jar) => Object.entries(j).map(([k, v]) => `${k}=${v}`).join('; ');

describe.skipIf(!TEST_DB_ADMIN_URL)('auth e2e (throwaway Postgres)', () => {
  let db: Awaited<ReturnType<typeof createTestDb>>;
  let prisma: PrismaClient;
  const boots: INestApplication[] = [];

  async function boot(extra: Record<string, string> = {}) {
    Object.assign(process.env, goodEnv, { NODE_ENV: 'test', LOG_LEVEL: 'silent', DATABASE_URL: db.url, RATE_LIMIT_PER_MIN: '1000', AUTH_RATE_LIMIT_PER_MIN: '1000' }, extra);
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = mod.createNestApplication({ bufferLogs: false });
    configureApp(app);
    await app.init();
    boots.push(app);
    return app;
  }

  beforeAll(async () => {
    db = await createTestDb('ax_t006');
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: db.url }) });
  }, 120_000);
  afterAll(async () => {
    for (const a of boots) await a.close();
    await prisma.$disconnect();
    await db.drop();
  });

  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const login = async (email: string, password = PW) => {
    const res = await http().post('/api/v1/auth/login').send({ email, password });
    return { res, jar: jarOf(res) };
  };
  /** authenticated mutating call with matching CSRF header */
  const authed = (m: 'post' | 'delete' | 'get', path: string, jar: Jar) => {
    const r = http()[m](`/api/v1${path}`).set('cookie', cookie(jar));
    return m === 'get' ? r : r.set('x-csrf-token', jar.ax_csrf ?? '');
  };
  const mkUser = async (email: string, role: 'admin' | 'user' = 'user') =>
    prisma.user.create({ data: { email, passwordHash: await hashPassword(PW), role } });
  const mkInvite = async (createdBy: string, code: string, expiresAt = new Date(Date.now() + 3_600_000)) =>
    prisma.invite.create({ data: { codeHash: hmac(goodEnv.JWT_REFRESH_SECRET, code), createdBy, expiresAt } });

  let admin: { id: string };
  let adminJar: Jar;
  beforeAll(async () => {
    app = await boot();
    admin = await mkUser('admin@x.test', 'admin');
    adminJar = (await login('admin@x.test')).jar;
  }, 60_000);

  describe('registration', () => {
    const reg = (email: string, inviteCode: string, password = PW) => http().post('/api/v1/auth/register').send({ email, password, inviteCode });

    it('fails without a valid invite, with one generic error', async () => {
      await mkInvite(admin.id, 'expired-code', new Date(Date.now() - 1000));
      const bodies = [];
      for (const code of ['nope', 'expired-code']) {
        const res = await reg('r1@x.test', code).expect(400);
        expect(res.headers['content-type']).toMatch(/problem\+json/);
        bodies.push(res.body.code);
      }
      expect(new Set(bodies)).toEqual(new Set(['registration_failed']));
      await http().post('/api/v1/auth/register').send({ email: 'r1@x.test', password: PW }).expect(400);
      expect(await prisma.user.count({ where: { email: 'r1@x.test' } })).toBe(0);
    });

    it('two simultaneous registers with one invite: exactly one 201', async () => {
      await mkInvite(admin.id, 'race-code');
      const rs = await Promise.all([reg('race1@x.test', 'race-code'), reg('race2@x.test', 'race-code')]);
      expect(rs.map((r) => r.status).sort()).toEqual([201, 400]);
      expect(await prisma.user.count({ where: { email: { in: ['race1@x.test', 'race2@x.test'] } } })).toBe(1);
    });

    it('rejects short passwords', async () => {
      await mkInvite(admin.id, 'short-pw');
      await reg('r2@x.test', 'short-pw', 'short').expect(400);
    });

    it('succeeds once; code is single-use, stored hashed, cookies are hardened', async () => {
      await mkInvite(admin.id, 'good-code');
      const ok = await reg('New@X.test', 'good-code').expect(201);
      expect(ok.body.user).toMatchObject({ email: 'new@x.test', role: 'user' });
      const raw = (ok.headers['set-cookie'] as unknown as string[]).join('\n');
      expect(raw).toMatch(/ax_at=[^;]+;.*HttpOnly/i);
      expect(raw).toMatch(/Secure/i);
      expect(raw).toMatch(/SameSite=Lax/i);
      const inv = await prisma.invite.findFirstOrThrow({ where: { codeHash: hmac(goodEnv.JWT_REFRESH_SECRET, 'good-code') } });
      expect(inv.usedBy).toBe(ok.body.user.id);
      expect(inv.codeHash).not.toContain('good-code');
      await reg('other@x.test', 'good-code').expect(400);
      await reg('new@x.test', 'good-code').expect(400);
    });

    it('a taken email does not burn the invite', async () => {
      await mkInvite(admin.id, 'burn-test');
      await reg('admin@x.test', 'burn-test').expect(400);
      expect((await prisma.invite.findFirstOrThrow({ where: { codeHash: hmac(goodEnv.JWT_REFRESH_SECRET, 'burn-test') } })).usedAt).toBeNull();
    });
  });

  describe('login, /me, csrf, audit', () => {
    it('generic failure for wrong password and unknown email', async () => {
      await mkUser('l1@x.test');
      const a = await login('l1@x.test', 'wrong password!!');
      const b = await login('ghost@x.test', 'wrong password!!');
      expect(a.res.status).toBe(401);
      expect(b.res.status).toBe(401);
      expect(a.res.body).toEqual({ ...b.res.body, request_id: a.res.body.request_id, instance: a.res.body.instance });
      expect(a.res.body.code).toBe('invalid_credentials');
      expect(Object.keys(a.jar)).toHaveLength(0);
    });

    it('/me needs auth and returns only the caller', async () => {
      await http().get('/api/v1/me').expect(401);
      const u = await mkUser('me1@x.test');
      const { jar } = await login('me1@x.test');
      const res = await authed('get', '/me', jar).expect(200);
      expect(res.body).toMatchObject({ id: u.id, email: 'me1@x.test', role: 'user' });
      expect(JSON.stringify(res.body)).not.toMatch(/hash|password/i);
    });

    it('rejects expired and wrongly signed access tokens', async () => {
      const u = await mkUser('exp1@x.test');
      const mk = (secret: string, exp: number) =>
        new SignJWT({ role: 'user' }).setProtectedHeader({ alg: 'HS256' }).setIssuer('applyxpert-api').setAudience('applyxpert-web').setSubject(u.id).setIssuedAt(exp - 900).setExpirationTime(exp).sign(new TextEncoder().encode(secret));
      const now = Math.floor(Date.now() / 1000);
      await http().get('/api/v1/me').set('cookie', `ax_at=${await mk(goodEnv.JWT_ACCESS_SECRET, now - 10)}`).expect(401);
      await http().get('/api/v1/me').set('cookie', `ax_at=${await mk('z'.repeat(43), now + 600)}`).expect(401);
      await http().get('/api/v1/me').set('cookie', `ax_at=${await mk(goodEnv.JWT_ACCESS_SECRET, now + 600)}`).expect(200);
      const noAud = await new SignJWT({ role: 'user' }).setProtectedHeader({ alg: 'HS256' }).setSubject(u.id).setExpirationTime(now + 600).sign(new TextEncoder().encode(goodEnv.JWT_ACCESS_SECRET));
      await http().get('/api/v1/me').set('cookie', `ax_at=${noAud}`).expect(401);
    });

    it('malformed cookie escape -> 401, not 500', async () => {
      await http().get('/api/v1/me').set('cookie', 'ax_at=%E0%A4%A').expect(401);
    });

    it('roles are re-read from the DB: demoted or deleted admin is cut off at once', async () => {
      const u = await mkUser('dem@x.test', 'admin');
      const { jar } = await login('dem@x.test');
      await authed('post', '/admin/invites', jar).send({}).expect(201);
      await prisma.user.update({ where: { id: u.id }, data: { role: 'user' } });
      await authed('post', '/admin/invites', jar).send({}).expect(403); // JWT still says admin
      await prisma.user.delete({ where: { id: u.id } });
      await authed('post', '/admin/invites', jar).send({}).expect(401);
    });

    it('csrf double-submit on mutations', async () => {
      const { jar } = await login('admin@x.test');
      const r = (h?: string) => {
        const q = http().post('/api/v1/admin/invites').set('cookie', cookie(jar)).send({});
        return h === undefined ? q : q.set('x-csrf-token', h);
      };
      expect((await r()).body.code).toBe('csrf_failed');
      await r('wrong').expect(403);
      await r(jar.ax_csrf).expect(201);
    });

    it('audit rows: ip hashed (hmac), no secrets', async () => {
      await mkUser('au1@x.test');
      await login('au1@x.test', 'bad password here');
      await login('au1@x.test');
      const rows = await prisma.auditLog.findMany({ where: { action: { in: ['login_ok', 'login_fail'] } } });
      expect(rows.some((r) => r.action === 'login_fail')).toBe(true);
      expect(rows.some((r) => r.action === 'login_ok')).toBe(true);
      for (const r of rows) {
        expect(r.ipHash).toMatch(/^[0-9a-f]{64}$/);
        expect(r.ipHash).not.toBe(hmac('', '::ffff:127.0.0.1'));
        expect(JSON.stringify(r)).not.toMatch(/password|127\.0\.0\.1/);
      }
    });
  });

  describe('refresh rotation + reuse detection + logout', () => {
    const refresh = (jar: Jar) => http().post('/api/v1/auth/refresh').set('cookie', cookie(jar)).set('x-csrf-token', jar.ax_csrf ?? '');

    it('rotates; reusing the old token revokes the whole family', async () => {
      await mkUser('rf1@x.test');
      const { jar: j0 } = await login('rf1@x.test');
      const r1 = await refresh(j0).expect(200);
      const j1 = jarOf(r1);
      expect(j1.ax_rt).toBeDefined();
      expect(j1.ax_rt).not.toBe(j0.ax_rt);
      await authed('get', '/me', { ...j0, ...j1 }).expect(200);
      const raced = await refresh(j0).expect(401); // within the grace window: benign race, family kept
      expect(raced.body.code).toBe('invalid_session');
      expect(await prisma.refreshToken.count({ where: { user: { email: 'rf1@x.test' }, revokedAt: null } })).toBe(1);
      expect(await prisma.auditLog.count({ where: { action: 'refresh_race' } })).toBeGreaterThanOrEqual(1);
      await authed('get', '/me', { ...j0, ...j1 }).expect(200);
      await prisma.refreshToken.updateMany({ where: { user: { email: 'rf1@x.test' }, revokedAt: { not: null } }, data: { revokedAt: new Date(Date.now() - 11_000) } });
      const reuse = await refresh(j0).expect(401); // stolen/old token, outside the window
      expect(reuse.headers['set-cookie']).toBeDefined(); // cookies cleared
      await refresh({ ...j0, ...j1 }).expect(401); // legit holder of the newest token is out too
      const fam = await prisma.refreshToken.findMany({ where: { user: { email: 'rf1@x.test' } } });
      expect(fam.length).toBe(2);
      expect(fam.every((t) => t.revokedAt)).toBe(true);
      expect(fam.every((t) => t.tokenHash !== j0.ax_rt && t.tokenHash !== j1.ax_rt)).toBe(true);
      expect(await prisma.auditLog.count({ where: { action: 'refresh_reuse' } })).toBeGreaterThanOrEqual(1);
    });

    it('two simultaneous refreshes with one token: exactly one wins, family survives', async () => {
      await mkUser('cc1@x.test');
      const { jar } = await login('cc1@x.test');
      const rs = await Promise.all([refresh(jar), refresh(jar)]);
      expect(rs.map((r) => r.status).sort()).toEqual([200, 401]);
      expect(await prisma.refreshToken.count({ where: { user: { email: 'cc1@x.test' }, revokedAt: null } })).toBe(1);
    });

    it('missing/garbage refresh -> 401; csrf required', async () => {
      await http().post('/api/v1/auth/refresh').set('x-csrf-token', 'a').set('cookie', 'ax_csrf=a').expect(401);
      await http().post('/api/v1/auth/refresh').set('x-csrf-token', 'a').set('cookie', 'ax_csrf=a; ax_rt=garbage').expect(401);
      await http().post('/api/v1/auth/refresh').set('cookie', 'ax_rt=garbage').expect(403);
    });

    it('logout revokes the family and clears cookies', async () => {
      await mkUser('lo1@x.test');
      const { jar } = await login('lo1@x.test');
      const res = await authed('post', '/auth/logout', jar).expect(204);
      expect((res.headers['set-cookie'] as unknown as string[]).join('\n')).toMatch(/ax_rt=;/);
      await refresh(jar).expect(401);
      expect(await prisma.refreshToken.count({ where: { user: { email: 'lo1@x.test' }, revokedAt: null } })).toBe(0);
    });
  });

  describe('admin invites + roles', () => {
    it('non-admin 403, anonymous 401, admin creates/lists/revokes; code shown once', async () => {
      await mkUser('plain@x.test');
      const { jar: uj } = await login('plain@x.test');
      const denied = await authed('post', '/admin/invites', uj).send({}).expect(403);
      expect(denied.headers['content-type']).toMatch(/problem\+json/);
      await authed('get', '/admin/invites', uj).expect(403);
      await http().get('/api/v1/admin/invites').expect(401);

      const made = await authed('post', '/admin/invites', adminJar).send({ expiresInDays: 3 }).expect(201);
      expect(made.body.code.length).toBeGreaterThanOrEqual(32);
      expect(made.body.id).toBeDefined();
      const stored = await prisma.invite.findUniqueOrThrow({ where: { id: made.body.id } });
      expect(stored.codeHash).not.toContain(made.body.code);
      await authed('post', '/admin/invites', adminJar).send({ expiresInDays: 999 }).expect(400);

      const list = await authed('get', '/admin/invites', adminJar).expect(200);
      const item = list.body.find((i: { id: string }) => i.id === made.body.id);
      expect(item).toBeDefined();
      expect(JSON.stringify(list.body)).not.toContain(made.body.code);
      expect(JSON.stringify(list.body)).not.toContain('codeHash');

      await authed('delete', `/admin/invites/${made.body.id}`, adminJar).expect(204);
      await authed('delete', `/admin/invites/${made.body.id}`, adminJar).expect(404);
      await http().post('/api/v1/auth/register').send({ email: 'z@x.test', password: PW, inviteCode: made.body.code }).expect(400);
    });
  });

  describe('cross-user denial scaffold (R9) - later modules copy this shape', () => {
    it("admin B cannot list or revoke admin A's invites", async () => {
      const a = await mkUser('ca@x.test', 'admin');
      const b = await mkUser('cb@x.test', 'admin');
      const inv = await mkInvite(a.id, 'a-private');
      const { jar: bj } = await login('cb@x.test');
      const list = await authed('get', '/admin/invites', bj).expect(200);
      expect(list.body.map((i: { id: string }) => i.id)).not.toContain(inv.id);
      expect(list.body.every((i: { createdBy?: string }) => i.createdBy === undefined || i.createdBy === b.id)).toBe(true);
      await authed('delete', `/admin/invites/${inv.id}`, bj).expect(404);
      expect(await prisma.invite.count({ where: { id: inv.id } })).toBe(1);
    });

    it("user B's logout cannot revoke user A's session family", async () => {
      await mkUser('sa@x.test');
      await mkUser('sb@x.test');
      const { jar: aj } = await login('sa@x.test');
      const { jar: bj } = await login('sb@x.test');
      await http().post('/api/v1/auth/logout').set('cookie', cookie({ ...bj, ax_rt: aj.ax_rt! })).set('x-csrf-token', bj.ax_csrf ?? '').expect(204);
      expect(await prisma.refreshToken.count({ where: { user: { email: 'sa@x.test' }, revokedAt: null } })).toBe(1);
    });
  });

  describe('throttling and docs policy', () => {
    it('login/register/refresh are throttled stricter than global', async () => {
      const a = await boot({ AUTH_RATE_LIMIT_PER_MIN: '3', RATE_LIMIT_PER_MIN: '1000' });
      const s = () => request(a.getHttpServer());
      for (const path of ['/api/v1/auth/login', '/api/v1/auth/register', '/api/v1/auth/refresh']) {
        const codes: number[] = [];
        for (let i = 0; i < 5; i++) codes.push((await s().post(path).send({ email: 'q@x.test', password: PW, inviteCode: 'x' })).status);
        expect(codes.slice(0, 3).every((c) => c !== 429)).toBe(true);
        expect(codes.slice(3)).toEqual([429, 429]);
      }
      await s().get('/healthz').expect(200);
      await a.close();
    });

    it('/api/docs is not served in production', async () => {
      const a = await boot({ NODE_ENV: 'production' });
      await request(a.getHttpServer()).get('/api/docs-json').expect(404);
      await request(a.getHttpServer()).get('/healthz').expect(200);
      await a.close();
    });
  });

  describe('seed-admin', () => {
    it('refuses weak password, creates once, is a no-op after', async () => {
      const fresh = await createTestDb('ax_t006s');
      const p = new PrismaClient({ adapter: new PrismaPg({ connectionString: fresh.url }) });
      try {
        await expect(seedAdmin(p, 'boss@x.test', 'short')).rejects.toThrow(/at least 12/);
        expect(await seedAdmin(p, 'Boss@x.test', 'a-long-enough-pass')).toBe('created');
        expect(await seedAdmin(p, 'other@x.test', 'a-long-enough-pass')).toBe('exists');
        const users = await p.user.findMany();
        expect(users).toHaveLength(1);
        expect(users[0]).toMatchObject({ email: 'boss@x.test', role: 'admin' });
        expect(users[0]!.passwordHash).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,/);
      } finally {
        await p.$disconnect();
        await fresh.drop();
      }
    }, 60_000);
  });
});
