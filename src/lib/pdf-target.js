// "Compress PDF to 200 KB". Only photos and scans inside the PDF are re-encoded (text, fonts and drawings
// stay vector and selectable), so the search walks a ladder from gentle to strong image settings and
// keeps the gentlest one that fits. Pure logic: compressAt(step) is supplied by the caller.

/** From gentlest to strongest. The first step only repacks the file (no image changes). */
export const LADDER = [
  { lossless: true },
  { quality: 0.85, maxDim: 2400 },
  { quality: 0.75, maxDim: 2000 },
  { quality: 0.65, maxDim: 1750 },
  { quality: 0.55, maxDim: 1500 },
  { quality: 0.47, maxDim: 1250 },
  { quality: 0.4, maxDim: 1050 },
  { quality: 0.33, maxDim: 900 },
  { quality: 0.27, maxDim: 780 },
  { quality: 0.22, maxDim: 650 },
];

/**
 * @param compressAt (step, index) => Promise<{ size: number, ... }>; anything else is passed back.
 * @param targetBytes the size to fit under.
 * @param opts.originalSize if the original already fits, nothing is done.
 * Sizes are assumed to shrink (roughly) as the ladder gets stronger, so a binary search finds the
 * gentlest step that fits in about four tries. Returns { result, index, fits, keepOriginal, tries }.
 */
export async function fitPdf(compressAt, targetBytes, { ladder = LADDER, originalSize = null } = {}) {
  if (originalSize != null && originalSize <= targetBytes) return { keepOriginal: true, fits: true, tries: 0 };
  const seen = new Map();
  const at = async (i) => { if (!seen.has(i)) seen.set(i, await compressAt(ladder[i], i)); return seen.get(i); };
  const smallestSeen = () => [...seen.entries()].reduce((a, b) => (b[1].size < a[1].size ? b : a));

  const last = ladder.length - 1;
  const strongest = await at(last);
  if (strongest.size > targetBytes) {
    // Out of reach. For text-heavy files a plain repack can beat re-encoded images, so try it too.
    if (ladder[0].lossless) await at(0);
    const [index, result] = smallestSeen();
    return { result, index, fits: false, tries: seen.size };
  }
  let lo = 0, hi = last, best = last;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((await at(mid)).size <= targetBytes) { best = mid; hi = mid - 1; } else lo = mid + 1;
  }
  return { result: await at(best), index: best, fits: true, tries: seen.size };
}
