import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Params } from 'nestjs-pino';
import type { DestinationStream } from 'pino';
import type { Env } from '../config/env.js';

const KEYS = ['password', 'token', 'secret', 'secrets', 'authorization', 'cookie', 'set-cookie', 'refresh_token', 'access_token'];
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  ...KEYS.flatMap((k) => [`["${k}"]`, `*["${k}"]`, `*.*["${k}"]`, `*.*.*["${k}"]`]),
];

const RID = /^[\w.-]{1,64}$/;
export type ReqWithId = IncomingMessage & { id?: string };

/** Reuse a sane incoming x-request-id, else mint one. Echoed on the response. */
export function requestId(req: ReqWithId, res: ServerResponse): string {
  const h = req.headers['x-request-id'];
  const id = typeof h === 'string' && RID.test(h) ? h : randomUUID();
  res.setHeader('x-request-id', id);
  return id;
}

/** Bodies, query strings and headers are never logged (R7; /auth, /mail, /profile carry PII). */
export function loggerParams(env: Pick<Env, 'LOG_LEVEL'>, stream?: DestinationStream): Params {
  return {
    pinoHttp: {
      level: env.LOG_LEVEL,
      genReqId: (req, res) => requestId(req as ReqWithId, res),
      redact: { paths: REDACT_PATHS, censor: '[Redacted]' },
      serializers: {
        req: (r: { id?: string; method?: string; url?: string }) => ({ id: r.id, method: r.method, url: r.url?.split('?')[0] }),
        res: (r: { statusCode?: number }) => ({ statusCode: r.statusCode }),
      },
      ...(stream ? { stream } : {}),
    },
  };
}
