#!/usr/bin/env node
// Generates each scaffold under the name zz-scaffold-check, proves it compiles / lints, that its
// stub test FAILS, and passes after the documented one-line fix. Always cleans up.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { ROOT } from './lib.mjs';

const N = 'zz-scaffold-check', S = 'zz_scaffold_check';
const VENV_PY = resolve(ROOT, 'services/ai/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
// CI has no venv: fall back to the interpreter on PATH (setup-python + pip install -r requirements-dev.txt)
const PY = existsSync(VENV_PY) ? VENV_PY : process.platform === 'win32' ? 'python' : 'python3';
const gen = (script) => run('node', [`scripts/scaffold/${script}.mjs`, N], ROOT);
const abs = (p) => join(ROOT, p);
function run(cmd, args, cwd = ROOT) {
  // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true -- Windows needs a shell for pnpm.cmd; cmd and args are hardcoded in this script, no user input
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', shell: cmd === 'pnpm' });
  return { code: r.status, out: (r.stdout ?? '') + (r.stderr ?? '') };
}
let failures = 0;
const ok = (cond, msg, out = '') => { if (!cond) { failures++; console.error(`FAIL ${msg}\n${out.slice(-1500)}`); } else console.log(`ok   ${msg}`); };
const fix = (file, from, to) => writeFileSync(file, readFileSync(file, 'utf8').replace(from, to));

const created = [
  'apps/api/src/modules/' + N,
  `services/crawler/adapters/${S}.py`, `services/crawler/tests/test_${S}.py`, `services/crawler/tests/fixtures/${S}`,
  `services/ai/app/mail/rules/${S}.py`, `services/ai/tests/test_mail_rule_${S}.py`,
];
const pruneIfEmpty = ['services/crawler/tests/fixtures', 'services/crawler/tests', 'services/crawler/adapters', 'services/ai/app/mail/rules', 'apps/api/src/modules']
  .filter((d) => !existsSync(abs(d)) || readdirSync(abs(d)).length === 0);
const initsBefore = ['services/crawler/adapters/__init__.py', 'services/ai/app/mail/rules/__init__.py'].filter((p) => !existsSync(abs(p)));

function cleanup() {
  for (const p of created) rmSync(abs(p), { recursive: true, force: true });
  for (const p of initsBefore) rmSync(abs(p), { force: true });
  for (const d of pruneIfEmpty) { try { if (readdirSync(abs(d)).length === 0) rmdirSync(abs(d)); } catch { /* absent */ } }
  rmSync(abs('services/crawler/.pytest_cache'), { recursive: true, force: true });
  rmSync(abs('services/crawler/adapters/__pycache__'), { recursive: true, force: true });
}

function python(label, script, cwd, testFile, specFile, ruffExtra) {
  const g = gen(script);
  ok(g.code === 0, `${label}: generate`, g.out);
  const again = gen(script);
  ok(again.code === 1 && /refusing to overwrite/.test(again.out), `${label}: refuses overwrite`, again.out);
  const ruff = run(PY, ['-m', 'ruff', 'check', '--no-cache', '--config', abs('services/ai/pyproject.toml'), ...ruffExtra, '.'], abs(cwd));
  ok(ruff.code === 0, `${label}: ruff clean`, ruff.out);
  const t = ['-m', 'pytest', '-q', '-p', 'no:cacheprovider', testFile];
  const red = run(PY, t, abs(cwd));
  ok(red.code !== 0 && /TODO scaffold: make pass/.test(red.out), `${label}: stub test fails first`, red.out);
  fix(abs(specFile), 'PENDING = True', 'PENDING = False');
  const green = run(PY, t, abs(cwd));
  ok(green.code === 0, `${label}: passes after fix`, green.out);
}

try {
  // dry-run + bad names
  ok(run('node', ['scripts/scaffold/new-nest-module.mjs', N, '--dry-run']).code === 0 && !existsSync(abs('apps/api/src/modules/' + N)), 'dry-run writes nothing');
  for (const bad of ['../x', 'Foo', 'a_b', '-a', '']) ok(run('node', ['scripts/scaffold/new-nest-module.mjs', bad]).code === 2, `rejects name "${bad}"`);

  // Nest
  const g = gen('new-nest-module');
  ok(g.code === 0, 'nest: generate', g.out);
  ok(gen('new-nest-module').code === 1, 'nest: refuses overwrite');
  const tc = run('pnpm', ['-F', 'api', 'typecheck']);
  ok(tc.code === 0, 'nest: pnpm -F api typecheck', tc.out);
  const spec = `src/modules/${N}/${N}.spec.ts`;
  const vt = ['-F', 'api', 'exec', 'vitest', 'run', spec];
  const have = run('pnpm', ['-F', 'api', 'exec', 'vitest', '--version']);
  if (have.code !== 0) { failures++; console.error('FAIL nest: vitest not installed in apps/api (run pnpm install); denial spec not executed'); }
  else {
  const red = run('pnpm', vt);
  ok(red.code !== 0 && /TODO scaffold: make pass/.test(red.out), 'nest: denial spec fails first', red.out);
  fix(abs('apps/api/' + spec), 'const PENDING = true', 'const PENDING = false');
  const green = run('pnpm', vt);
  ok(green.code === 0, 'nest: spec passes after fix', green.out);
  }

  python('ats', 'add-ats-adapter', 'services/crawler', `tests/test_${S}.py`, `services/crawler/tests/test_${S}.py`, ['--extend-ignore', 'S101']);
  python('mail', 'add-mail-rule', 'services/ai', `tests/test_mail_rule_${S}.py`, `services/ai/tests/test_mail_rule_${S}.py`, []);
} catch (e) {
  failures++; console.error(e);
} finally {
  cleanup();
}
console.log(failures ? `\n${failures} check(s) failed` : '\nscaffold checks passed');
process.exit(failures ? 1 : 0);
