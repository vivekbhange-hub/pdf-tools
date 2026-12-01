// Image decoding and encoding with the browser's own codecs (no libraries, nothing uploaded).
import { UserError } from '../errors.js';

/** Re-encodes JPEG bytes at a quality (0-1), shrinking so the longest side is at most maxDim. */
export async function encodeJpeg(bytes, { quality = 0.7, maxDim = 2000 } = {}) {
  let bmp;
  try {
    // PDF viewers ignore EXIF orientation, so keep the pixels as stored.
    bmp = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }), { imageOrientation: 'none' });
  } catch {
    return null; // a JPEG flavour the browser cannot decode; leave it as it is
  }
  const k = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
  const width = Math.max(1, Math.round(bmp.width * k));
  const height = Math.max(1, Math.round(bmp.height * k));
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, width, height);
  bmp.close();
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height };
}

const sniff = (b) => {
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  return null;
};

/**
 * Gets any image the browser can open into JPEG or PNG bytes that pdf-lib can embed.
 * JPEG and PNG pass through untouched. WebP, GIF, AVIF, BMP and (in Safari) HEIC are converted:
 * PNG when the image has transparency, otherwise a high-quality JPEG.
 */
export async function toEmbeddable(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (kind) return { name: file.name, bytes, kind };
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    const heic = /\.(heic|heif)$/i.test(file.name);
    throw new UserError(heic
      ? `${file.name} is a HEIC photo, which this browser cannot open. On iPhone, set Camera > Formats to "Most Compatible", or open this page in Safari.`
      : `${file.name} is not an image this browser can open.`);
  }
  const canvas = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  let alpha = false;
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 3; i < data.length; i += 4 * 7) if (data[i] < 255) { alpha = true; break; }
  const type = alpha ? 'image/png' : 'image/jpeg';
  const blob = await canvas.convertToBlob({ type, quality: 0.92 });
  return { name: file.name, bytes: new Uint8Array(await blob.arrayBuffer()), kind: alpha ? 'png' : 'jpg' };
}
