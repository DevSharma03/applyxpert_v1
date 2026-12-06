// Shared by the scaffold generators. Dependency-free.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const NAME_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

export const pascal = (n) => n.split('-').map((p) => p[0].toUpperCase() + p.slice(1)).join('');
export const camel = (n) => { const p = pascal(n); return p[0].toLowerCase() + p.slice(1); };
export const snake = (n) => n.replaceAll('-', '_');

/** Parse `<name> [--dry-run]`; exits 2 on bad input. */
export function parse(argv, usage) {
  const dry = argv.includes('--dry-run');
  const name = argv.find((a) => !a.startsWith('--'));
  if (!name || !NAME_RE.test(name) || name.length > 40) {
    console.error(`usage: ${usage} <kebab-case-name> [--dry-run]   (name must match ${NAME_RE}, max 40 chars)`);
    process.exit(2);
  }
  return { name, dry };
}

/** files: { 'repo/relative/path': content }. Refuses to overwrite; never writes outside ROOT. */
export function emit(files, dry) {
  const abs = Object.entries(files).map(([p, c]) => [resolve(ROOT, p), c]);
  for (const [a] of abs) {
    if (relative(ROOT, a).startsWith('..') || !a.startsWith(ROOT + sep)) throw new Error(`outside repo: ${a}`);
    if (existsSync(a)) { console.error(`refusing to overwrite: ${relative(ROOT, a)}`); process.exit(1); }
  }
  for (const [a, c] of abs) {
    console.log(`${dry ? 'would create' : 'create'} ${relative(ROOT, a).split(sep).join('/')}`);
    if (dry) continue;
    mkdirSync(dirname(a), { recursive: true });
    writeFileSync(a, c);
  }
}
