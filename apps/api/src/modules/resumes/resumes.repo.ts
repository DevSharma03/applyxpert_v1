import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../db/prisma.service.js';

/** R9: every method takes the acting userId and puts it in the where clause. */
@Injectable()
export class ResumesRepo {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  findUpload(userId: string, id: string) {
    return this.db.resumeUpload.findFirst({ where: { id, userId } });
  }

  findUploadBySha(userId: string, sha256: string) {
    return this.db.resumeUpload.findUnique({ where: { userId_sha256: { userId, sha256 } } });
  }

  createQuarantined(d: { userId: string; sha256: string; size: number; mime: string; storageName: string }) {
    return this.db.resumeUpload.create({ data: d });
  }

  /** System sweep, intentionally not user-scoped (no user context); only returns/deletes dead quarantined rows. */
  findStaleQuarantined(before: Date) {
    return this.db.resumeUpload.findMany({ where: { status: 'quarantined', createdAt: { lt: before } }, take: 200 });
  }

  async deleteStaleQuarantined(id: string, before: Date) {
    await this.db.resumeUpload.deleteMany({ where: { id, status: 'quarantined', createdAt: { lt: before } } });
  }

  async markReady(userId: string, id: string, mime: string) {
    await this.db.resumeUpload.updateMany({ where: { id, userId }, data: { status: 'ready', mime } });
  }

  async deleteUpload(userId: string, id: string) {
    await this.db.resumeUpload.deleteMany({ where: { id, userId } });
  }

  async audit(action: string, userId: string, ipHash: string | null, ref?: string) {
    await this.db.auditLog.create({ data: { action, userId, ipHash, ref } });
  }
}
