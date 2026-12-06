import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { goodEnv } from '../src/core/config/env.spec.js';
import { PrismaClient } from '../src/db/generated/client.js';
import { hashPassword } from '../src/modules/auth/passwords.js';
import * as f from './fixtures/uploads/make.js';
import { createTestDb, TEST_DB_ADMIN_URL } from './helpers/testdb.js';

const PW = 'correct horse battery';
const cookieJar = (res: request.Response) =>
  Object.fromEntries(((res.headers['set-cookie'] as unknown as string[]) ?? []).map((c) => c.split(';')[0]!.split(/=(.*)/s).slice(0, 2) as [string, string]));

describe.skipIf(!TEST_DB_ADMIN_URL)('resume upload e2e (throwaway Postgres)', () => {
  let db: Awaited<ReturnType<typeof createTestDb>>;
  let prisma: PrismaClient;
  let dir: string;
  const apps: INestApplication[] = [];

  async function boot(extra: Record<string, string> = {}) {
    Object.assign(process.env, goodEnv, { NODE_ENV: 'test', LOG_LEVEL: 'silent', DATABASE_URL: db.url, UPLOAD_DIR: dir, RATE_LIMIT_PER_MIN: '1000', AUTH_RATE_LIMIT_PER_MIN: '1000', UPLOAD_RATE_LIMIT_PER_MIN: '1000' }, extra);
    const app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication({ bufferLogs: false });
    configureApp(app);
    await app.init();
    apps.push(app);
    return app;
  }
  async function session(app: INestApplication, email: string) {
    await prisma.user.create({ data: { email, passwordHash: await hashPassword(PW) } });
    const jar = cookieJar(await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password: PW }));
    const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
    const id = (await request(app.getHttpServer()).get('/api/v1/me').set('cookie', cookie)).body.id as string;
    return {
      id,
      upload: (buf: Buffer | undefined, name = 'cv.pdf', type = 'application/pdf') => {
        const r = request(app.getHttpServer()).post('/api/v1/resumes/upload').set('cookie', cookie).set('x-csrf-token', jar.ax_csrf ?? '');
        return buf ? r.attach('file', buf, { filename: name, contentType: type }) : r;
      },
      get: (rid: string) => request(app.getHttpServer()).get(`/api/v1/resumes/upload/${rid}`).set('cookie', cookie),
    };
  }
  const files = async (sub: string) => readdir(join(dir, sub)).catch(() => [] as string[]);

  let app: INestApplication;
  let a: Awaited<ReturnType<typeof session>>;
  let b: Awaited<ReturnType<typeof session>>;
  beforeAll(async () => {
    db = await createTestDb('ax_t014');
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: db.url }) });
    dir = await mkdtemp(join(tmpdir(), 'ax-up-'));
    app = await boot();
    a = await session(app, 'a@x.test');
    b = await session(app, 'b@x.test');
  }, 120_000);
  afterAll(async () => {
    for (const x of apps) await x.close();
    await prisma.$disconnect();
    await db.drop();
    await rm(dir, { recursive: true, force: true });
  });

  it('requires auth', async () => {
    await request(app.getHttpServer()).post('/api/v1/resumes/upload').attach('file', f.pdf(), 'a.pdf').expect(401);
  });

  it('accepts a PDF into ready/ with restrictive mode and a random name; DOCX too', async () => {
    const r = await a.upload(f.pdf('', 'one')).expect(201);
    expect(r.body).toMatchObject({ status: 'ready', mime: 'application/pdf', size: f.pdf('', 'one').length });
    expect(r.body.sha256).toMatch(/^[0-9a-f]{64}$/);
    const row = await prisma.resumeUpload.findUniqueOrThrow({ where: { id: r.body.id } });
    expect(row.storageName).toMatch(/^[0-9a-f-]{36}$/);
    expect(await files('ready')).toContain(row.storageName);
    expect(await files('quarantine')).not.toContain(row.storageName);
    if (process.platform !== 'win32') expect((await stat(join(dir, 'ready', row.storageName))).mode & 0o777).toBe(0o600);
    const d = await a.upload(f.docx('one'), 'cv.docx', 'application/octet-stream').expect(201); // client mime ignored
    expect(d.body.mime).toContain('wordprocessingml');
    expect((await prisma.auditLog.count({ where: { action: 'resume_upload_accepted', userId: a.id } }))).toBeGreaterThanOrEqual(2);
  });

  it('is idempotent per user + sha256 (200, same id, one row)', async () => {
    const buf = f.pdf('', 'idem');
    const first = await a.upload(buf).expect(201);
    const second = await a.upload(buf, 'renamed.pdf').expect(200);
    expect(second.body.id).toBe(first.body.id);
    expect(await prisma.resumeUpload.count({ where: { userId: a.id, sha256: first.body.sha256 } })).toBe(1);
  });

  it('ignores extension and client mime: exe named .pdf is rejected', async () => {
    await a.upload(Buffer.from('MZ\x90\x00 payload'), 'cv.pdf', 'application/pdf').expect(415);
  });

  it.each([
    ['encrypted pdf', f.encryptedPdf(), 'encrypted_pdf'],
    ['pdf javascript', f.jsPdf(), 'active_content'],
    ['pdf+zip polyglot', f.zipPolyglotPdf(), 'polyglot'],
    ['docx macro', f.macroDocx(), 'active_content'],
    ['docx ratio bomb', f.ratioBombDocx(), 'zip_bomb'],
    ['docx lying directory', f.liarBombDocx(), 'zip_bomb'],
    ['docx nested archive', f.nestedDocx(), 'active_content'],
  ])('rejects %s: 422 problem+json, nothing kept, audited without content', async (_n, buf, code) => {
    const before = [...(await files('ready')), ...(await files('quarantine'))].length;
    const rows = await prisma.resumeUpload.count();
    const r = await a.upload(buf).expect(422);
    expect(r.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(r.body.code).toBe(code);
    expect([...(await files('ready')), ...(await files('quarantine'))].length).toBe(before);
    expect(await prisma.resumeUpload.count()).toBe(rows);
    expect(await prisma.auditLog.findFirst({ where: { action: 'resume_upload_rejected', userId: a.id, ref: code } })).not.toBeNull();
  });

  it('rejects > 5 MB with 413 and missing file with 400', async () => {
    await a.upload(Buffer.concat([f.pdf(), Buffer.alloc(5 * 1024 * 1024 + 10)])).expect(413);
    await a.upload(undefined).expect(400);
  });

  it('R9: user B cannot see user A upload; same bytes by B is a separate record', async () => {
    const buf = f.pdf('', 'shared');
    const ra = await a.upload(buf).expect(201);
    await a.get(ra.body.id).expect(200);
    await b.get(ra.body.id).expect(404);
    const rb = await b.upload(buf).expect(201);
    expect(rb.body.id).not.toBe(ra.body.id);
    await a.get(rb.body.id).expect(404);
  });

  it('concurrent identical uploads: consistent, never an id that 404s', async () => {
    const buf = f.pdf('', 'race');
    const rs = await Promise.all([a.upload(buf), a.upload(buf), a.upload(buf)]);
    const ok = rs.filter((r) => r.status === 200 || r.status === 201);
    expect(rs.every((r) => [200, 201, 409].includes(r.status))).toBe(true);
    expect(rs.filter((r) => r.status === 201).length).toBe(1);
    expect(new Set(ok.map((r) => r.body.id)).size).toBe(1);
    for (const r of ok) expect(r.body.status).toBe('ready');
    await a.get(ok[0]!.body.id).expect(200);
  });

  it('concurrent identical invalid uploads: every request is rejected', async () => {
    const rs = await Promise.all([a.upload(f.jsPdf()), a.upload(f.jsPdf())]);
    expect(rs.map((r) => r.status)).toEqual([422, 422]);
    expect(await prisma.resumeUpload.count({ where: { userId: a.id, status: 'quarantined' } })).toBe(0);
  });

  it('stale quarantined rows are swept and the upload proceeds', async () => {
    const buf = f.pdf('', 'stale');
    const sha = (await a.upload(buf).expect(201)).body.sha256 as string;
    await prisma.resumeUpload.updateMany({ where: { userId: a.id, sha256: sha }, data: { status: 'quarantined', createdAt: new Date(Date.now() - 3_600_000) } });
    const r = await a.upload(buf).expect(201);
    expect(r.body.status).toBe('ready');
  });

  it('throttles the upload route', async () => {
    const t = await boot({ UPLOAD_RATE_LIMIT_PER_MIN: '10' });
    const c = await session(t, 'c@x.test');
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await c.upload(Buffer.from('nope'))).status);
    expect(codes).toContain(429);
  });
});
