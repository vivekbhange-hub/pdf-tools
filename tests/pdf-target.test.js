import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitPdf, LADDER } from '../src/lib/pdf-target.js';

// A photo-heavy PDF: 2 MB of images that shrink with quality × maxDim², plus 40 KB of text and fonts.
const photoPdf = async (step) => {
  if (step.lossless) return { size: 2_100_000 };
  const k = step.quality * (step.maxDim / 2400) ** 2;
  return { size: Math.round(40_000 + 2_000_000 * k), step };
};

test('finds the gentlest setting that fits', async () => {
  const r = await fitPdf(photoPdf, 500 * 1024);
  assert.equal(r.fits, true);
  assert.ok(r.result.size <= 500 * 1024);
  // The next gentler step must not fit, otherwise the search was too aggressive.
  if (r.index > 0) assert.ok((await photoPdf(LADDER[r.index - 1])).size > 500 * 1024);
  assert.ok(r.tries <= 5, `tries ${r.tries}`);
});

test('a smaller target needs a stronger step', async () => {
  const a = await fitPdf(photoPdf, 500 * 1024);
  const b = await fitPdf(photoPdf, 200 * 1024);
  assert.equal(b.fits, true);
  assert.ok(b.index > a.index);
});

test('already under the target: keep the original, compress nothing', async () => {
  let calls = 0;
  const r = await fitPdf(async () => { calls++; return { size: 1 }; }, 200 * 1024, { originalSize: 150 * 1024 });
  assert.equal(r.keepOriginal, true);
  assert.equal(calls, 0);
});

test('a text-only PDF that cannot reach the target returns the smallest result, not a fake fit', async () => {
  const textPdf = async (step) => ({ size: step.lossless ? 310_000 : 312_000 });
  const r = await fitPdf(textPdf, 100 * 1024);
  assert.equal(r.fits, false);
  assert.equal(r.result.size, 310_000);
});
