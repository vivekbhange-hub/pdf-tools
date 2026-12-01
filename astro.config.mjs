import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://pdf.vivekbhange.tech',
  trailingSlash: 'always',
  // Keep every script in its own file so the Content-Security-Policy needs no 'unsafe-inline'.
  vite: { build: { assetsInlineLimit: 0 } },
});
