// Runs a player's Python (via Pyodide) against test inputs. Loaded as a module worker.
// Same messages as js-worker.js (each tagged with the run's id), plus {type:'ready'} once Python has loaded.
import { loadPyodide } from './vendor/pyodide/pyodide.mjs';

const HARNESS = `
import json, time, traceback

def __line(tb):
    frames = [f for f in traceback.extract_tb(tb) if f.filename == "solution.py"]
    return frames[-1].lineno if frames else None

def __describe(e):
    if isinstance(e, SyntaxError):
        return f"{type(e).__name__}: {e.msg}" + (f" (line {e.lineno})" if e.lineno else "")
    line = __line(e.__traceback__)
    return f"{type(e).__name__}: {e}" + (f" (line {line})" if line else "")

def __jsonable(o):
    if isinstance(o, (set, frozenset, tuple)): return list(o)
    return str(o)

def __run(code, fn, tests_json, report):
    ns = {"__name__": "solution"}
    try:
        exec(compile(code, "solution.py", "exec"), ns)
    except BaseException as e:
        report(json.dumps({"type": "fatal", "error": __describe(e)}))
        return
    f = ns.get(fn)
    if not callable(f):
        report(json.dumps({"type": "fatal", "error": f"Couldn't find a function named {fn}(). Keep the name from the starter code."}))
        return
    for i, args in enumerate(json.loads(tests_json)):
        t = time.perf_counter()
        try:
            got = f(*args)
            report(json.dumps({"type": "test", "i": i, "ok": True, "got": json.dumps(got, default=__jsonable), "ms": (time.perf_counter() - t) * 1000}))
        except BaseException as e:
            report(json.dumps({"type": "test", "i": i, "ok": False, "error": __describe(e), "ms": (time.perf_counter() - t) * 1000}))
`;

let current = null;   // id of the run in progress, so output can be tagged
const ready = (async () => {
  const py = await loadPyodide({ indexURL: new URL('./vendor/pyodide/', import.meta.url).href });
  py.setStdout({ batched: text => postMessage({ type: 'log', text, id: current }) });
  py.setStderr({ batched: text => postMessage({ type: 'log', text, id: current }) });
  py.runPython(HARNESS);
  postMessage({ type: 'ready' });
  return py;
})().catch(err => { postMessage({ type: 'loadError', error: String(err) }); throw err; });

onmessage = async e => {
  const py = await ready;
  const { id, code, fn, tests } = e.data;
  current = id;
  const run = py.globals.get('__run');
  run(code, fn, JSON.stringify(tests), s => postMessage({ ...JSON.parse(s), id }));
  run.destroy();
  postMessage({ type: 'done', id });
};
