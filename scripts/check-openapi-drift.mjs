// Runs openapi:gen and fails if generated files differ from what was on disk before (works pre-commit too).
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
const paths = ['apps/api/openapi.json', 'apps/web/src/lib/api/generated/schema.ts', 'apps/worker/src/api/generated/schema.ts'];
const state = () => paths.map((p) => (existsSync(p) ? readFileSync(p, 'utf8') : `MISSING ${p}`)).join('\0');
const before = state();
execSync('pnpm openapi:gen', { stdio: 'inherit' });
if (before !== state()) {
  console.error('openapi drift: generated output differs from committed. Run pnpm openapi:gen and commit.');
  process.exit(1);
}
console.log('check-openapi-drift: ok');
