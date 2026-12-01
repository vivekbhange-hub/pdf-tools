// qpdf (compiled to WebAssembly) does the jobs pdf-lib cannot: encryption, decryption and stream recompression.
// These helpers build the command line and read the result. The runner is supplied by the caller:
//   run(args, inputBytes) → Promise<{ code, log: string[], out: Uint8Array | null }>
// In the browser it is a Web Worker (src/lib/browser/qpdf.js); in tests it is qpdf-wasm called directly.
import { UserError } from './errors.js';

export const IN = '/in.pdf';
export const OUT = '/out.pdf';

function randomPassword() {
  const a = new Uint8Array(18);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 24);
}

function finish({ code, log, out }, what) {
  const text = (log || []).join('\n');
  // 0 = success, 3 = success with warnings. Anything else failed.
  if ((code === 0 || code === 3) && out?.length) return out;
  if (/invalid password/i.test(text)) throw new UserError('That password is not right. Check it and try again.');
  if (/not encrypted|is not encrypted/i.test(text)) throw new UserError('This PDF is not password protected, so there is nothing to unlock.');
  if (/not a PDF|can't find PDF header|unable to find trailer/i.test(text)) throw new UserError('This file could not be read as a PDF. It may be damaged.');
  throw new UserError(`Could not ${what} this PDF. ${text.split('\n').filter(Boolean).at(-1) || ''}`.trim());
}

/**
 * Adds a password with AES-256 encryption.
 * ownerPassword is what lifts the restrictions; when left blank a random one is used,
 * so the restrictions cannot be lifted by someone who only knows the open password.
 */
export async function protect(run, bytes, { password, ownerPassword = '', noPrint = false, noCopy = false, noEdit = false } = {}) {
  if (!password) throw new UserError('Type a password to protect the PDF with.');
  if (password.length < 4) throw new UserError('Use a password of at least 4 characters.');
  const restricted = noPrint || noCopy || noEdit;
  const owner = ownerPassword || (restricted ? randomPassword() : password);
  const args = ['--encrypt', `--user-password=${password}`, `--owner-password=${owner}`, '--bits=256'];
  if (noPrint) args.push('--print=none');
  if (noCopy) args.push('--extract=n');
  if (noEdit) args.push('--modify=none');
  args.push('--', IN, OUT);
  return finish(await run(args, bytes), 'protect');
}

/** Removes the password (and any print or copy restrictions) when you know the password. */
export async function unlock(run, bytes, { password = '' } = {}) {
  const check = await run(['--requires-password', IN], bytes);
  // --requires-password: 3 = encrypted but opens without a password; 2 = not encrypted, or
  // (with "invalid password" in the log) encrypted and needing one; 0 = needs one.
  const needsPassword = check.code === 0 || /invalid password/i.test(check.log.join(' '));
  if (check.code === 2 && !needsPassword) throw new UserError('This PDF is not password protected, so there is nothing to unlock.');
  if (needsPassword && !password) throw new UserError('This PDF needs its password to open. Type it, then try again.');
  return finish(await run(['--decrypt', `--password=${password}`, IN, OUT], bytes), 'unlock');
}

/**
 * Rewrites the file more compactly: packs objects into compressed streams and recompresses
 * every flate stream at the highest level. With lossy, qpdf also turns large uncompressed or
 * flate-compressed images into JPEGs when that is smaller.
 */
export async function optimize(run, bytes, { lossy = false, quality = 75 } = {}) {
  const args = ['--object-streams=generate', '--compress-streams=y', '--recompress-flate', '--compression-level=9', '--remove-unreferenced-resources=yes'];
  if (lossy) args.push('--optimize-images', `--jpeg-quality=${Math.round(quality)}`, '--oi-min-width=64', '--oi-min-height=64');
  args.push(IN, OUT);
  return finish(await run(args, bytes), 'compress');
}
