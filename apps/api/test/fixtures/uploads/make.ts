// Fixture generators (code, not binaries). Tiny valid PDF/DOCX plus hostile variants.
import { crc32, deflateRawSync } from 'node:zlib';

export interface ZipEntry { name: string; data: Buffer; flags?: number; fakeUncompressed?: number }

/** Minimal ZIP writer (deflate). `fakeUncompressed` lies in the central directory to model a bomb. */
export function zip(entries: ZipEntry[]): Buffer {
  const locals: Buffer[] = [], central: Buffer[] = [];
  let off = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name), comp = deflateRawSync(e.data), size = e.fakeUncompressed ?? e.data.length;
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(e.flags ?? 0, 6); l.writeUInt16LE(8, 8);
    l.writeUInt32LE(crc32(e.data), 14); l.writeUInt32LE(comp.length, 18); l.writeUInt32LE(size, 22); l.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(e.flags ?? 0, 8); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc32(e.data), 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(size, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    locals.push(l, name, comp); central.push(c, name);
    off += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

/** `salt` makes distinct-but-valid files (different sha256). */
export const docx = (salt = '', extra: ZipEntry[] = []) =>
  zip([
    { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
    { name: 'word/document.xml', data: Buffer.from(`<w:document>Jane Doe ${salt}</w:document>`) },
    ...extra,
  ]);

export const pdf = (body = '', salt = '') =>
  Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog ${body} >>\nendobj\n% ${salt}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`, 'latin1');

export const encryptedPdf = () => pdf('/Encrypt 2 0 R');
export const jsPdf = () => pdf('/OpenAction << /S /JavaScript /JS (app.alert(1)) >>');
export const obfuscatedJsPdf = () => pdf('/OpenAction << /S /J#61vaScript >>');
export const zipPolyglotPdf = () => Buffer.concat([pdf(), docx()]);
export const exeTailPdf = () => Buffer.concat([pdf(), Buffer.from('MZ\x90\x00 This program cannot be run in DOS mode.')]);
export const macroDocx = () => docx('', [{ name: 'word/vbaProject.bin', data: Buffer.from('x') }]);
export const nestedDocx = () => docx('', [{ name: 'word/media/inner.zip', data: Buffer.from('x') }]);
export const manyEntriesDocx = () => docx('', Array.from({ length: 600 }, (_, i) => ({ name: `word/p${i}.xml`, data: Buffer.from('a') })));
/** 200 KB of zeros deflates to ~200 B: real ratio > 100. */
export const ratioBombDocx = () => docx('', [{ name: 'word/big.xml', data: Buffer.alloc(200_000) }]);
/** central directory claims 1 GB */
export const liarBombDocx = () => docx('', [{ name: 'word/big.xml', data: Buffer.from('a'), fakeUncompressed: 1 << 30 }]);
export const exePrefixDocx = () => Buffer.concat([Buffer.from('MZ'), docx()]);
export const trailingJunkDocx = () => Buffer.concat([docx(), Buffer.from('junk')]);

// ---- security-review adversarial set ----
/** PDF header + DOCX bytes + trailing %%EOF: EOCD is not at EOF, so only a signature scan catches it. */
export const pdfZipEocdBeforeEof = () => Buffer.concat([Buffer.from('%PDF-1.4\n'), docx(), Buffer.from('\n%%EOF\n')]);
/** PDF header inside the first 1 KB of a DOCX (reverse polyglot). */
export const pdfPrefixDocx = () => Buffer.concat([Buffer.from('%PDF-1.4\n'), docx()]);
/** 5 junk bytes between the last entry and the central directory (unaccounted gap). */
export const gapDocx = () => {
  const z = docx(), eocd = z.length - 22, cdOff = z.readUInt32LE(eocd + 16);
  const out = Buffer.concat([z.subarray(0, cdOff), Buffer.from('junk!'), z.subarray(cdOff)]);
  out.writeUInt32LE(cdOff + 5, out.length - 22 + 16);
  return out;
};
/** 50 MB real entry declared as 100 bytes. */
export const liarSmallDocx = () => docx('', [{ name: 'word/big.xml', data: Buffer.alloc(50_000_000), fakeUncompressed: 100 }]);
export const extTemplateDocx = () =>
  docx('', [{ name: 'word/_rels/settings.xml.rels', data: Buffer.from('<Relationships><Relationship Type="http://x/attachedTemplate" Target="http://169.254.169.254/x.dotm" TargetMode="External"/></Relationships>') }]);
export const hyperlinkDocx = () =>
  docx('', [{ name: 'word/_rels/document.xml.rels', data: Buffer.from('<Relationships><Relationship Type="http://x/relationships/hyperlink" Target="https://example.com" TargetMode="External"/></Relationships>') }]);
export const altChunkDocx = () =>
  zip([
    { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
    { name: 'word/document.xml', data: Buffer.from('<w:document><w:altChunk r:id="x"/></w:document>') },
  ]);
export const backslashDocx = () => docx('', [{ name: 'word\\evil.xml', data: Buffer.from('a') }]);
export const driveDocx = () => docx('', [{ name: 'C:evil.xml', data: Buffer.from('a') }]);
/** stamp unix symlink mode into external attrs of the last central entry named `name` */
export const symlinkDocx = () => {
  const z = docx('', [{ name: 'word/link.xml', data: Buffer.from('target') }]);
  const eocd = z.length - 22, cdOff = z.readUInt32LE(eocd + 16);
  let p = cdOff, last = p;
  while (p < eocd) { last = p; p += 46 + z.readUInt16LE(p + 28) + z.readUInt16LE(p + 30) + z.readUInt16LE(p + 32); }
  z.writeUInt32LE((0o120777 << 16) >>> 0, last + 38);
  return z;
};
export const openActionPdf = () => pdf('/OpenAction << /S /SubmitForm /F (http://x) >>');
export const aaPdf = () => pdf('/AA << /O 3 0 R >>');
export const uriPdf = () => pdf('/URI (https://example.com)');
