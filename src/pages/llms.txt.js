// /llms.txt: a plain summary for AI search and answer engines, following the llms.txt proposal.
import { TOOLS, SITE } from '../data/tools.js';

export function GET() {
  const lines = [
    `# ${SITE.name}`,
    '',
    `> ${SITE.name} (${SITE.origin}) is a free, open-source set of PDF tools that run entirely in the web browser: merge, split, compress, convert to and from images, extract text, rotate, remove and extract pages, add page numbers, watermark, password protect and unlock PDFs. Files are never uploaded; the work is done on the device with pdf-lib, pdf.js and qpdf compiled to WebAssembly.`,
    '',
    'Key facts:',
    `- Price: free, no sign-up, no watermark, no file limits. Licence: MIT. Source: ${SITE.repo}`,
    '- Privacy: no upload server. A Content-Security-Policy (and Connection-Allowlist in Chromium) limits the page to its own origin. Works offline once loaded.',
    '- Protect PDF uses AES-256 encryption. Unlock PDF only removes a password the user already knows; it does not crack passwords.',
    `- Made by ${SITE.author} (${SITE.authorUrl}).`,
    '',
    '## Tools',
    '',
    ...TOOLS.map((t) => `- [${t.name}](${SITE.origin}/${t.slug}/): ${t.description}`),
    '',
    '## More',
    '',
    `- [Privacy](${SITE.origin}/privacy/)`,
    `- [More free tools by ${SITE.author}](${SITE.hub})`,
    '',
  ];
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
