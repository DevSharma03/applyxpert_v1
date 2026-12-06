// Dependency-free sanity checks for .github/workflows/ci.yml (line/regex based).
import { readFileSync } from 'node:fs';
const y = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
const errs = [];
const need = (ok, msg) => ok || errs.push(msg);
for (const j of ['lint','typecheck','unit','build','openapi-drift','gitleaks','semgrep','trivy','audit-node','audit-python','python-tests','repo-checks'])
  need(new RegExp(`^  ${j}:`, 'm').test(y), `missing job ${j}`);
need(/^permissions:\n  contents: read$/m.test(y), 'top-level permissions: contents: read missing');
need(!/^\s+(write|admin)/m.test(y) && !/: (write|read-all|write-all)\b/.test(y), 'write permission found');
need(/cancel-in-progress: true/.test(y), 'concurrency cancel missing');
need(!/\$\{\{\s*secrets\./.test(y), 'secrets used');
need(!/gitleaks\/gitleaks-action/.test(y), 'gitleaks-action needs licence');
need(/node-version-file: \.nvmrc/.test(y), 'node not from .nvmrc');
need(/python-version: "3\.12"/.test(y), 'python 3.12 missing');
for (const m of y.matchAll(/uses:\s*(\S+)@(\S+)/g))
  need(/^[0-9a-f]{40}$/.test(m[2]), `action not SHA-pinned: ${m[1]}@${m[2]}`);
for (const s of ['pnpm lint','pnpm typecheck','pnpm test','pnpm build','pnpm openapi:gen','git diff --exit-code','pnpm audit','pip-audit','gitleaks git','semgrep scan','scan-type: fs'])
  need(y.includes(s), `missing step: ${s}`);
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
console.log('check-ci: ok');
