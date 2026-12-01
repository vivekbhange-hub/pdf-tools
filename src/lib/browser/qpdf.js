// Talks to the qpdf Web Worker (public/workers/qpdf.js). Same shape as the Node runner in tests/helpers.js.
let worker = null;
let seq = 0;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker('/workers/qpdf.js');
  worker.onmessage = (e) => {
    const job = pending.get(e.data.id);
    if (!job) return;
    pending.delete(e.data.id);
    if (e.data.error) job.reject(new Error(e.data.error));
    else job.resolve(e.data);
  };
  worker.onerror = () => {
    for (const job of pending.values()) job.reject(new Error('The PDF engine could not start. Reload the page and try again.'));
    pending.clear();
    worker = null;
  };
  return worker;
}

export function runQpdf(args, input) {
  const id = ++seq;
  const copy = input.slice();
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, args, input: copy }, [copy.buffer]);
  });
}
