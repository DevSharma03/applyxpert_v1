import { hash, verify } from '@node-rs/argon2';
import { randomToken } from './crypto.js';

// argon2id, 64 MiB, t=3 (05-security). algorithm 2 = Argon2id (const enum is not importable under swc).
const OPTS = { algorithm: 2, memoryCost: 65_536, timeCost: 3, parallelism: 1 } as const;

export const hashPassword = (password: string): Promise<string> => hash(password, OPTS);

let dummy: Promise<string> | undefined;

/** Unknown user (stored === null) still burns one full argon2 verify, so timing does not reveal existence. */
export async function verifyPassword(stored: string | null, password: string): Promise<boolean> {
  const h = stored ?? (await (dummy ??= hash(randomToken(), OPTS)));
  const ok = await verify(h, password).catch(() => false);
  return stored !== null && ok;
}
