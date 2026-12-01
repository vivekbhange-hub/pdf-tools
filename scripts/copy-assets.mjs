// Copies the WebAssembly and data files the tools load at run time into public/vendor/ (ignored by git).
// They are served from this site, so the pages never fetch anything from another server.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const out = new URL('../public/vendor/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const qpdf = dirname(require.resolve('@neslinesli93/qpdf-wasm'));
const pdfjs = dirname(require.resolve('pdfjs-dist/package.json'));

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'qpdf'), { recursive: true });
for (const f of ['qpdf.js', 'qpdf.wasm']) cpSync(join(qpdf, f), join(out, 'qpdf', f));
for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) cpSync(join(pdfjs, d), join(out, 'pdfjs', d), { recursive: true });
console.log('Copied qpdf and pdf.js assets to public/vendor/');
