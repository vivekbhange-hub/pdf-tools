// Runs qpdf (WebAssembly) off the main thread. One fresh qpdf instance per job.
// Classic worker: qpdf.js defines a global `Module` factory.
importScripts('/vendor/qpdf/qpdf.js');

let log = [];
// qpdf-wasm writes through console.log/error (bound when an instance is created), so collect them.
console.log = console.error = (...a) => log.push(a.join(' '));

self.onmessage = async (e) => {
  const { id, args, input } = e.data;
  log = [];
  try {
    const q = await Module({ locateFile: (p) => '/vendor/qpdf/' + p });
    q.FS.writeFile('/in.pdf', input);
    let code;
    try { code = q.callMain(args.slice()); } catch (err) {
      if (typeof err?.status === 'number') code = err.status; else throw err;
    }
    let out = null;
    try { out = q.FS.readFile('/out.pdf'); } catch {}
    self.postMessage({ id, code, log, out }, out ? [out.buffer] : []);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err), log });
  }
};
