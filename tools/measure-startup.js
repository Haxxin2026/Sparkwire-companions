// Launch time: starts Gloo (dev build) N times with a throwaway data folder and reports the median time from
// process start to the overlay shown and painted. It opens a real Gloo window, so run it in CI or on the PC,
// not on a Mac someone is using.
//   node tools/measure-startup.js [runs=7] [app folder, default this repo]
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.resolve(process.argv[3] || path.join(__dirname, '..'));
const electron = require(path.join(root, 'node_modules', 'electron'));
const runs = Number(process.argv[2]) || 7;

function once() {
  return new Promise((resolve) => {
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'gloo-probe-'));
    const t0 = Date.now();
    const child = spawn(electron, ['.'], {
      cwd: root,
      env: Object.assign({}, process.env, {
        NODE_OPTIONS: `--require ${path.join(__dirname, 'startup-probe.js')}`,
        GLOO_PROBE_DATA: data,
        GLOO_PROBE_T0: String(t0),
      }),
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const out = {};
    let buf = '';
    child.stdout.on('data', (b) => {
      buf += b;
      for (const m of buf.matchAll(/GLOO_PROBE (\w+) (\d+)/g)) out[m[1]] = Number(m[2]);
    });
    child.on('exit', () => {
      fs.rmSync(data, { recursive: true, force: true });
      resolve(out);
    });
  });
}
const median = (a) => {
  const s = a.filter((x) => x >= 0).sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : NaN;
};
(async () => {
  const all = [];
  for (let i = 0; i < runs; i++) {
    const r = await once();
    all.push(r);
    console.log(`run ${i + 1}: ready ${r.ready} ms, shown ${r.show} ms, painted ${r.painted} ms`);
  }
  const k = (n) => median(all.map((r) => (r[n] == null ? -1 : r[n])));
  console.log(`median of ${runs}: ready ${k('ready')} ms, shown ${k('show')} ms, painted ${k('painted')} ms`);
})();
