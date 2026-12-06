import { inflateRawSync } from 'node:zlib';

/**
 * Upload content validation (T-014). Pure, no I/O. Inflates DOCX entries only under hard per-entry/total caps (maxOutputLength).
 * Policy: PDF and DOCX only, decided by magic bytes. Anything active or ambiguous is REJECTED, not
 * sanitised: encrypted PDF, PDF /JavaScript /JS /Launch /EmbeddedFile(s) /RichMedia /XFA, DOCX with
 * macros/embeddings/OLE/nested archives, zip bombs, polyglots (data after %%EOF or after the ZIP EOCD).
 * PDF /URI links are allowed (normal in resumes); /OpenAction /AA /SubmitForm /GoToR are rejected.
 * DOCX declared sizes are never trusted: every entry is inflated with a hard output cap and compared.
 * KNOWN LIMIT / MANDATORY T-015 ITEM: the PDF token scan sees only uncompressed objects; actions hidden in
 * Flate object streams (PDF 1.5) are NOT detected here. The parser must ignore all PDF actions/JS, run
 * sandboxed with time and memory caps, and never follow links or embedded files.
 */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MIME_PDF = 'application/pdf';
export const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const MAX_ENTRIES = 500;
const MAX_UNCOMPRESSED_TOTAL = 50 * 1024 * 1024;
const MAX_RATIO = 100;
const MAX_ENTRY_BYTES = 20 * 1024 * 1024;

export class UploadRejected extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}
const reject = (status: number, code: string, message: string): never => {
  throw new UploadRejected(status, code, message);
};

export function validateUpload(buf: Buffer): { mime: string } {
  if (buf.length === 0) reject(422, 'empty_file', 'File is empty');
  if (buf.length > MAX_UPLOAD_BYTES) reject(413, 'payload_too_large', 'File exceeds 5 MB');
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return validatePdf(buf);
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) return validateDocx(buf);
  return reject(415, 'unsupported_media_type', 'Only PDF and DOCX files are accepted');
}

/** Offset of a valid ZIP end-of-central-directory record that ends exactly at EOF, else -1. */
function findEocd(buf: Buffer): number {
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50 && i + 22 + buf.readUInt16LE(i + 20) === buf.length) return i;
  }
  return -1;
}

function validatePdf(buf: Buffer) {
  const text = buf.toString('latin1');
  if (!/%%EOF\s*$/.test(text.slice(-1024))) reject(422, 'polyglot', 'Data after PDF end marker');
  // the other format's signature ANYWHERE (not only at EOF): ~0.2% false-reject on random binary streams, accepted
  if (buf.includes(Buffer.from('PK\x03\x04', 'latin1')) || buf.includes(Buffer.from('PK\x05\x06', 'latin1'))) reject(422, 'polyglot', 'PDF carries a ZIP payload');
  if (text.includes('This program cannot be run in DOS mode')) reject(422, 'polyglot', 'PDF carries an executable');
  // names may hide behind #xx escapes (e.g. /J#61vaScript)
  const norm = text.replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  if (/\/Encrypt(?![A-Za-z0-9_.-])/.test(norm)) reject(422, 'encrypted_pdf', 'Encrypted or password-protected PDFs are not accepted');
  if (/\/(JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|XFA|OpenAction|AA|SubmitForm|GoToR)(?![A-Za-z0-9_.-])/.test(norm)) reject(422, 'active_content', 'PDF contains active or embedded content');
  return { mime: MIME_PDF };
}

interface Ent { name: string; off: number; comp: number; uncomp: number; method: number; flags: number; dataStart: number }
const CHECKED = /(^|\/)[^/]*\.rels$|^word\/settings\.xml$|^word\/document\.xml$/;

