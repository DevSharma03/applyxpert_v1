import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

it('process fails to boot on bad env without leaking values', () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../dist/main.js', import.meta.url))], {
    env: { PATH: process.env.PATH, JWT_ACCESS_SECRET: 'tooshort-LEAKCHECK' },
    encoding: 'utf8',
  });
  expect(r.status).toBe(1);
  expect(r.stderr).toMatch(/Invalid environment/);
  expect(r.stderr).toMatch(/JWT_REFRESH_SECRET/);
  expect(r.stderr).not.toContain('LEAKCHECK');
});
