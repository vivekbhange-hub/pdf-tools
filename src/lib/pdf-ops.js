// Every PDF job that pdf-lib can do on its own. Pure functions: bytes in, bytes out.
// They run the same in the browser and in Node (see tests/), and never touch the network.
import {
  PDFDocument, PDFName, PDFRawStream, PDFNumber, PDFArray, StandardFonts, rgb, degrees,
  pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject,
} from 'pdf-lib';
import { parseGroups, parsePages, chunks, label } from './ranges.js';

import { UserError } from './errors.js';
export { UserError };

export const baseName = (name) => String(name || 'document').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80) || 'document';

export async function load(bytes, name = 'This file') {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    if (/encrypt/i.test(e?.name + e?.message)) throw new UserError(`${name} is password protected. Open Unlock PDF first, then try again.`);
    throw new UserError(`${name} could not be read as a PDF. It may be damaged or not a PDF at all.`);
  }
}

export async function pageCount(bytes) {
  return (await load(bytes)).getPageCount();
}

async function subset(src, indices) {
  const out = await PDFDocument.create({ updateMetadata: false });
  const pages = await out.copyPages(src, indices);
  pages.forEach((p) => out.addPage(p));
  return out.save();
}

/** files: [{ name, bytes }] in the order they should appear. */
export async function merge(files) {
  if (files.length < 2) throw new UserError('Add at least two PDFs to merge.');
  const out = await PDFDocument.create({ updateMetadata: false });
  for (const f of files) {
    const src = await load(f.bytes, f.name);
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  return out.save();
}

/** mode: 'each' (one file per page), 'every' (every N pages) or 'ranges' ("1-3, 4-9" → two files). */
export async function split(file, { mode = 'each', every = 2, ranges = '' } = {}) {
  const src = await load(file.bytes, file.name);
  const n = src.getPageCount();
  let groups;
  if (mode === 'ranges') groups = parseGroups(ranges, n);
  else if (mode === 'every') groups = chunks(n, every);
  else groups = chunks(n, 1);
  if (groups.length === 1 && groups[0].length === n) throw new UserError('That would give back the same file. Pick smaller ranges.');
  const base = baseName(file.name);
  const out = [];
  for (const g of groups) out.push({ name: `${base}-${label(g)}.pdf`, bytes: await subset(src, g) });
  return out;
}

export async function extractPages(file, { pages }) {
  const src = await load(file.bytes, file.name);
  const keep = parsePages(pages, src.getPageCount());
  return subset(src, keep);
}

export async function removePages(file, { pages }) {
  const src = await load(file.bytes, file.name);
  const n = src.getPageCount();
  const drop = new Set(parsePages(pages, n));
  const keep = src.getPageIndices().filter((i) => !drop.has(i));
  if (!keep.length) throw new UserError('That would remove every page. Leave at least one.');
  return subset(src, keep);
}

/** angle: 90, 180 or 270 (clockwise). pages: '' for all. */
export async function rotate(file, { angle = 90, pages = '' } = {}) {
  const doc = await load(file.bytes, file.name);
  const all = doc.getPages();
  const which = String(pages).trim() ? parsePages(pages, all.length) : all.map((_, i) => i);
  for (const i of which) {
    const p = all[i];
    p.setRotation(degrees((((p.getRotation().angle + Number(angle)) % 360) + 360) % 360));
  }
  return doc.save();
}

// Pages can carry /Rotate. These helpers let us place text in the page as the reader sees it.
function view(page) {
  const { x, y, width, height } = page.getCropBox();
  const r = ((page.getRotation().angle % 360) + 360) % 360;
  const swap = r === 90 || r === 270;
  return { x, y, w: width, h: height, r, vw: swap ? height : width, vh: swap ? width : height };
}
function toUser(v, vx, vy) {
  switch (v.r) {
    case 90: return { x: v.x + v.w - vy, y: v.y + vx };
    case 180: return { x: v.x + v.w - vx, y: v.y + v.h - vy };
    case 270: return { x: v.x + vy, y: v.y + v.h - vx };
    default: return { x: v.x + vx, y: v.y + vy };
  }
}

function checkText(font, text) {
  try { font.encodeText(text); } catch {
    throw new UserError('This text has characters the built-in font cannot draw. Use plain Latin letters, numbers and punctuation for now.');
  }
}

/**
 * position: 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right' | 'top-left'
 * format: uses {n} and {total}, for example "Page {n} of {total}".
 */
export async function addPageNumbers(file, { position = 'bottom-center', format = '{n}', start = 1, size = 11, margin = 28, skipFirst = false } = {}) {
  const doc = await load(file.bytes, file.name);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const first = skipFirst ? 1 : 0;
  const total = pages.length - first + Number(start) - 1;
  const [vert, horiz] = String(position).split('-');
  size = Number(size); margin = Number(margin);
  checkText(font, String(format).replaceAll('{n}', '0').replaceAll('{total}', '0'));
  pages.forEach((page, i) => {
    if (i < first) return;
    const text = String(format).replaceAll('{n}', String(i - first + Number(start))).replaceAll('{total}', String(total));
    const v = view(page);
    const tw = font.widthOfTextAtSize(text, size);
    const vx = horiz === 'left' ? margin : horiz === 'right' ? v.vw - margin - tw : (v.vw - tw) / 2;
    const vy = vert === 'top' ? v.vh - margin - size * 0.75 : margin;
    const at = toUser(v, vx, vy);
    page.drawText(text, { x: at.x, y: at.y, size, font, color: rgb(0.15, 0.15, 0.15), rotate: degrees(v.r) });
  });
  return doc.save();
}

const hex = (h) => {
  const m = String(h).replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  return m ? rgb(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255) : rgb(0.5, 0.5, 0.5);
};

/** A line of text across the middle of every page. angle is counter-clockwise, as the reader sees it. */
export async function watermark(file, { text = 'CONFIDENTIAL', size = 60, opacity = 0.2, angle = 45, color = '#d33a2c', pages = '' } = {}) {
  text = String(text).trim();
  if (!text) throw new UserError('Type the watermark text.');
  const doc = await load(file.bytes, file.name);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  checkText(font, text);
  const all = doc.getPages();
  const which = String(pages).trim() ? parsePages(pages, all.length) : all.map((_, i) => i);
  size = Number(size); angle = Number(angle);
  const a = (angle * Math.PI) / 180;
  for (const i of which) {
    const page = all[i];
    const v = view(page);
    // Shrink the text if it would run off a small page.
    const fit = Math.min(size, (Math.hypot(v.vw, v.vh) * 0.8 * size) / font.widthOfTextAtSize(text, size));
    const tw = font.widthOfTextAtSize(text, fit);
    const cap = fit * 0.7;
    const vx = v.vw / 2 - Math.cos(a) * (tw / 2) + Math.sin(a) * (cap / 2);
    const vy = v.vh / 2 - Math.sin(a) * (tw / 2) - Math.cos(a) * (cap / 2);
    const at = toUser(v, vx, vy);
    page.drawText(text, { x: at.x, y: at.y, size: fit, font, color: hex(color), opacity: Number(opacity), rotate: degrees(angle + v.r) });
  }
  return doc.save();
}

/** Reads the EXIF orientation (1-8) from JPEG bytes. 1 when there is none. */
export function jpegOrientation(bytes) {
  const b = bytes;
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  let i = 2;
  while (i + 4 < b.length) {
    if (b[i] !== 0xff) return 1;
    const marker = b[i + 1];
    const len = (b[i + 2] << 8) | b[i + 3];
    if (marker === 0xda) return 1; // image data starts; no EXIF before it
    if (marker === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) {
      const t = i + 10; // TIFF header
      const le = b[t] === 0x49;
      const u16 = (o) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
      const u32 = (o) => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0);
      const ifd = t + u32(t + 4);
      const count = u16(ifd);
      for (let k = 0; k < count; k++) {
        const e = ifd + 2 + k * 12;
        if (e + 12 > b.length) break;
        if (u16(e) === 0x0112) { const o = u16(e + 8); return o >= 1 && o <= 8 ? o : 1; }
      }
      return 1;
    }
    i += 2 + len;
  }
  return 1;
}

