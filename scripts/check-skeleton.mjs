import { existsSync, readFileSync } from 'node:fs';
const need = [
  'package.json', 'pnpm-workspace.yaml', '.npmrc', '.editorconfig', '.gitattributes', '.nvmrc',
  'tsconfig.base.json', 'eslint.config.mjs', '.prettierrc.json',
  'apps/web/package.json', 'apps/api/package.json', 'apps/worker/package.json',
  'services/ai', 'services/crawler', 'services/latex', 'infra', 'docs', '.claude/agents',
];
const scripts = ['lint', 'typecheck', 'test', 'build', 'test:skeleton', 'gen:secrets', 'seed:admin', 'openapi:gen'];
const bad = need.filter((p) => !existsSync(p)).map((p) => `missing ${p}`);
if (!bad.length) {
  const s = JSON.parse(readFileSync('package.json', 'utf8')).scripts ?? {};
  for (const k of scripts) if (!s[k]) bad.push(`missing root script ${k}`);
}
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log('skeleton ok');
