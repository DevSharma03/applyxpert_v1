// T-017 container-level acceptance: builds services/latex, runs it hardened with NO network, then runs tests/container_check.py inside.
// Skips cleanly (exit 0) when docker is unavailable. Template compile needs host python with jinja2 (env LATEX_PY to override); skipped with a warning otherwise.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

const sh = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', ...opts });
if (sh('docker', ['info']).status !== 0) { console.log('SKIP check-latex: docker daemon unavailable'); process.exit(0); }

const dir = resolve('services/latex');
const image = 'applyxpert/latex:dev';
const build = sh('docker', ['build', '-q', '-t', image, dir]);
if (build.status !== 0) { console.error(build.stderr); process.exit(1); }

let templates = '{}';
for (const py of [process.env.LATEX_PY, 'python3', 'python'].filter(Boolean)) {
  const r = sh(py, [`${dir}/tests/render_templates.py`]);
  if (r.status === 0) { templates = r.stdout; break; }
}
if (templates === '{}') console.warn('WARN: no python with jinja2 found; template compile checks skipped (set LATEX_PY)');

const name = `axl-check-${process.pid}`;
const run = sh('docker', ['run', '-d', '--name', name, '--network', 'none', '--user', '1000:1000', '--read-only',
  '--tmpfs', '/work:size=64m,mode=1777,noexec,nosuid,nodev', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true', '--memory', '512m', '--pids-limit', '256',
  '-e', `LATEX_SERVICE_TOKEN=${randomBytes(24).toString('base64url')}`, '-v', `${dir}/tests:/t:ro`, image]);
if (run.status !== 0) { console.error(run.stderr); process.exit(1); }
let code = 1;
try {
  for (let i = 0; i < 30; i++) {
    const h = sh('docker', ['inspect', '-f', '{{.State.Health.Status}}', name]).stdout.trim();
    if (h === 'healthy') break;
    if (i === 29) throw new Error(`container not healthy (${h})`);
    sh('node', ['-e', 'setTimeout(()=>{},1000)']);
  }
  const r = sh('docker', ['exec', '-i', name, 'python', '/t/container_check.py'], { input: templates });
  process.stdout.write(r.stdout); process.stderr.write(r.stderr);
  code = r.status ?? 1;
} catch (e) { console.error(e.message); } finally { sh('docker', ['rm', '-f', name]); }
console.log(code === 0 ? 'latex checks OK' : 'latex checks FAILED');
process.exit(code);
