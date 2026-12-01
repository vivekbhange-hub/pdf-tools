// pdf.js for the jobs that need to draw or read pages: PDF to image and PDF to text.
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { UserError } from '../errors.js';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export async function openPdf(bytes, name = 'This file') {
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    cMapUrl: '/vendor/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/vendor/pdfjs/standard_fonts/',
    wasmUrl: '/vendor/pdfjs/wasm/',
    iccUrl: '/vendor/pdfjs/iccs/',
    enableXfa: false,
  });
  try {
    return await task.promise;
  } catch (e) {
    if (e?.name === 'PasswordException') throw new UserError(`${name} is password protected. Open Unlock PDF first, then try again.`);
    throw new UserError(`${name} could not be read as a PDF. It may be damaged or not a PDF at all.`);
  }
}

/** Frees the worker memory pdf.js holds for a document. */
export function closePdf(doc) {
  doc?.loadingTask?.destroy?.();
}

/** Draws page n (1-based) at `dpi` and returns an image Blob. */
export async function renderPage(doc, n, { dpi = 150, type = 'image/jpeg', quality = 0.9 } = {}) {
  const page = await doc.getPage(n);
  let scale = dpi / 72;
  let viewport = page.getViewport({ scale });
  // Browsers cap canvas size; stay well inside it.
  const cap = Math.min(1, Math.sqrt(40e6 / (viewport.width * viewport.height)), 12000 / Math.max(viewport.width, viewport.height));
  if (cap < 1) { scale *= cap; viewport = page.getViewport({ scale }); }
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvas, viewport, background: type === 'image/png' ? 'rgba(0,0,0,0)' : '#ffffff' }).promise;
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  canvas.width = canvas.height = 0;
  page.cleanup();
  if (!blob) throw new UserError(`Page ${n} was too large to turn into an image.`);
  return blob;
}

/** The text of page n, with line breaks where the PDF has them. */
export async function pageText(doc, n) {
  const page = await doc.getPage(n);
  const content = await page.getTextContent();
  let text = '';
  for (const item of content.items) {
    if (!('str' in item)) continue;
    text += item.str + (item.hasEOL ? '\n' : '');
  }
  page.cleanup();
  return text.replace(/[ \t]+\n/g, '\n').trim();
}