// Maps the unit square onto the box (x, y, W, H) so the image shows the right way up for each EXIF orientation.
function orientMatrix(o, x, y, W, H) {
  switch (o) {
    case 2: return [-W, 0, 0, H, x + W, y];
    case 3: return [-W, 0, 0, -H, x + W, y + H];
    case 4: return [W, 0, 0, -H, x, y + H];
    case 5: return [0, -H, -W, 0, x + W, y + H];
    case 6: return [0, -H, W, 0, x, y + H];
    case 7: return [0, H, W, 0, x, y];
    case 8: return [0, H, -W, 0, x + W, y];
    default: return [W, 0, 0, H, x, y];
  }
}

const PAGE_SIZES = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008] };
const MARGINS = { none: 0, small: 18, large: 42 };

/**
 * images: [{ name, bytes, kind: 'jpg' | 'png' }] in page order.
 * pageSize: 'fit' (page is the size of the image) | 'a4' | 'letter' | 'legal'
 * orientation: 'auto' | 'portrait' | 'landscape'
 */
export async function imagesToPdf(images, { pageSize = 'a4', orientation = 'auto', margin = 'small' } = {}) {
  if (!images.length) throw new UserError('Add at least one image.');
  const doc = await PDFDocument.create({ updateMetadata: false });
  for (const img of images) {
    let embedded;
    try {
      embedded = img.kind === 'png' ? await doc.embedPng(img.bytes) : await doc.embedJpg(img.bytes);
    } catch {
      throw new UserError(`${img.name} could not be read as an image.`);
    }
    const o = img.kind === 'jpg' ? jpegOrientation(img.bytes) : 1;
    const swap = o >= 5;
    const iw = swap ? embedded.height : embedded.width;
    const ih = swap ? embedded.width : embedded.height;
    let pw, ph;
    const m = MARGINS[margin] ?? 18;
    if (pageSize === 'fit') {
      // Pixels become points (1/72 inch), capped so huge photos stay within PDF limits.
      const k = Math.min(1, 14000 / Math.max(iw, ih));
      pw = iw * k + 2 * m; ph = ih * k + 2 * m;
    } else {
      [pw, ph] = PAGE_SIZES[pageSize] || PAGE_SIZES.a4;
      const land = orientation === 'landscape' || (orientation === 'auto' && iw > ih);
      if (land) [pw, ph] = [ph, pw];
    }
    const page = doc.addPage([pw, ph]);
    const k = Math.min((pw - 2 * m) / iw, (ph - 2 * m) / ih);
    const W = iw * k, H = ih * k;
    const x = (pw - W) / 2, y = (ph - H) / 2;
    // W×H is the box as the reader sees it; the matrix turns or mirrors the stored pixels into it.
    const box = orientMatrix(o, x, y, W, H);
    const name = page.node.newXObject('Image', embedded.ref);
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...box), drawObject(name), popGraphicsState());
  }
  return doc.save();
}

