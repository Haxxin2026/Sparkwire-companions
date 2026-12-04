/* Shared setup for the core/ unit tests.
   The core files are plain browser scripts that hang off window.SW, so we give Node a window and a localStorage
   and load them in the same order the app does. Each test file runs in its own process, so nothing leaks between files. */
globalThis.window = globalThis;

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  clear: () => mem.clear(),
};

// load('util', 'tasks') -> window.SW with those modules attached
function load(...names) {
  for (const n of names) require('../../core/' + n + '.js');
  return globalThis.SW;
}

// a fake Store: just enough for Tasks and Focus
function fakeStore(data) {
  return { data, saves: 0, save() { this.saves++; } };
}

// local-time helper: at(2026, 11, 27, 14, 30) -> ms
const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();

// fast-check runs: quick by default, deeper with FC_RUNS=5000 npm run test:unit.
// A failure prints its seed and path; replay it with FC_SEED=<seed> npm run test:unit.
const fc = require('fast-check');
const RUNS = +process.env.FC_RUNS || 200;
if (process.env.FC_SEED) fc.configureGlobal({ seed: Number(process.env.FC_SEED) });

module.exports = { load, fakeStore, at, RUNS, mem };
