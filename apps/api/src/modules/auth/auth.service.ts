import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';
import { ENV, type Env } from '../../core/config/env.js';
import { ACCESS_TTL_S, JWT_AUDIENCE, JWT_ISSUER, REFRESH_GRACE_MS, REFRESH_TTL_S } from './auth.constants.js';
import { AuthRepo } from './auth.repo.js';
import type { AuthUser } from './auth.types.js';
import { hmac, randomToken } from './crypto.js';
import { problem } from './decorators.js';
import { hashPassword, verifyPassword } from './passwords.js';

export interface Session {
  user: { id: string; email: string; role: 'admin' | 'user' };
  access: string;
  refresh: string;
  csrf: string;
}
type UserRow = { id: string; email: string; role: 'admin' | 'user' };

const invalid = () => problem(401, 'invalid_credentials', 'Invalid email or password');
const noSession = () => problem(401, 'invalid_session', 'Session expired, sign in again');

@Injectable()
export class AuthService {
  private readonly accessKey: Uint8Array;

  constructor(@Inject(ENV) private readonly env: Env, private readonly repo: AuthRepo) {
    this.accessKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
  }

  /** Keyed hash of an IP for audit_log (not reversible without APP_MASTER_KEY). */
  ipHash(ip: string | undefined): string | null {
    return ip ? hmac(this.env.APP_MASTER_KEY, ip) : null;
  }
  hashSecret(v: string): string {
    return hmac(this.env.JWT_REFRESH_SECRET, v); // refresh tokens and invite codes
  }

  async verifyAccess(token: string): Promise<AuthUser | null> {
    try {
      const { payload } = await jwtVerify(token, this.accessKey, { algorithms: ['HS256'], issuer: JWT_ISSUER, audience: JWT_AUDIENCE });
      const role = payload.role;
      if (!payload.sub || (role !== 'admin' && role !== 'user')) return null;
      return { id: payload.sub, role };
    } catch {
      return null;
    }
  }

  private async session(user: UserRow, familyId: string, rotateFrom?: string): Promise<Session | null> {
    const refresh = randomToken();
    const row = { userId: user.id, tokenHash: this.hashSecret(refresh), familyId, expiresAt: new Date(Date.now() + REFRESH_TTL_S * 1000) };
    if (rotateFrom) {
      if (!(await this.repo.rotateRefreshToken(rotateFrom, row))) return null;
    } else {
      await this.repo.createRefreshToken(row);
    }
    const access = await new SignJWT({ role: user.role })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(JWT_ISSUER)
      .setAudience(JWT_AUDIENCE)
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TTL_S}s`)
      .sign(this.accessKey);
    return { user: { id: user.id, email: user.email, role: user.role }, access, refresh, csrf: randomToken(24) };
  }

  async register(email: string, password: string, inviteCode: string, ip?: string): Promise<Session> {
    const user = await this.repo.registerWithInvite(this.hashSecret(inviteCode), email, await hashPassword(password));
    if (!user) throw problem(400, 'registration_failed', 'Registration failed. Check your invite code.');
    await this.repo.audit('register', user.id, this.ipHash(ip));
    return (await this.session(user, randomUUID()))!;
  }

  async login(email: string, password: string, ip?: string): Promise<Session> {
    const user = await this.repo.findUserByEmail(email);
    const ok = await verifyPassword(user?.passwordHash ?? null, password);
    if (!user || !ok) {
      await this.repo.audit('login_fail', user?.id ?? null, this.ipHash(ip));
      throw invalid();
    }
    await this.repo.audit('login_ok', user.id, this.ipHash(ip));
    return (await this.session(user, randomUUID()))!;
  }

  async refresh(raw: string | undefined, ip?: string): Promise<Session> {
    if (!raw) throw noSession();
    const t = await this.repo.findRefreshToken(this.hashSecret(raw));
    if (!t) throw noSession();
    const reuse = async () => {
      await this.repo.revokeFamily(t.userId, t.familyId); // someone holds a stale token: kill the whole family
      await this.repo.audit('refresh_reuse', t.userId, this.ipHash(ip));
      return noSession();
    };
    const race = async () => {
      await this.repo.audit('refresh_race', t.userId, this.ipHash(ip)); // just rotated by a concurrent request; family stays valid
      return noSession();
    };
    if (t.revokedAt) throw await (Date.now() - t.revokedAt.getTime() < REFRESH_GRACE_MS ? race() : reuse());
    if (t.expiresAt.getTime() <= Date.now()) throw noSession();
    const user = await this.repo.findUserById(t.userId);
    if (!user) throw noSession();
    const s = await this.session(user, t.familyId, t.id);
    if (!s) throw await race(); // lost the rotation race to a concurrent refresh
    return s;
  }

  async logout(userId: string, raw: string | undefined, ip?: string): Promise<void> {
    const t = raw ? await this.repo.findRefreshToken(this.hashSecret(raw)) : null;
    if (t && t.userId === userId) await this.repo.revokeFamily(userId, t.familyId); // only your own family
    await this.repo.audit('logout', userId, this.ipHash(ip));
  }

  /** Current role from the DB, or null if the user is gone. */
  async liveRole(userId: string): Promise<'admin' | 'user' | null> {
    return (await this.repo.findUserById(userId))?.role ?? null;
  }

  async me(userId: string) {
    const u = await this.repo.findUserById(userId);
    if (!u) throw problem(401, 'unauthorized', 'Authentication required');
    return { id: u.id, email: u.email, role: u.role, createdAt: u.createdAt };
  }
}
