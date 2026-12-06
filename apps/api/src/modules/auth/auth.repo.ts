import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../db/prisma.service.js';

/**
 * R9 pattern for every module repo: the acting user id is a required argument and part of every
 * `where` (userId, or createdBy for invites). Never look a row up by id alone.
 */
@Injectable()
export class AuthRepo {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  findUserByEmail(email: string) {
    return this.db.user.findUnique({ where: { email } });
  }

  findUserById(id: string) {
    return this.db.user.findUnique({ where: { id } });
  }

  /** Claims the invite and creates the user atomically; null when invite is invalid/used/expired or email taken. */
  async registerWithInvite(codeHash: string, email: string, passwordHash: string) {
    try {
      return await this.db.$transaction(async (tx) => {
        const inv = await tx.invite.findUnique({ where: { codeHash } });
        if (!inv) return null;
        const claim = await tx.invite.updateMany({ where: { id: inv.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
        if (claim.count !== 1) return null;
        const user = await tx.user.create({ data: { email, passwordHash, inviteUsed: inv.id } });
        await tx.invite.update({ where: { id: inv.id }, data: { usedBy: user.id } });
        return user;
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return null; // email taken; tx rolled back, invite stays unused
      throw e;
    }
  }

  createRefreshToken(d: { userId: string; tokenHash: string; familyId: string; expiresAt: Date }) {
    return this.db.refreshToken.create({ data: d });
  }

  findRefreshToken(tokenHash: string) {
    return this.db.refreshToken.findUnique({ where: { tokenHash } });
  }

  /** Revokes `oldId` and stores its successor; false if someone else rotated it first (= reuse). */
  rotateRefreshToken(oldId: string, next: { userId: string; tokenHash: string; familyId: string; expiresAt: Date }) {
    return this.db.$transaction(async (tx) => {
      const r = await tx.refreshToken.updateMany({ where: { id: oldId, userId: next.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      if (r.count !== 1) return false;
      await tx.refreshToken.create({ data: next });
      return true;
    });
  }

  async revokeFamily(userId: string, familyId: string) {
    await this.db.refreshToken.updateMany({ where: { userId, familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async audit(action: string, userId: string | null, ipHash: string | null, ref?: string) {
    await this.db.auditLog.create({ data: { action, userId, ipHash, ref } });
  }

  createInvite(createdBy: string, codeHash: string, expiresAt: Date) {
    return this.db.invite.create({ data: { createdBy, codeHash, expiresAt } });
  }

  listInvites(createdBy: string) {
    return this.db.invite.findMany({ where: { createdBy }, orderBy: { createdAt: 'desc' }, take: 200 });
  }

  /** Unused invites only; used ones are history. Returns false when not found / not yours. */
  async revokeInvite(createdBy: string, id: string) {
    const r = await this.db.invite.deleteMany({ where: { id, createdBy, usedAt: null } });
    return r.count === 1;
  }
}
