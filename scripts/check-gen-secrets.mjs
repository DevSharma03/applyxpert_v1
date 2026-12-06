import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const out = join(mkdtempSync(join(tmpdir(), 'gs-')), '.env');
const run = () => spawnSync('node', ['scripts/gen-secrets.mjs', '--example', 'infra/.env.example', '--out', out], { encoding: 'utf8' });
const r1 = run();
assert.equal(r1.status, 0, r1.stderr);
const env = Object.fromEntries(readFileSync(out, 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
for (const k of ['APP_MASTER_KEY', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'POSTGRES_PASSWORD', 'REDIS_PASSWORD', 'AI_SERVICE_TOKEN', 'CRAWLER_SERVICE_TOKEN', 'LATEX_SERVICE_TOKEN', 'INTERNAL_API_TOKEN']) {
  assert.ok(env[k] && env[k] !== 'CHANGE_ME', `${k} generated`);
  assert.ok(!(r1.stdout + r1.stderr).includes(env[k]), `${k} leaked to output`);
}
assert.equal(Buffer.from(env.APP_MASTER_KEY, 'base64').length, 32);
// idempotent: existing values survive, user edits survive
writeFileSync(out, readFileSync(out, 'utf8').replace(/^LOG_LEVEL=.*/m, 'LOG_LEVEL=debug'));
const before = readFileSync(out, 'utf8');
const r2 = run();
assert.equal(r2.status, 0);
assert.equal(readFileSync(out, 'utf8'), before, 'second run must not change file');
console.log('gen-secrets checks OK');
