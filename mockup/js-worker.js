// Runs a player's JavaScript against a list of test inputs, off the main thread so it can be stopped.
// Messages out: {type:'log', text}, {type:'test', i, ok, got|error, ms}, {type:'fatal', error}, {type:'done'}
const HEADER_LINES = 3;   // "function anonymous(console\n) {\n" plus the "use strict" line
function describe(err) {
  const m = /<anonymous>:(\d+):\d+/.exec(err && err.stack || '');
  const line = m ? +m[1] - HEADER_LINES : null;
  return `${err && err.name || 'Error'}: ${err && err.message || err}${line > 0 ? ` (line ${line})` : ''}`;
}
const show = v => v === undefined ? 'undefined' : typeof v === 'string' ? v : JSON.stringify(v);
onmessage = e => {
  const { id, code, fn, tests } = e.data;
  const post = m => postMessage({ ...m, id });
  const console = { log: (...a) => post({ type: 'log', text: a.map(show).join(' ') }) };
  console.info = console.warn = console.error = console.log;
  let f;
  try {
    f = new Function('console', `"use strict";\n${code}\n;return typeof ${fn} === 'function' ? ${fn} : undefined;`)(console);
  } catch (err) { post({ type: 'fatal', error: describe(err) }); return; }
  if (!f) { post({ type: 'fatal', error: `Couldn't find a function named ${fn}(). Keep the name from the starter code.` }); return; }
  tests.forEach((args, i) => {
    const t = performance.now();
    try {
      const got = f(...structuredClone(args));
      post({ type: 'test', i, ok: true, got: got === undefined ? 'undefined' : JSON.stringify(got), ms: performance.now() - t });
    } catch (err) { post({ type: 'test', i, ok: false, error: describe(err), ms: performance.now() - t }); }
  });
  post({ type: 'done' });
};
