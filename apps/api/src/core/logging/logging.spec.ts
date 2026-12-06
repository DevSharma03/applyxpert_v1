import { Writable } from 'node:stream';
import pino from 'pino';
import { REDACT_PATHS } from './logging.js';

it('redacts sensitive keys at several depths', () => {
  const out: string[] = [];
  const l = pino({ redact: { paths: REDACT_PATHS, censor: '[Redacted]' } }, new Writable({ write(c, _e, cb) { out.push(String(c)); cb(); } }));
  l.info({ password: 'P1', a: { token: 'T1', b: { secret: 'S1' } }, secrets: { x: 'S2' }, req: { headers: { authorization: 'A1', cookie: 'C1' } }, res: { headers: { 'set-cookie': 'SC1' } } }, 'm');
  const s = out.join('');
  for (const v of ['P1', 'T1', 'S1', 'S2', 'A1', 'C1', 'SC1']) expect(s).not.toContain(v);
});
