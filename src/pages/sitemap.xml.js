import { TOOLS, SITE } from '../data/tools.js';

export function GET() {
  const paths = ['/', ...TOOLS.map((t) => `/${t.slug}/`), '/privacy/'];
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths
    .map((p) => `  <url><loc>${new URL(p, SITE.origin).href}</loc><lastmod>${SITE.updated}</lastmod></url>`).join('\n')}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml' } });
}
