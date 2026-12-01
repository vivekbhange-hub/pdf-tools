// Page ranges as people type them: "1-3, 5, 8-". Pages are 1-based for people, 0-based in code.

import { UserError } from './errors.js';

export class RangeError_ extends UserError {}

/**
 * Parses "1-3, 5, 8-" into groups of 0-based page indices, one group per comma-separated part.
 * "8-" runs to the last page, "-3" starts at page 1, "last" means the last page.
 */
export function parseGroups(text, pageCount) {
  const parts = String(text ?? '').split(/[,;]+/).map((s) => s.trim()).filter(Boolean);
  if (!parts.length) throw new RangeError_('Type the pages you want, for example 1-3, 5.');
  const num = (s, part) => {
    if (/^(last|end)$/i.test(s)) return pageCount;
    if (!/^\d+$/.test(s)) throw new RangeError_(`"${part}" is not a page or a range. Use numbers like 2 or 4-7.`);
    const n = Number(s);
    if (n < 1 || n > pageCount) throw new RangeError_(`Page ${n} does not exist. This file has ${pageCount} page${pageCount === 1 ? '' : 's'}.`);
    return n;
  };
  return parts.map((part) => {
    const m = part.replace(/\s+/g, '').match(/^([^-–]*)[-–]([^-–]*)$/);
    if (!m) return [num(part, part) - 1];
    const a = m[1] === '' ? 1 : num(m[1], part);
    const b = m[2] === '' ? pageCount : num(m[2], part);
    const out = [];
    if (a <= b) for (let i = a; i <= b; i++) out.push(i - 1);
    else for (let i = a; i >= b; i--) out.push(i - 1);
    return out;
  });
}

/** All pages named in the text, once each, in page order. */
export function parsePages(text, pageCount) {
  return [...new Set(parseGroups(text, pageCount).flat())].sort((x, y) => x - y);
}

/** Splits [0..count) into chunks of `size` pages. */
export function chunks(count, size) {
  const n = Math.max(1, Math.floor(Number(size) || 1));
  const out = [];
  for (let i = 0; i < count; i += n) out.push(Array.from({ length: Math.min(n, count - i) }, (_, k) => i + k));
  return out;
}

/** "pages-1-3" for [0,1,2], "page-5" for [4], "pages-2-4-9" for a scattered list. */
export function label(indices) {
  if (indices.length === 1) return `page-${indices[0] + 1}`;
  const contiguous = indices.every((v, i) => i === 0 || v === indices[i - 1] + 1);
  if (contiguous) return `pages-${indices[0] + 1}-${indices.at(-1) + 1}`;
  return `pages-${indices.slice(0, 4).map((i) => i + 1).join('-')}${indices.length > 4 ? '-etc' : ''}`;
}
