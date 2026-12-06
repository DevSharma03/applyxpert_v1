import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Controller, Get, Post, Body, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { IsString } from 'class-validator';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/db/prisma.service.js';
import { LOG_STREAM } from '../src/core/logging/logging.module.js';
import { configureApp } from '../src/app.setup.js';
import { Public, SkipCsrf } from '../src/modules/auth/decorators.js';
import { goodEnv } from '../src/core/config/env.spec.js';

class EchoDto {
  @IsString() name!: string;
}

@Public()
@SkipCsrf()
@Controller('probe')
class ProbeController {
  @Get('ok') ok() {
    return { ok: true };
  }
  @Get('boom') boom() {
    throw new Error('secret stack detail /home/x/file.ts');
  }
  @Post('echo') echo(@Body() b: EchoDto) {
    return b;
  }
}
@Module({ controllers: [ProbeController] })
class ProbeModule {}

const logs: string[] = [];
const sink = new Writable({
  write(chunk, _enc, cb) {
    logs.push(String(chunk));
    cb();
  },
});

async function boot(extra: Record<string, string> = {}): Promise<INestApplication> {
  Object.assign(process.env, goodEnv, { NODE_ENV: 'test', LOG_LEVEL: 'info' }, extra);
  const mod = await Test.createTestingModule({ imports: [AppModule, ProbeModule] }).overrideProvider(LOG_STREAM).useValue(sink).overrideProvider(PrismaService).useValue({}).compile();
  const app = mod.createNestApplication({ bufferLogs: false });
  configureApp(app);
  await app.init();
  return app;
}

describe('app core', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await boot({ RATE_LIMIT_PER_MIN: '1000' });
  });
  afterAll(() => app.close());

  it('GET /healthz 200 without auth', async () => {
    const res = await request(app.getHttpServer()).get('/healthz').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('GET /readyz 200', async () => {
    await request(app.getHttpServer()).get('/readyz').expect(200);
  });

  it('404 is problem+json with request id', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/nope').set('x-request-id', 'req-123').expect(404);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.headers['x-request-id']).toBe('req-123');
    expect(res.body).toMatchObject({ status: 404, code: 'not_found', request_id: 'req-123' });
    expect(res.body.title).toBeDefined();
  });

  it('generates request id when absent', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/nope').expect(404);
    expect(res.body.request_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('unhandled error -> 500 with no stack or message leak', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/probe/boom').expect(500);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    const raw = JSON.stringify(res.body);
    expect(res.body).toMatchObject({ status: 500, code: 'internal_error' });
    expect(raw).not.toMatch(/stack|secret stack|\.ts/);
  });

  it('validation: whitelist + forbidNonWhitelisted -> 400 problem+json', async () => {
    const res = await request(app.getHttpServer()).post('/api/v1/probe/echo').send({ name: 'a', extra: 1 }).expect(400);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body.code).toBe('validation_failed');
    expect(res.body.errors).toEqual(expect.arrayContaining([expect.stringContaining('extra')]));
  });

  it('oversize body -> 413 problem+json', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/probe/echo')
      .send({ name: 'x'.repeat(2 * 1024 * 1024) })
      .expect(413);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body.code).toBe('payload_too_large');
  });

  it('helmet headers set', async () => {
    const res = await request(app.getHttpServer()).get('/healthz');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('serves OpenAPI docs and json', async () => {
    await request(app.getHttpServer()).get('/api/docs').expect(200);
    const res = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    expect(res.body.openapi).toMatch(/^3\./);
    expect(res.body.paths['/healthz']).toBeDefined();
  });

  it('redacts secrets and never logs bodies', async () => {
    logs.length = 0;
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('authorization', 'Bearer SUPERSECRETTOKEN')
      .set('cookie', 'sid=COOKIESECRET')
      .send({ email: 'a@b.c', password: 'hunter2hunter2' });
    const out = logs.join('');
    expect(out.length).toBeGreaterThan(0);
    for (const s of ['SUPERSECRETTOKEN', 'COOKIESECRET', 'hunter2hunter2']) expect(out).not.toContain(s);
  });
});

describe('throttler', () => {
  it('429 problem+json after limit', async () => {
    const app = await boot({ RATE_LIMIT_PER_MIN: '2' });
    const s = request(app.getHttpServer());
    await s.get('/api/v1/probe/ok').expect(200);
    await s.get('/api/v1/probe/ok').expect(200);
    const res = await s.get('/api/v1/probe/ok').expect(429);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body).toMatchObject({ status: 429, code: 'rate_limited' });
    expect(res.headers['retry-after']).toBeDefined();
    await request(app.getHttpServer()).get('/healthz').expect(200); // health exempt
    await app.close();
  });
});
