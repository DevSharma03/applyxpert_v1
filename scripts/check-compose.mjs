// T-002 static checks on infra/docker-compose.yml. Needs docker CLI only (no daemon pulls).
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const cfg = JSON.parse(execFileSync('docker', ['compose', '-f', 'infra/docker-compose.yml', '--env-file', 'infra/.env.example',
  '--profile', 'test', 'config', '--format', 'json'], { encoding: 'utf8' }));
const svcs = cfg.services;
const want = ['web', 'api', 'worker', 'ai', 'crawler', 'latex', 'postgres', 'redis'];
for (const n of want) assert.ok(svcs[n], `missing service ${n}`);
assert.equal(cfg.networks.core.internal, true, 'core must be internal');
assert.ok(!cfg.networks.edge.internal && !cfg.networks.egress.internal);
const nets = (n) => Object.keys(svcs[n].networks ?? {}).sort().join(',');
const expect = { web: 'edge', api: 'core,edge', worker: 'core,egress', ai: 'core,egress', crawler: 'core,egress', latex: 'core', postgres: 'core', redis: 'core' };
for (const [n, e] of Object.entries(expect)) assert.equal(nets(n), e, `${n} networks`);
for (const [n, s] of Object.entries(svcs)) {
  assert.ok(s.healthcheck?.test || s.restart === 'no', `${n} healthcheck (one-shot jobs with restart: "no" are exempt)`);
  assert.deepEqual(s.cap_drop, ['ALL'], `${n} cap_drop`);
  assert.ok(s.security_opt?.includes('no-new-privileges:true'), `${n} no-new-privileges`);
  assert.ok(s.user, `${n} non-root user`);
  assert.ok(s.mem_limit || s.deploy?.resources?.limits?.memory, `${n} memory limit`);
  assert.ok(!/:latest$/.test(s.image) && s.image.includes(':'), `${n} image must be tagged, not latest`);
  const pub = (s.ports ?? []).length;
  assert.ok(n === 'web' || n === 'api' ? true : pub === 0, `${n} must not publish ports`);
  for (const p of s.ports ?? []) assert.equal(p.host_ip, '127.0.0.1', `${n} publish on loopback only`);
}
assert.equal(Number(svcs.worker.shm_size), 1073741824, 'worker shm_size 1gb');
for (const n of ['postgres', 'redis', 'latex']) assert.equal((svcs[n].ports ?? []).length, 0);
console.log('compose checks OK');