function validateDocx(buf: Buffer) {
  if (buf.subarray(0, 1030).includes('%PDF-')) reject(422, 'polyglot', 'DOCX carries a PDF header');
  const eocd = findEocd(buf);
  if (eocd === -1) return reject(422, 'polyglot', 'Not a clean ZIP container (data after end record)');
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOff = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) reject(422, 'zip_unsupported', 'ZIP64 is not accepted');
  if (count > MAX_ENTRIES) reject(422, 'zip_bomb', 'Too many archive entries');
  if (cdOff + cdSize !== eocd) reject(422, 'zip_corrupt', 'Corrupt ZIP directory');

  let p = cdOff;
  const ents: Ent[] = [];
  const names = new Set<string>();
  for (let n = 0; n < count; n++) {
    if (p + 46 > eocd || buf.readUInt32LE(p) !== 0x02014b50) return reject(422, 'zip_corrupt', 'Corrupt ZIP directory');
    const flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10);
    const comp = buf.readUInt32LE(p + 20), uncomp = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
    const ext = buf.readUInt32LE(p + 38), off = buf.readUInt32LE(p + 42);
    if (p + 46 + nl + el + cl > eocd) return reject(422, 'zip_corrupt', 'Corrupt ZIP directory');
    const nameBuf = buf.subarray(p + 46, p + 46 + nl);
    const name = nameBuf.toString('utf8');
    p += 46 + nl + el + cl;
    if (flags & 1) reject(422, 'encrypted_docx', 'Encrypted archive entries are not accepted');
    if (comp === 0xffffffff || uncomp === 0xffffffff || off === 0xffffffff) reject(422, 'zip_unsupported', 'ZIP64 is not accepted');
    if (method !== 0 && method !== 8) reject(422, 'zip_unsupported', 'Unsupported compression method');
    if (((ext >>> 16) & 0xf000) === 0xa000) reject(422, 'zip_path', 'Symlink entries are not accepted');
    if (name.startsWith('/') || name.includes('\\') || /^[A-Za-z]:/.test(name) || name.includes(String.fromCharCode(0)) || name.split('/').some((seg, i, a) => seg === '..' || seg === '.' || (seg === '' && i < a.length - 1))) reject(422, 'zip_path', 'Unsafe entry path');
    const lower = name.toLowerCase();
    if (/vbaproject|vbadata|\/activex\/|\/embeddings\/|\.(bin|exe|dll|so|js|vbs|ps1|sh|bat|cmd|jar|zip|docx|docm|xlsx|7z|rar|gz|tar|ole)$/.test(lower)) {
      reject(422, 'active_content', 'DOCX contains macros, embedded objects or nested archives');
    }
    if (names.has(lower)) reject(422, 'zip_corrupt', 'Duplicate entry names');
    names.add(lower);
    if (off + 30 > cdOff || buf.readUInt32LE(off) !== 0x04034b50) reject(422, 'zip_corrupt', 'Bad local header offset');
    const lnl = buf.readUInt16LE(off + 26), lel = buf.readUInt16LE(off + 28);
    if (!buf.subarray(off + 30, off + 30 + lnl).equals(nameBuf)) reject(422, 'zip_corrupt', 'Local and central names differ');
    ents.push({ name: lower, off, comp, uncomp, method, flags, dataStart: off + 30 + lnl + lel });
  }
  if (ents.length !== count || p !== eocd) reject(422, 'zip_corrupt', 'Corrupt ZIP directory');
  if (!names.has('[content_types].xml') || !names.has('word/document.xml')) reject(415, 'unsupported_media_type', 'Not a Word document');

  // layout: local entries must tile [0, cdOff) exactly (a data descriptor of 12/16 bytes may follow an entry)
  ents.sort((a, b) => a.off - b.off);
  let cursor = 0, prevDesc = false;
  for (const e of ents) {
    const gap = e.off - cursor;
    if (gap < 0 || (gap !== 0 && !(prevDesc && gap <= 16))) reject(422, 'zip_corrupt', 'Overlapping or unaccounted ZIP data');
    cursor = e.dataStart + e.comp;
    prevDesc = (e.flags & 8) !== 0;
    if (cursor > cdOff) reject(422, 'zip_corrupt', 'Entry runs past directory');
  }
  if (cdOff - cursor !== 0 && !(prevDesc && cdOff - cursor <= 16)) reject(422, 'zip_corrupt', 'Unaccounted data before directory');

  // never trust declared sizes: inflate with a hard output cap and compare
  let total = 0;
  const kept = new Map<string, Buffer>();
  for (const e of ents) {
    if (e.uncomp > MAX_ENTRY_BYTES) reject(422, 'zip_bomb', 'Entry too large');
    if (e.uncomp > 0 && e.uncomp / Math.max(e.comp, 1) > MAX_RATIO) reject(422, 'zip_bomb', 'Suspicious compression ratio');
    total += e.uncomp;
    if (total > MAX_UNCOMPRESSED_TOTAL) reject(422, 'zip_bomb', 'Archive expands too large');
    const raw = buf.subarray(e.dataStart, e.dataStart + e.comp);
    let out: Buffer;
    if (e.method === 0) out = raw;
    else {
      try {
        out = inflateRawSync(raw, { maxOutputLength: Math.max(1, e.uncomp) });
      } catch (err) {
        if ((err as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') return reject(422, 'zip_bomb', 'Entry is larger than declared');
        return reject(422, 'zip_corrupt', 'Corrupt compressed entry');
      }
    }
    if (out.length !== e.uncomp) reject(422, 'zip_bomb', 'Entry size differs from declared size');
    if (CHECKED.test(e.name)) kept.set(e.name, out);
  }
  if (total / buf.length > MAX_RATIO) reject(422, 'zip_bomb', 'Suspicious compression ratio');

  for (const [name, data] of kept) {
    const x = data.toString('utf8');
    if (name.endsWith('.rels') || name === 'word/settings.xml') {
      for (const tag of x.match(/<Relationship\b[^>]*>/g) ?? []) {
        if (/TargetMode\s*=\s*["']External["']/i.test(tag) && !/Type\s*=\s*"[^"]*\/hyperlink"/i.test(tag)) reject(422, 'active_content', 'DOCX references external content');
      }
      if (/attachedTemplate|oleObject/i.test(x) && /External/i.test(x)) reject(422, 'active_content', 'DOCX references external content');
    }
    if (name === 'word/document.xml' && /altChunk|subDocument/.test(x)) reject(422, 'active_content', 'DOCX includes external chunks');
  }
  return { mime: MIME_DOCX };
}
