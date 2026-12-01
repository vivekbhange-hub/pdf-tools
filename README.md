# Private PDF

**Free PDF tools that never upload your files.**
Merge, split, compress, convert, rotate, number, watermark, protect and unlock PDFs. Everything runs in your browser.

**Live:** https://pdf.vivekbhange.tech

## Tools

| Organise | Compress | Convert | Edit | Security |
|---|---|---|---|---|
| [Merge PDF](https://pdf.vivekbhange.tech/merge-pdf/) | [Compress PDF](https://pdf.vivekbhange.tech/compress-pdf/) | [JPG to PDF](https://pdf.vivekbhange.tech/jpg-to-pdf/) | [Add page numbers](https://pdf.vivekbhange.tech/add-page-numbers/) | [Protect PDF](https://pdf.vivekbhange.tech/protect-pdf/) |
| [Split PDF](https://pdf.vivekbhange.tech/split-pdf/) | | [PNG to PDF](https://pdf.vivekbhange.tech/png-to-pdf/) | [Watermark PDF](https://pdf.vivekbhange.tech/watermark-pdf/) | [Unlock PDF](https://pdf.vivekbhange.tech/unlock-pdf/) |
| [Rotate PDF](https://pdf.vivekbhange.tech/rotate-pdf/) | | [PDF to JPG](https://pdf.vivekbhange.tech/pdf-to-jpg/) | | |
| [Remove pages](https://pdf.vivekbhange.tech/remove-pages/) | | [PDF to PNG](https://pdf.vivekbhange.tech/pdf-to-png/) | | |
| [Extract pages](https://pdf.vivekbhange.tech/extract-pages/) | | [PDF to Text](https://pdf.vivekbhange.tech/pdf-to-text/) | | |

## Why it is private

- **No upload server.** The browser downloads the tool (JavaScript plus WebAssembly) and does the work itself. Files are read from disk into memory and saved back to disk.
- **Locked to its own origin.** `public/_headers` sends a `Content-Security-Policy` with `connect-src 'self'`, and a `Connection-Allowlist` header for browsers that support it, so the page cannot send data to any other site.
- **Works offline.** Load a page, switch off your internet, and the tool still works.
- **No third-party requests.** Fonts, pdf.js data files and the qpdf WebAssembly build are all served from the site.

## What it deliberately does not do

- **Unlock PDF does not crack passwords.** It removes a password you already know, or print and copy restrictions from a PDF that opens without one.
- **Compression only touches images.** Text, fonts and vector drawings are kept exactly. CMYK and other unusual JPEGs are left alone rather than risk changing their colours. If a file cannot be made smaller, you get the original back.
- **Watermarks and page numbers use the built-in Helvetica font**, so they support Latin characters only for now.
- **Merging keeps the pages, not document extras** such as the bookmark outline or fillable form fields.

## Run it locally

Requires Node 22.23.4 or newer (see `.nvmrc`).

```sh
npm install
npm run dev      # http://localhost:4340
npm test         # PDF operations, page ranges, and qpdf protect/unlock/optimise in Node
npm run build    # static site in dist/
```

`npm run dev` and `npm run build` first copy the qpdf and pdf.js runtime files from `node_modules` into `public/vendor/` (ignored by git).

## How it works

| File | Job |
|---|---|
| `src/lib/pdf-ops.js` | Every job pdf-lib can do: merge, split, extract, remove, rotate, page numbers, watermark, images to PDF (with EXIF orientation), and the JPEG recompression pass for Compress. Pure functions, tested in Node. |
| `src/lib/qpdf-jobs.js` | Builds qpdf command lines for protect (AES-256), unlock and the lossless or lossy repack, and turns qpdf's output into plain-English errors. |
| `src/lib/ranges.js` | Parses page ranges like `1-3, 5, 8-`. |
| `public/workers/qpdf.js` | Runs [qpdf](https://github.com/qpdf/qpdf) ([WebAssembly build](https://github.com/neslinesli93/qpdf-wasm)) in a Web Worker, one fresh instance per job. |
| `src/lib/browser/` | Browser-only helpers: the qpdf worker client, [pdf.js](https://github.com/mozilla/pdf.js) for PDF to image and text, and canvas-based JPEG encoding. |
| `src/scripts/app.js` | The page glue: choosing and ordering files, options, running a job, downloads and the ZIP. The PDF engine loads on first use, so pages stay light. |
| `src/data/tools.js` | Every tool page's text, options, steps and FAQ. Add a page here. |

## Deploy

It's a static site. On Cloudflare Pages: build command `npm run build`, output folder `dist`, environment variable `NODE_VERSION=22.23.4`. Cloudflare Pages applies `public/_headers` automatically.

## Roadmap

- Organise pages visually: thumbnails to reorder, rotate and delete
- Sign PDF and fill forms
- OCR for scanned PDFs (make them searchable)
- Word, Excel and PowerPoint to PDF (LibreOffice in WebAssembly)
- Image watermarks, and fonts for non-Latin scripts
- Offline install (PWA)

## Author

Built by [Vivek Bhange](https://vivekbhange.tech), Full-Stack AI Engineer.
See this project on my portfolio: https://vivekbhange.tech/projects/pdf-tools/
More free tools: https://vivekbhange.tech/tools/pdf/

## Licence

MIT. qpdf is licensed under Apache-2.0, pdf.js under Apache-2.0 and pdf-lib under MIT.
