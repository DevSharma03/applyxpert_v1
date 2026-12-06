import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ENV, type Env } from '../../core/config/env.js';
import { AuthService } from '../auth/auth.service.js';
import { problem } from '../auth/decorators.js';
import { ResumesRepo } from './resumes.repo.js';
import { UploadRejected, validateUpload } from './upload-validator.js';

export const QUARANTINE_STALE_MS = 10 * 60_000;
const WAIT_TRIES = 50;
const WAIT_STEP_MS = 100;

type UploadRow = NonNullable<Awaited<ReturnType<ResumesRepo['findUploadBySha']>>>;
const view = (r: UploadRow) => ({ id: r.id, status: r.status, sha256: r.sha256, size: r.size, mime: r.mime, created_at: r.createdAt.toISOString() });

@Injectable()
export class ResumesService {
  constructor(private readonly repo: ResumesRepo, private readonly auth: AuthService, @Inject(ENV) private readonly env: Env) {}

  // Paths come only from UPLOAD_DIR + a fixed state dir + a server-made UUID; nothing user-controlled.
  private path(state: 'quarantine' | 'ready', name: string) {
    return join(this.env.UPLOAD_DIR, state, name);
  }

  async getUpload(userId: string, id: string) {
    const r = await this.repo.findUpload(userId, id);
    if (!r) throw new NotFoundException(); // other users' rows look absent (R9)
    return view(r);
  }

  /** Purges quarantined rows (and files) older than QUARANTINE_STALE_MS: their request died. Call lazily; a scheduler can call it later. */
  async sweepStale(now = Date.now()): Promise<number> {
    const before = new Date(now - QUARANTINE_STALE_MS);
    const rows = await this.repo.findStaleQuarantined(before);
    for (const r of rows) {
      await unlink(this.path('quarantine', r.storageName)).catch(() => undefined);
      await this.repo.deleteStaleQuarantined(r.id, before);
    }
    return rows.length;
  }

  /** Waits for a concurrent identical upload: ready row, 'gone' (it failed validation), or 'busy' (timed out). */
  private async waitForOther(userId: string, sha256: string): Promise<UploadRow | 'gone' | 'busy'> {
    for (let i = 0; i < WAIT_TRIES; i++) {
      const r = await this.repo.findUploadBySha(userId, sha256);
      if (!r) return 'gone';
      if (r.status === 'ready') return r;
      await new Promise((res) => setTimeout(res, WAIT_STEP_MS));
    }
    return 'busy';
  }

  /** Quarantine -> validate -> ready. Same user + same sha256 returns the existing READY record (created=false). */
  async upload(userId: string, ip: string | undefined, buf: Buffer) {
    const ipHash = this.auth.ipHash(ip);
    const sha256 = createHash('sha256').update(buf).digest('hex');
    await this.sweepStale().catch(() => undefined);

    for (let attempt = 0; attempt < 3; attempt++) {
      const dup = await this.repo.findUploadBySha(userId, sha256);
      if (dup?.status === 'ready') return { created: false, record: view(dup) };
      if (dup) {
        const w = await this.waitForOther(userId, sha256);
        if (w === 'busy') throw problem(409, 'upload_in_progress', 'The same file is still being processed; retry shortly');
        if (w !== 'gone') return { created: false, record: view(w) };
        continue; // other request failed and removed its row: validate ourselves
      }
      const r = await this.create(userId, ipHash, sha256, buf);
      if (r) return r;
    }
    throw problem(409, 'upload_in_progress', 'The same file is still being processed; retry shortly');
  }

  /** null when a concurrent identical upload won the unique key. */
  private async create(userId: string, ipHash: string | null, sha256: string, buf: Buffer) {
    const storageName = randomUUID();
    const q = this.path('quarantine', storageName);
    let row: UploadRow;
    try {
      row = await this.repo.createQuarantined({ userId, sha256, size: buf.length, mime: 'application/octet-stream', storageName });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return null;
      throw e;
    }
    try {
      await mkdir(join(this.env.UPLOAD_DIR, 'quarantine'), { recursive: true, mode: 0o700 });
      await mkdir(join(this.env.UPLOAD_DIR, 'ready'), { recursive: true, mode: 0o700 });
      await writeFile(q, buf, { mode: 0o600, flag: 'wx' });
      const { mime } = validateUpload(buf);
      await rename(q, this.path('ready', storageName));
      await this.repo.markReady(userId, row.id, mime);
      await this.repo.audit('resume_upload_accepted', userId, ipHash, row.id);
      return { created: true, record: view({ ...row, status: 'ready', mime }) };
    } catch (e) {
      await Promise.all([unlink(q).catch(() => undefined), unlink(this.path('ready', storageName)).catch(() => undefined)]);
      await this.repo.deleteUpload(userId, row.id);
      if (e instanceof UploadRejected) {
        await this.repo.audit('resume_upload_rejected', userId, ipHash, e.code); // code only, never content
        throw problem(e.status, e.code, e.message);
      }
      throw e;
    }
  }
}