const N = (s) => PDFName.of(s);

function isOnlyDct(filter) {
  if (filter === N('DCTDecode')) return true;
  return filter instanceof PDFArray && filter.size() === 1 && filter.get(0) === N('DCTDecode');
}

// RGB or grey JPEGs we can safely decode and re-encode. CMYK, Lab and indexed images are left alone.
function colourKind(dict) {
  const cs = dict.lookup(N('ColorSpace'));
  if (cs === N('DeviceRGB')) return 'rgb';
  if (cs === N('DeviceGray')) return 'gray';
  if (cs instanceof PDFArray && cs.get(0) === N('ICCBased')) {
    const icc = cs.lookup(1);
    const n = icc?.dict?.lookup(N('N'));
    if (n instanceof PDFNumber && n.asNumber() === 3) return 'rgb';
    if (n instanceof PDFNumber && n.asNumber() === 1) return 'gray';
  }
  return null;
}

/**
 * Re-encodes the JPEG photos inside a PDF at a lower quality and, if asked, a lower resolution.
 * encode(jpegBytes, { width, height, quality, maxDim }) → { bytes, width, height } | null is supplied by the caller
 * (the browser uses a canvas). An image is only replaced when the new one is clearly smaller.
 */
export async function recompressImages(file, { quality = 0.7, maxDim = 2000, encode, onProgress } = {}) {
  const doc = await load(file.bytes, file.name);
  const ctx = doc.context;
  const candidates = [];
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const d = obj.dict;
    if (d.get(N('Subtype')) !== N('Image') || !isOnlyDct(d.get(N('Filter')))) continue;
    if (d.lookup(N('Mask')) instanceof PDFArray || d.get(N('Decode')) || d.get(N('ImageMask'))) continue;
    const bpc = d.lookup(N('BitsPerComponent'));
    if (bpc instanceof PDFNumber && bpc.asNumber() !== 8) continue;
    const kind = colourKind(d);
    if (!kind) continue;
    candidates.push({ ref, obj, kind });
  }
  let before = 0, after = 0, replaced = 0;
  for (let i = 0; i < candidates.length; i++) {
    const { ref, obj, kind } = candidates[i];
    onProgress?.(i, candidates.length);
    const d = obj.dict;
    const width = d.lookup(N('Width'))?.asNumber?.() ?? 0;
    const height = d.lookup(N('Height'))?.asNumber?.() ?? 0;
    const res = await encode(obj.contents, { width, height, quality, maxDim, kind });
    before += obj.contents.length;
    if (!res || res.bytes.length >= obj.contents.length * 0.92) { after += obj.contents.length; continue; }
    const nd = d.clone(ctx);
    nd.set(N('Width'), PDFNumber.of(res.width));
    nd.set(N('Height'), PDFNumber.of(res.height));
    nd.set(N('Filter'), N('DCTDecode'));
    nd.delete(N('DecodeParms'));
    nd.set(N('Length'), PDFNumber.of(res.bytes.length));
    if (kind === 'gray') nd.set(N('ColorSpace'), N('DeviceRGB')); // a canvas always gives back RGB
    ctx.assign(ref, PDFRawStream.of(nd, res.bytes));
    after += res.bytes.length;
    replaced++;
  }
  return { bytes: await doc.save(), images: candidates.length, replaced, before, after };
}

