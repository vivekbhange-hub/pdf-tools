// Browser glue for every tool page. Reads files from the device, runs the chosen job in memory
// and offers the results as downloads. Nothing here makes a network request with file data.
import { runQpdf } from '../lib/browser/qpdf.js';
import { fitPdf, LADDER } from '../lib/pdf-target.js';

// The PDF engine (pdf-lib, about 400 KB) loads on first use, so the page itself stays light.
let ops, qpdf, parsePages;
let loading;
const loadLibs = () => (loading ??= Promise.all([import('../lib/pdf-ops.js'), import('../lib/qpdf-jobs.js'), import('../lib/ranges.js')])
  .then(([a, b, c]) => { ops = a; qpdf = b; parsePages = c.parsePages; }));

const root = document.querySelector('[data-tool]');
if (root) init(root);

function init(root) {
  const cfg = JSON.parse(root.dataset.config);
  const $ = (s) => root.querySelector(s);
  const input = $('#file');
  const drop = $('[data-drop]');
  const list = $('[data-files]');
  const panel = $('[data-panel]');
  const form = $('[data-opts]');
  const runBtn = $('[data-run]');
  const statusEl = $('[data-status]');
  const results = $('[data-results]');
  const announcer = $('[data-announce]');
  let items = []; // { id, file, meta }
  let urls = [];
  let busy = false;
  let seq = 0;

  const isPdfFile = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
  const isImageFile = (f) => f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp|gif|avif|bmp)$/i.test(f.name);
  const accepts = (f) => (cfg.accept === 'pdf' ? isPdfFile(f) : isImageFile(f));

  let announceTimer;
  const announce = (msg) => {
    announcer.textContent = '';
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => { announcer.textContent = msg; }, 150);
  };
  const setStatus = (msg, kind = '') => { statusEl.textContent = msg; statusEl.dataset.kind = kind; };

  // ---- choosing files -------------------------------------------------------
  function addFiles(fileList) {
    const all = [...fileList];
    const good = all.filter(accepts);
    const skipped = all.length - good.length;
    if (!good.length) {
      setStatus(cfg.accept === 'pdf' ? 'That is not a PDF. Choose a file ending in .pdf.' : 'Those are not images this tool can use.', 'error');
      return;
    }
    loadLibs();
    const fresh = good.map((file) => ({ id: ++seq, file, meta: '' }));
    items = cfg.multiple ? items.concat(fresh) : fresh.slice(0, 1);
    setStatus(skipped ? `${skipped} file${skipped > 1 ? 's were' : ' was'} skipped because ${skipped > 1 ? 'they are' : 'it is'} not ${cfg.accept === 'pdf' ? 'a PDF' : 'an image'}.` : '');
    clearResults();
    render();
    announce(`${items.length} file${items.length === 1 ? '' : 's'} chosen.`);
    if (cfg.accept === 'pdf') fresh.forEach(readMeta);
  }

  async function readMeta(item) {
    try {
      await loadLibs();
      const bytes = new Uint8Array(await item.file.arrayBuffer());
      const n = await ops.pageCount(bytes);
      item.meta = `${n} page${n === 1 ? '' : 's'}`;
      item.pages = n;
    } catch (e) {
      item.meta = /password/i.test(e.message) ? 'Password protected' : 'Could not read';
      item.locked = /password/i.test(e.message);
    }
    render();
  }

  input.addEventListener('change', () => { if (input.files?.length) addFiles(input.files); input.value = ''; });

  // Dropping files anywhere on the page counts, and stops the browser from opening the file instead.
  let depth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  document.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; drop.classList.add('is-over'); });
  document.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) drop.classList.remove('is-over'); });
  document.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    drop.classList.remove('is-over');
    if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  });

  // ---- the file list --------------------------------------------------------
  const size = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function render() {
    list.hidden = !items.length;
    panel.hidden = !items.length;
    const many = items.length > 1;
    list.innerHTML = items.map((it, i) => `
      <li data-id="${it.id}">
        <span class="file-ico" aria-hidden="true">${cfg.accept === 'pdf' ? 'PDF' : 'IMG'}</span>
        <span class="file-name"><b>${esc(it.file.name)}</b><small>${size(it.file.size)}${it.meta ? ' · ' + esc(it.meta) : ''}</small></span>
        <span class="file-acts">
          ${many ? `<button type="button" class="icon-btn" data-act="up" ${i === 0 ? 'disabled' : ''} aria-label="Move ${esc(it.file.name)} up">↑</button>
          <button type="button" class="icon-btn" data-act="down" ${i === items.length - 1 ? 'disabled' : ''} aria-label="Move ${esc(it.file.name)} down">↓</button>` : ''}
          <button type="button" class="icon-btn" data-act="remove" aria-label="Remove ${esc(it.file.name)}">✕</button>
        </span>
      </li>`).join('') + (cfg.multiple ? `<li class="add-more"><label for="file" class="btn ghost">+ Add more</label></li>` : '');
    if (cfg.op === 'unlock' || cfg.op === 'protect') {
      const it = items[0];
      if (cfg.op === 'protect' && it?.locked) setStatus('This PDF already has a password. Unlock it first if you want to change it.', 'error');
    }
  }

  list.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const li = btn.closest('li');
    const i = items.findIndex((it) => String(it.id) === li.dataset.id);
    const act = btn.dataset.act;
    const name = items[i].file.name;
    if (act === 'remove') {
      items.splice(i, 1);
      render();
      announce(`${name} removed.`);
      (list.querySelector('[data-act]') || runBtn).focus?.();
      clearResults();
      return;
    }
    const j = act === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    render();
    clearResults();
    announce(`${name} moved to position ${j + 1} of ${items.length}.`);
    const again = list.querySelector(`li[data-id="${items[j].id}"] [data-act="${act}"]`);
    (again && !again.disabled ? again : list.querySelector(`li[data-id="${items[j].id}"] [data-act="${act === 'up' ? 'down' : 'up'}"]`))?.focus();
  });

  $('[data-clear]').addEventListener('click', () => {
    items = [];
    render();
    clearResults();
    setStatus('');
    input.focus();
  });

  // ---- options --------------------------------------------------------------
  function readOptions() {
    const o = {};
    if (!form) return o;
    for (const el of form.elements) {
      if (!el.name || el.closest('[hidden]')) continue;
      o[el.name] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value;
    }
    return o;
  }
  function applyWhen() {
    if (!form) return;
    const values = {};
    for (const el of form.elements) if (el.name) values[el.name] = el.type === 'checkbox' ? String(el.checked) : el.value;
    form.querySelectorAll('[data-when]').forEach((field) => {
      const rule = JSON.parse(field.dataset.when);
      field.hidden = !Object.entries(rule).every(([k, v]) => (Array.isArray(v) ? v.includes(values[k]) : values[k] === v));
    });
  }
  form?.addEventListener('input', applyWhen);
  form?.addEventListener('submit', (e) => { e.preventDefault(); runBtn.click(); });
  applyWhen();
  // Warm the engine when the browser is idle, so the first click feels instant.
  (window.requestIdleCallback || setTimeout)(() => loadLibs(), { timeout: 4000 });

  // ---- results --------------------------------------------------------------
  function clearResults() {
    urls.forEach((u) => URL.revokeObjectURL(u));
    urls = [];
    results.hidden = true;
    results.innerHTML = '';
  }
  const link = (blob, name) => { const u = URL.createObjectURL(blob); urls.push(u); return u; };

  async function showResults(outputs, notes = [], preview = '') {
    clearResults();
    const rows = outputs.map((o) => `<li><a class="dl" href="${link(o.blob, o.name)}" download="${esc(o.name)}"><span>${esc(o.name)}</span><small>${size(o.blob.size)}</small></a></li>`).join('');
    results.innerHTML = `
      <h2 class="results-title">Done. ${outputs.length === 1 ? 'Your file is ready.' : `${outputs.length} files are ready.`}</h2>
      ${notes.length ? `<ul class="notes">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      ${outputs.length > 1 ? `<p><button type="button" class="btn primary big" data-zip>Download all as ZIP</button></p>` : ''}
      <ul class="dl-list">${rows}</ul>
      ${preview ? `<div class="preview"><div class="preview-head"><b>Preview</b><button type="button" class="btn ghost" data-copy>Copy text</button></div><textarea readonly rows="12" aria-label="Extracted text">${esc(preview)}</textarea></div>` : ''}
      <p class="again">Want to do something else with it? <a href="/">See all tools</a>.</p>`;
    results.hidden = false;
    results.querySelector('[data-zip]')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Zipping…';
      const { zipSync } = await import('fflate');
      const files = {};
      for (const o of outputs) files[o.name] = [new Uint8Array(await o.blob.arrayBuffer()), { level: 0 }];
      const zip = new Blob([zipSync(files)], { type: 'application/zip' });
      const a = document.createElement('a');
      a.href = link(zip, 'files.zip');
      a.download = `${ops.baseName(items[0]?.file.name || cfg.slug)}-${cfg.slug}.zip`;
      a.click();
      btn.disabled = false;
      btn.textContent = 'Download all as ZIP';
    });
    results.querySelector('[data-copy]')?.addEventListener('click', async (e) => {
      try { await navigator.clipboard.writeText(preview); e.currentTarget.textContent = 'Copied'; } catch { results.querySelector('textarea').select(); }
    });
    results.querySelector('.dl, [data-zip]')?.focus();
    // Single file: start the download straight away as well.
    if (outputs.length === 1) results.querySelector('.dl').click();
  }

  // ---- running --------------------------------------------------------------
  runBtn.addEventListener('click', async () => {
    if (busy || !items.length) return;
    busy = true;
    runBtn.disabled = true;
    root.classList.add('is-busy');
    clearResults();
    setStatus('Working on it. This happens on your device, so big files can take a moment…', 'busy');
    try {
      await loadLibs();
      const job = JOBS[cfg.op];
      const res = await job(items, readOptions(), (msg) => setStatus(msg, 'busy'));
      setStatus('');
      await showResults(res.outputs, res.notes, res.preview);
      announce('Done. Your download is ready.');
    } catch (e) {
      const expected = ops && e instanceof ops.UserError;
      if (!expected) console.error(e);
      const msg = expected ? e.message : `Something went wrong: ${e?.message || e}. If it keeps happening, please report it on GitHub.`;
      setStatus(msg, 'error');
      announce(msg);
    } finally {
      busy = false;
      runBtn.disabled = false;
      root.classList.remove('is-busy');
    }
  });
}

// ---- the jobs ---------------------------------------------------------------
const bytesOf = async (item) => new Uint8Array(await item.file.arrayBuffer());
const pdfBlob = (bytes) => new Blob([bytes], { type: 'application/pdf' });
const named = async (item) => ({ name: item.file.name, bytes: await bytesOf(item) });
const out = (name, bytes) => ({ name, blob: pdfBlob(bytes) });
const pct = (a, b) => Math.round((1 - b / a) * 100);
const mb = (n) => (n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

async function eachFile(items, progress, fn) {
  const outputs = [];
  for (let i = 0; i < items.length; i++) {
    if (items.length > 1) progress(`Working on ${items[i].file.name} (${i + 1} of ${items.length})…`);
    outputs.push(await fn(await named(items[i])));
  }
  return { outputs };
}

/**
 * Compress to a target size: walks LADDER (gentle to strong image settings, see src/lib/pdf-target.js)
 * with a binary search and keeps the gentlest result that fits. Text and fonts are never rasterised,
 * so a PDF made mostly of text may not reach a small target; then the smallest result is returned
 * with a plain explanation.
 */
async function compressToTarget(f, targetKb, label, progress, encodeJpeg) {
  const targetBytes = Math.round(targetKb * 1024);
  const kb = targetKb >= 1024 ? `${+(targetKb / 1024).toFixed(2)} MB` : `${+targetKb} KB`;
  const r = await fitPdf(async (step, i) => {
    progress(`Trying setting ${i + 1} of ${LADDER.length} for ${label}…`);
    let bytes = f.bytes, images = 0;
    if (!step.lossless) {
      const rec = await ops.recompressImages(f, { quality: step.quality, maxDim: step.maxDim, encode: encodeJpeg });
      if (rec.bytes.length < bytes.length) bytes = rec.bytes;
      images = rec.images;
    }
    try {
      const packed = await qpdf.optimize(runQpdf, bytes, step.lossless ? {} : { lossy: true, quality: Math.round(step.quality * 100) });
      if (packed.length < bytes.length) bytes = packed;
    } catch {
      try { const packed = await qpdf.optimize(runQpdf, bytes); if (packed.length < bytes.length) bytes = packed; } catch {}
    }
    return { size: bytes.length, bytes, images };
  }, targetBytes, { originalSize: f.bytes.length });
  if (r.keepOriginal) return { bytes: f.bytes, note: `${f.name} is already ${mb(f.bytes.length)}, under ${kb}, so it was left as it is.` };
  if (r.fits) return { bytes: r.result.bytes, note: `${f.name}: target ${kb} → got ${mb(r.result.size)} (was ${mb(f.bytes.length)}). Text stays sharp and selectable.` };
  const smallest = Math.min(r.result.size, f.bytes.length);
  const why = r.result.images > 0
    ? 'Even at the lowest photo quality, the rest of the file (text, fonts and drawings) is kept sharp and cannot be shrunk further.'
    : "This PDF is mostly text and fonts, which can't be shrunk further without losing quality.";
  return { bytes: r.result.size < f.bytes.length ? r.result.bytes : f.bytes, note: `Could not get ${f.name} under ${kb}. Smallest possible: ${mb(smallest)}. ${why}` };
}

const COMPRESS = {
  balanced: { quality: 0.72, maxDim: 1750, qpdfQuality: 75 },
  strong: { quality: 0.5, maxDim: 1170, qpdfQuality: 50 },
};

const JOBS = {
  merge: async (items) => {
    if (items.length < 2) throw new ops.UserError('Add at least two PDFs to merge.');
    return { outputs: [out('merged.pdf', await ops.merge(await Promise.all(items.map(named))))] };
  },

  split: async ([item], o) => {
    const parts = await ops.split(await named(item), o);
    return { outputs: parts.map((p) => out(p.name, p.bytes)) };
  },

  extract: async ([item], o) => {
    const f = await named(item);
    return { outputs: [out(`${ops.baseName(f.name)}-extracted.pdf`, await ops.extractPages(f, o))] };
  },

  remove: async ([item], o) => {
    const f = await named(item);
    return { outputs: [out(`${ops.baseName(f.name)}-edited.pdf`, await ops.removePages(f, o))] };
  },

  rotate: (items, o, progress) => eachFile(items, progress, async (f) => out(`${ops.baseName(f.name)}-rotated.pdf`, await ops.rotate(f, o))),

  numbers: async ([item], o) => {
    const f = await named(item);
    return { outputs: [out(`${ops.baseName(f.name)}-numbered.pdf`, await ops.addPageNumbers(f, o))] };
  },

  watermark: (items, o, progress) => eachFile(items, progress, async (f) => out(`${ops.baseName(f.name)}-watermarked.pdf`, await ops.watermark(f, o))),

  compress: async (items, o, progress) => {
    const outputs = [];
    const notes = [];
    const { encodeJpeg } = await import('../lib/browser/images.js');
    for (let i = 0; i < items.length; i++) {
      const f = await named(items[i]);
      const label = items.length > 1 ? `${f.name} (${i + 1} of ${items.length})` : f.name;
      if (o.targetKb > 0) {
        const r = await compressToTarget(f, o.targetKb, label, progress, encodeJpeg);
        notes.push(r.note);
        outputs.push(out(`${ops.baseName(f.name)}-compressed.pdf`, r.bytes));
        continue;
      }
      let best = f.bytes;
      const consider = (b) => { if (b && b.length < best.length) best = b; };
      const level = COMPRESS[o.level];
      if (level) {
        progress(`Shrinking photos in ${label}…`);
        const r = await ops.recompressImages(f, {
          quality: level.quality, maxDim: level.maxDim, encode: encodeJpeg,
          onProgress: (k, n) => n > 1 && progress(`Shrinking photos in ${label}: ${k + 1} of ${n}…`),
        });
        consider(r.bytes);
      }
      progress(`Repacking ${label}…`);
      try {
        consider(await qpdf.optimize(runQpdf, best, level ? { lossy: true, quality: level.qpdfQuality } : {}));
      } catch (e) {
        // Lossy image optimisation can trip on unusual files; fall back to the lossless repack.
        if (level) { try { consider(await qpdf.optimize(runQpdf, best)); } catch {} }
        else if (!(e instanceof ops.UserError)) throw e;
      }
      const saved = pct(f.bytes.length, best.length);
      notes.push(best === f.bytes || saved < 1
        ? `${f.name} is already about as small as it gets, so it was left as it is (${mb(f.bytes.length)}).`
        : `${f.name}: ${mb(f.bytes.length)} → ${mb(best.length)}, ${saved}% smaller.`);
      outputs.push(out(`${ops.baseName(f.name)}-compressed.pdf`, best));
    }
    return { outputs, notes };
  },

  images: async (items, o, progress) => {
    const { toEmbeddable } = await import('../lib/browser/images.js');
    const images = [];
    for (let i = 0; i < items.length; i++) {
      progress(`Reading image ${i + 1} of ${items.length}…`);
      images.push(await toEmbeddable(items[i].file));
    }
    progress('Building the PDF…');
    const name = items.length === 1 ? `${ops.baseName(items[0].file.name)}.pdf` : 'images.pdf';
    return { outputs: [out(name, await ops.imagesToPdf(images, o))] };
  },

  toImage: async ([item], o, progress) => {
    const { openPdf, renderPage, closePdf } = await import('../lib/browser/pdfjs.js');
    const f = await named(item);
    const doc = await openPdf(f.bytes, f.name);
    try {
      const pages = String(o.pages || '').trim() ? parsePages(o.pages, doc.numPages).map((i) => i + 1) : Array.from({ length: doc.numPages }, (_, i) => i + 1);
      const png = o.format === 'png';
      const outputs = [];
      for (const [k, n] of pages.entries()) {
        progress(`Drawing page ${n} (${k + 1} of ${pages.length})…`);
        const blob = await renderPage(doc, n, { dpi: Number(o.dpi) || 150, type: png ? 'image/png' : 'image/jpeg', quality: 0.9 });
        outputs.push({ name: `${ops.baseName(f.name)}-page-${n}.${png ? 'png' : 'jpg'}`, blob });
      }
      return { outputs };
    } finally {
      closePdf(doc);
    }
  },

  toText: async ([item], o, progress) => {
    const { openPdf, pageText, closePdf } = await import('../lib/browser/pdfjs.js');
    const f = await named(item);
    const doc = await openPdf(f.bytes, f.name);
    try {
      const parts = [];
      for (let n = 1; n <= doc.numPages; n++) {
        progress(`Reading page ${n} of ${doc.numPages}…`);
        const t = await pageText(doc, n);
        parts.push(o.pageBreaks ? `--- Page ${n} ---\n\n${t}` : t);
      }
      const text = parts.join('\n\n').trim();
      const notes = [];
      if (!text.replace(/--- Page \d+ ---/g, '').trim()) notes.push('No text was found. If this is a scan, the pages are pictures with no text inside them.');
      return { outputs: [{ name: `${ops.baseName(f.name)}.txt`, blob: new Blob([text], { type: 'text/plain;charset=utf-8' }) }], notes, preview: text.slice(0, 200000) };
    } finally {
      closePdf(doc);
    }
  },

  protect: async ([item], o) => {
    const f = await named(item);
    const bytes = await qpdf.protect(runQpdf, f.bytes, o);
    return { outputs: [out(`${ops.baseName(f.name)}-protected.pdf`, bytes)], notes: ['Keep the password safe. It cannot be recovered if you lose it.'] };
  },

  unlock: async ([item], o) => {
    const f = await named(item);
    const bytes = await qpdf.unlock(runQpdf, f.bytes, o);
    return { outputs: [out(`${ops.baseName(f.name)}-unlocked.pdf`, bytes)] };
  },
};
