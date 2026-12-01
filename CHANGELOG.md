# Changelog

## 0.1.0 (2026-11-28)

First release at https://pdf.vivekbhange.tech.

- 15 tool pages: merge, split, compress, JPG to PDF, PNG to PDF, PDF to JPG, PDF to PNG, PDF to text, rotate, remove pages, extract pages, add page numbers, watermark, protect (AES-256) and unlock.
- Everything runs in the browser with pdf-lib, pdf.js and qpdf compiled to WebAssembly. Files are never uploaded.
- Content-Security-Policy and Connection-Allowlist headers limit every page to its own origin.
- Compression re-encodes photos with the browser's JPEG encoder, then repacks the file with qpdf; the original is kept if nothing gets smaller.
- Phone photos are placed the right way up using their EXIF orientation, without re-encoding.
