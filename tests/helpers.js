// Test helpers: build small PDFs and images in memory, and run qpdf-wasm directly in Node.
import { createRequire } from 'node:module';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { deflateSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const createQpdf = require('@neslinesli93/qpdf-wasm');

export async function makePdf(pages = 3, { size = [300, 400], rotate = 0 } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pages; i++) {
    const p = doc.addPage(size);
    p.drawText(`Page ${i}`, { x: 40, y: 200, size: 24, font });
    if (rotate) p.setRotation({ type: 'degrees', angle: rotate });
  }
  return doc.save();
}

export async function pageTexts(bytes) {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => p.getSize());
}

/** Runs qpdf the way the browser worker does: one fresh instance per job. */
export async function runQpdf(args, input) {
  const log = [];
  // qpdf-wasm binds console.log/error when an instance is created and ignores print/printErr,
  // so swap them in just for the creation.
  const orig = [console.log, console.error];
  console.log = console.error = (...a) => log.push(a.join(' '));
  let q;
  try { q = await createQpdf({}); } finally { [console.log, console.error] = orig; }
  q.FS.writeFile('/in.pdf', input);
  let code;
  try { code = q.callMain(args); } catch (e) {
    if (typeof e?.status === 'number') code = e.status; else throw e;
  }
  let out = null;
  try { out = q.FS.readFile('/out.pdf'); } catch {}
  return { code, log, out };
}

/** A tiny valid PNG of w×h solid red pixels. */
export function makePng(w = 4, h = 2) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw[y * (w * 3 + 1) + 1 + x * 3] = 255;
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

/** Just enough of a JPEG header to carry an EXIF orientation tag (for the parser test). */
export function jpegWithOrientation(o) {
  const tiff = [0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0, 0, 0];
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const len = app1.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 0xff, ...app1, 0xff, 0xda, 0, 2]);
}
