import { z } from 'zod';

const secret = z.string().min(32, 'must be at least 32 chars');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().min(1).default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  APP_PUBLIC_URL: z.url(),
  APP_MASTER_KEY: secret,
  JWT_ACCESS_SECRET: secret,
  JWT_REFRESH_SECRET: secret,
  INTERNAL_API_TOKEN: secret,
  RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).default(120),
  BODY_LIMIT: z.string().min(1).default('1mb'),
});

export type Env = z.infer<typeof schema>;
export const ENV = Symbol('ENV');

/** Throws one Error listing bad var names and reasons. Never includes values. */
export function loadEnv(raw: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env): Env {
  const r = schema.safeParse(raw);
  if (r.success) return r.data;
  const lines = r.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Invalid environment:\n${lines.join('\n')}`);
}
