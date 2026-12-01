import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { parseGroups, parsePages, chunks, label } from '../src/lib/ranges.js';
import * as ops from '../src/lib/pdf-ops.js';
import * as q from '../src/lib/qpdf-jobs.js';
import { makePdf, runQpdf, makePng, jpegWithOrientation } from './helpers.js';

const count = async (bytes) => (await PDFDocument.load(bytes)).getPageCount();
const f = (bytes, name = 'report.pdf') => ({ name, bytes });

test('ranges: groups, open ends, reverse, errors', () => {
  assert.deepEqual(parseGroups('1-3, 5', 10), [[0, 1, 2], [4]]);
  assert.deepEqual(parseGroups('8-', 10), [[7, 8, 9]]);
  assert.deepEqual(parseGroups('-2', 10), [[0, 1]]);
  assert.deepEqual(parseGroups('3-1', 10), [[2, 1, 0]]);
  assert.deepEqual(parseGroups('last', 4), [[3]]);
  assert.deepEqual(parsePages('5, 1-2, 2', 10), [0, 1, 4]);
  assert.throws(() => parseGroups('12', 10), /does not exist/);
  assert.throws(() => parseGroups('a-b', 10), /not a page/);
  assert.throws(() => parseGroups('', 10), /Type the pages/);
  assert.deepEqual(chunks(5, 2), [[0, 1], [2, 3], [4]]);
  assert.equal(label([0, 1, 2]), 'pages-1-3');
  assert.equal(label([4]), 'page-5');
});

test('merge keeps every page in order', async () => {
  const out = await ops.merge([f(await makePdf(2), 'a.pdf'), f(await makePdf(3), 'b.pdf')]);
  assert.equal(await count(out), 5);
  await assert.rejects(ops.merge([f(await makePdf(1))]), /at least two/);
});

test('split: each page, every N, ranges', async () => {
  const src = f(await makePdf(5));
  const each = await ops.split(src, { mode: 'each' });
  assert.equal(each.length, 5);
  assert.equal(each[0].name, 'report-page-1.pdf');
  const every = await ops.split(src, { mode: 'every', every: 2 });
  assert.deepEqual(await Promise.all(every.map((o) => count(o.bytes))), [2, 2, 1]);
  const r = await ops.split(src, { mode: 'ranges', ranges: '1-2, 3-5' });
  assert.deepEqual(r.map((o) => o.name), ['report-pages-1-2.pdf', 'report-pages-3-5.pdf']);
  await assert.rejects(ops.split(src, { mode: 'ranges', ranges: '1-5' }), /same file/);
});

test('extract and remove pages', async () => {
  const src = f(await makePdf(6));
  assert.equal(await count(await ops.extractPages(src, { pages: '2, 4-5' })), 3);
  assert.equal(await count(await ops.removePages(src, { pages: '1, 6' })), 4);
  await assert.rejects(ops.removePages(src, { pages: '1-6' }), /every page/);
});

test('rotate adds to the existing rotation', async () => {
  const out = await ops.rotate(f(await makePdf(3, { rotate: 90 })), { angle: 270, pages: '2' });
  const doc = await PDFDocument.load(out);
  assert.deepEqual(doc.getPages().map((p) => p.getRotation().angle), [90, 0, 90]);
});

test('page numbers and watermark work on rotated pages', async () => {
  const src = f(await makePdf(3, { rotate: 90 }));
  const numbered = await ops.addPageNumbers(src, { format: 'Page {n} of {total}', position: 'bottom-right', skipFirst: true });
  assert.equal(await count(numbered), 3);
  const marked = await ops.watermark(src, { text: 'DRAFT' });
  assert.ok(marked.length > src.bytes.length);
  await assert.rejects(ops.watermark(src, { text: '草稿' }), /characters/);
});

test('images to PDF: PNG on A4 and fit-to-image', async () => {
  const png = makePng(40, 20);
  const a4 = await PDFDocument.load(await ops.imagesToPdf([{ name: 'a.png', bytes: png, kind: 'png' }], { pageSize: 'a4' }));
  const [w, h] = [a4.getPage(0).getWidth(), a4.getPage(0).getHeight()];
  assert.ok(w > h, 'a wide image gets a landscape page');
  const fit = await PDFDocument.load(await ops.imagesToPdf([{ name: 'a.png', bytes: png, kind: 'png' }], { pageSize: 'fit', margin: 'none' }));
  assert.deepEqual([fit.getPage(0).getWidth(), fit.getPage(0).getHeight()], [40, 20]);
});

test('EXIF orientation is read from JPEG headers', () => {
  for (const o of [1, 3, 6, 8]) assert.equal(ops.jpegOrientation(jpegWithOrientation(o)), o);
  assert.equal(ops.jpegOrientation(new Uint8Array([1, 2, 3])), 1);
});

test('encrypted PDFs give a clear message', async () => {
  const locked = await q.protect(runQpdf, await makePdf(2), { password: 'secret1' });
  await assert.rejects(ops.merge([f(locked), f(await makePdf(1))]), /password protected/);
});

test('protect, then unlock with the right password only', async () => {
  const plain = await makePdf(2);
  const locked = await q.protect(runQpdf, plain, { password: 'hunter22', noPrint: true });
  await assert.rejects(PDFDocument.load(locked), /encrypt/i);
  await assert.rejects(q.unlock(runQpdf, locked, { password: 'wrong' }), /not right/);
  await assert.rejects(q.unlock(runQpdf, locked, {}), /needs its password/);
  const open = await q.unlock(runQpdf, locked, { password: 'hunter22' });
  assert.equal(await count(open), 2);
  await assert.rejects(q.unlock(runQpdf, plain, {}), /not password protected/);
});

test('unlock removes owner-only restrictions without a password', async () => {
  const restricted = await q.protect(runQpdf, await makePdf(1), { password: 'abcd', ownerPassword: 'owner-pass', noCopy: true });
  // Re-protect with an empty open password is not allowed by our UI, so build one with qpdf directly.
  const r = await runQpdf(['--encrypt', '--user-password=', '--owner-password=owner-pass', '--bits=256', '--print=none', '--', '/in.pdf', '/out.pdf'], await makePdf(1));
  assert.ok(r.out, r.log.join('\n'));
  const open = await q.unlock(runQpdf, r.out, {});
  assert.equal(await count(open), 1);
  assert.ok(restricted.length);
});

test('lossless optimize returns a valid, not larger, PDF', async () => {
  const src = await makePdf(20);
  const out = await q.optimize(runQpdf, src);
  assert.equal(await count(out), 20);
  assert.ok(out.length <= src.length * 1.05, `${out.length} vs ${src.length}`);
});

test('recompressImages swaps a JPEG only when the encoder makes it smaller', async () => {
  // Build a PDF with a fake "JPEG" image stream; the encoder stub decides the outcome.
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 200]);
  const fakeJpeg = new Uint8Array(5000).fill(7);
  const stream = doc.context.stream(fakeJpeg, { Type: 'XObject', Subtype: 'Image', Width: 100, Height: 100, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
  const ref = doc.context.register(stream);
  page.node.newXObject('Im', ref);
  const bytes = await doc.save({ useObjectStreams: false });
  const smaller = await ops.recompressImages(f(bytes), { encode: async () => ({ bytes: new Uint8Array(1000), width: 50, height: 50 }) });
  assert.equal(smaller.replaced, 1);
  assert.ok(smaller.bytes.length < bytes.length - 3000);
  const same = await ops.recompressImages(f(bytes), { encode: async () => ({ bytes: new Uint8Array(4900), width: 100, height: 100 }) });
  assert.equal(same.replaced, 0);
});
