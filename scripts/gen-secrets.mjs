// Creates/updates infra/.env from infra/.env.example. Fills only CHANGE_ME or missing values; never prints secrets.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const example = arg('--example', 'infra/.env.example');
const out = arg('--out', 'infra/.env');
const gen = (k) => (k === 'APP_MASTER_KEY' ? randomBytes(32).toString('base64') : randomBytes(32).toString('base64url'));

const have = new Map();
if (existsSync(out)) for (const l of readFileSync(out, 'utf8').split('\n')) { const m = /^([A-Z0-9_]+)=(.*)$/.exec(l); if (m) have.set(m[1], m[2]); }

const filled = [];
const lines = readFileSync(example, 'utf8').split('\n').map((l) => {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (!m) return l;
  const [, k, def] = m;
  const cur = have.get(k);
  if (cur !== undefined && cur !== 'CHANGE_ME') return `${k}=${cur}`; // keep existing
  if (def !== 'CHANGE_ME') return l;
  filled.push(k);
  return `${k}=${gen(k)}`;
});
// keep user-only keys absent from the example
const known = new Set(lines.map((l) => l.split('=')[0]));
for (const [k, v] of have) if (!known.has(k)) lines.push(`${k}=${v}`);
const text = lines.join('\n');
if (!existsSync(out) || text !== readFileSync(out, 'utf8')) writeFileSync(out, text, { mode: 0o600 });
console.log(filled.length ? `generated: ${filled.join(', ')}` : 'nothing to generate');
