// Tiny OpenAPI 3 -> TS types generator (emits openapi-typescript-compatible `paths`/`components`).
// shortcut: handles the subset Nest/swagger emits (refs, enums, objects, arrays, nullable, allOf/oneOf/anyOf); upgrade to openapi-typescript if specs get exotic.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const spec = JSON.parse(readFileSync(new URL('apps/api/openapi.json', root), 'utf8'));
const q = (s) => JSON.stringify(s);
const key = (k) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : q(k));

function ts(s) {
  if (!s || typeof s !== 'object') return 'unknown';
  if (s.$ref) return `components["schemas"][${q(s.$ref.split('/').pop())}]`;
  let t;
  if (s.enum) t = s.enum.map((v) => q(v)).join(' | ');
  else if (s.allOf) t = s.allOf.map(ts).join(' & ');
  else if (s.oneOf || s.anyOf) t = (s.oneOf ?? s.anyOf).map(ts).join(' | ');
  else if (s.type === 'array') t = `(${ts(s.items)})[]`;
  else if (s.type === 'integer' || s.type === 'number') t = 'number';
  else if (s.type === 'string' || s.type === 'boolean') t = s.type;
  else if (s.type === 'object' || s.properties || s.additionalProperties) {
    const req = new Set(s.required ?? []);
    const props = Object.entries(s.properties ?? {}).map(([k, v]) => `${key(k)}${req.has(k) ? '' : '?'}: ${ts(v)};`);
    if (s.additionalProperties) props.push(`[key: string]: ${s.additionalProperties === true ? 'unknown' : ts(s.additionalProperties)};`);
    t = `{ ${props.join(' ')} }`;
  } else t = 'unknown';
  return s.nullable ? `(${t}) | null` : t;
}
const content = (c) => (c ? `{ content: { ${Object.entries(c).map(([m, v]) => `${q(m)}: ${ts(v.schema)}`).join('; ')} } }` : 'never');

const ops = [];
for (const [p, item] of Object.entries(spec.paths).sort(([a], [b]) => (a < b ? -1 : 1))) {
  const ms = Object.entries(item).filter(([m]) => ['get', 'put', 'post', 'delete', 'patch'].includes(m)).sort(([a], [b]) => (a < b ? -1 : 1));
  const body = ms.map(([m, o]) => {
    const params = (loc) => (o.parameters ?? []).filter((x) => x.in === loc);
    const grp = (loc) => {
      const ps = params(loc);
      return ps.length ? `${loc}: { ${ps.map((x) => `${key(x.name)}${x.required || loc === 'path' ? '' : '?'}: ${ts(x.schema)};`).join(' ')} };` : '';
    };
    const resp = Object.entries(o.responses ?? {}).map(([c, r]) => `${q(c)}: ${content(r.content)};`).join(' ');
    return `${m}: { parameters: { ${grp('query')} ${grp('path')} }; requestBody${o.requestBody?.required ? '' : '?'}: ${content(o.requestBody?.content)}; responses: { ${resp} } };`;
  });
  ops.push(`${q(p)}: { ${body.join(' ')} };`);
}
const schemas = Object.entries(spec.components?.schemas ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)).map(([n, s]) => `${q(n)}: ${ts(s)};`);
const out = `// DO NOT EDIT, run pnpm openapi:gen (source: apps/api/openapi.json)
/* eslint-disable */
export interface paths { ${ops.join('\n  ')} }
export interface components { schemas: { ${schemas.join('\n  ')} } }
`;
for (const app of ['web/src/lib/api', 'worker/src/api']) {
  const dir = new URL(`apps/${app}/generated/`, root);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL('schema.ts', dir), out);
}
