// Runs player code in a worker with a time limit. JavaScript gets a fresh worker per run; Python keeps one
// warm worker (loading Pyodide takes a few seconds) and is restarted if a run has to be stopped.
const TIME_LIMIT_MS = { js: 4000, py: 10000 };

let runSeq = 0;

class Runner {
  constructor(onPyStatus = () => {}) { this.onPyStatus = onPyStatus; this.py = null; this.pyReady = false; }

  startPy() {
    if (this.py) this.py.terminate();
    this.pyReady = false; this.onPyStatus('loading');
    this.py = new Worker('py-worker.js', { type: 'module' });
    this.py.addEventListener('message', e => {
      if (e.data.type === 'ready') { this.pyReady = true; this.onPyStatus('ready'); }
      if (e.data.type === 'loadError') this.onPyStatus('error', e.data.error);
    });
    this.py.addEventListener('error', e => this.onPyStatus('error', e.message || 'Python worker failed to start'));
  }

  // tests: list of argument lists. Resolves to {} when every test ran, or {fatal} / {timedOut}.
  run(lang, code, fn, tests, { onTest = () => {}, onLog = () => {} } = {}) {
    if (lang === 'py' && !this.py) this.startPy();
    const w = lang === 'js' ? new Worker('js-worker.js') : this.py, id = ++runSeq;
    return new Promise(resolve => {
      let timer = null, finished = false;
      const finish = result => {
        if (finished) return; finished = true;
        clearTimeout(timer); w.removeEventListener('message', onMsg);
        if (lang === 'js') w.terminate();
        resolve(result);
      };
      const onMsg = e => {
        const m = e.data;
        if (m.type === 'ready') { startClock(); return; }
        if (m.id !== id) return;   // left over from an earlier run on the same worker
        else if (m.type === 'log') onLog(m.text);
        else if (m.type === 'test') onTest(m);
        else if (m.type === 'fatal') finish({ fatal: m.error });
        else if (m.type === 'done') finish({});
      };
      const startClock = () => {
        if (timer) return;
        timer = setTimeout(() => {
          if (lang === 'js') w.terminate(); else this.startPy();   // the only way to stop a runaway loop
          finish({ timedOut: true, limit: TIME_LIMIT_MS[lang] });
        }, TIME_LIMIT_MS[lang]);
      };
      w.addEventListener('message', onMsg);
      w.postMessage({ id, code, fn, tests });
      if (lang === 'js' || this.pyReady) startClock();   // Python's clock starts once it has loaded
    });
  }
}
