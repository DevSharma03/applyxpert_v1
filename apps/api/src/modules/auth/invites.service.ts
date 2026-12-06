import { Injectable } from '@nestjs/common';
import { AuthRepo } from './auth.repo.js';
import { AuthService } from './auth.service.js';
import { randomToken } from './crypto.js';
import { problem } from './decorators.js';

@Injectable()
export class InvitesService {
  constructor(private readonly repo: AuthRepo, private readonly auth: AuthService) {}

  async create(adminId: string, days = 7, ip?: string) {
    const code = randomToken(24);
    const inv = await this.repo.createInvite(adminId, this.auth.hashSecret(code), new Date(Date.now() + days * 86_400_000));
    await this.repo.audit('invite_create', adminId, this.auth.ipHash(ip), inv.id);
    return { id: inv.id, code, expiresAt: inv.expiresAt };
  }

  async list(adminId: string) {
    const now = Date.now();
    return (await this.repo.listInvites(adminId)).map((i) => ({
      id: i.id,
      createdAt: i.createdAt,
      expiresAt: i.expiresAt,
      usedAt: i.usedAt,
      status: i.usedAt ? ('used' as const) : i.expiresAt.getTime() <= now ? ('expired' as const) : ('active' as const),
    }));
  }

  async revoke(adminId: string, id: string, ip?: string) {
    if (!(await this.repo.revokeInvite(adminId, id))) throw problem(404, 'not_found', 'Invite not found');
    await this.repo.audit('invite_revoke', adminId, this.auth.ipHash(ip), id);
  }
}
