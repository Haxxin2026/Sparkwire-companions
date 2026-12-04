/* CPU and memory of the real desktop app, measured from outside with ps.
   Usage: node tools/perf-cpu.js [appDir] [--json out.json] [--budget]
   Scenarios (each on a throwaway profile, with a fake "window in front" so macOS never shows permission prompts):
     idle     Gloo on screen, no session, nothing to do (after a 30 s settle)
     hidden   Gloo hidden from the menu bar ("Hide Gloo")
     session  a strict focus session with the focus guard looking at the window in front
   Reports CPU % of one core (main + all helper processes), memory (RSS, MB) and how often the guard looked at the
   front window / the other windows per minute (each look is an osascript launch on a real Mac).
   --budget exits non-zero when idle CPU >= 1 %, idle RSS >= 400 MB or session CPU >= 5 %. */
const path = require('path'),
  os = require('os'),
  fs = require('fs'),
  { execFileSync } = require('child_process');

const args = process.argv.slice(2);
const appDir = path.resolve(args.find((a) => !a.startsWith('--') && !/\.json$/.test(a)) || path.join(__dirname, '..'));
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
const SETTLE = +(process.env.PERF_SETTLE || 30) * 1000,
  WINDOW = +(process.env.PERF_WINDOW || 30) * 1000;

// Never on the founder's Mac while he works: a Gloo window there can get in his way. Run in CI, on the PC, or set
// GLOO_ALLOW_MAC=1 when nobody is using this Mac.
if (process.platform === 'darwin' && process.env.GLOO_ALLOW_MAC !== '1' && process.env.CI !== 'true') {
  console.log('%s: skipped on macOS (set GLOO_ALLOW_MAC=1 when nobody is using this Mac, or run it in CI)', require('path').basename(__filename));
  process.exit(0);
}
let electron;
try {
  electron = require('playwright')._electron;
} catch (e) {
  console.log('perf-cpu: skipped (playwright is not installed; npm i --no-save playwright)');
  process.exit(0);
}
const electronBin = require(path.join(__dirname, '..', 'node_modules', 'electron'));

// every process in the app's tree: main plus its helpers (GPU, renderers, network)
function tree(root) {
  const out = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,time=']).toString().trim().split('\n');
  const rows = out.map((l) => {
    const [pid, ppid, rss, time] = l.trim().split(/\s+/);
    return { pid: +pid, ppid: +ppid, rss: +rss, cpu: secs(time) };
  });
  const keep = new Set([root]);
  for (let changed = true; changed; ) {
    changed = false;
    for (const r of rows) if (!keep.has(r.pid) && keep.has(r.ppid)) (keep.add(r.pid), (changed = true));
  }
  return rows.filter((r) => keep.has(r.pid));
}
function secs(t) {
  // [[dd-]hh:]mm:ss.cc
  let d = 0;
  if (t.includes('-')) [d, t] = [+t.split('-')[0], t.split('-')[1]];
  const p = t.split(':').map(Number);
  while (p.length < 3) p.unshift(0);
  return d * 86400 + p[0] * 3600 + p[1] * 60 + p[2];
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function measure(app, pid) {
  const perf0 = await app.evaluate(() => Object.assign({}, global.__glooPerf));
  const a = tree(pid),
    t0 = Date.now();
  await sleep(WINDOW);
  const b = tree(pid),
    dt = (Date.now() - t0) / 1000;
  const perf1 = await app.evaluate(() => Object.assign({}, global.__glooPerf));
  const cpuA = a.reduce((s, r) => s + r.cpu, 0),
    cpuB = b.reduce((s, r) => s + r.cpu, 0);
  return {
    cpu: +(((cpuB - cpuA) / dt) * 100).toFixed(2),
    rssMB: Math.round(b.reduce((s, r) => s + r.rss, 0) / 1024),
    procs: b.length,
    looksPerMin: Math.round(((perf1.samples - perf0.samples) / dt) * 60),
    otherLooksPerMin: Math.round(((perf1.visible - perf0.visible) / dt) * 60),
  };
}

(async () => {
  const user = fs.mkdtempSync(path.join(os.tmpdir(), 'gloo-perf-'));
  const env = Object.assign({}, process.env, { GLOO_USER_DATA: user, GLOO_HOME: user, GLOO_FAKE_WINDOW: '1' });
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: electronBin, args: [appDir], env });
  const res = {};
  try {
    const pid = app.process().pid;
    const page = await app.firstWindow();
    await page.waitForFunction(() => window.__sw && window.__sw.store && window.__sw.store.data, null, { timeout: 20000 });
    // a returning user: tour and guide done, strict blocking on
    await page.evaluate(() => {
      const d = window.__sw.store.data;
      Object.assign(d, { adopted: true, adoptedAt: Date.now(), tourDone: Date.now(), guideDone: Date.now() });
      Object.assign(d.settings, { guard: true, lock: 'strict', sound: false });
      window.__sw.store.save(true);
    });
    await page.reload();
    await page.waitForFunction(() => window.__sw && window.__sw.store, null, { timeout: 20000 });
    await sleep(SETTLE);
    res.idle = await measure(app, pid);
    console.log('idle   ', res.idle);
    // Hide Gloo, the way the menu bar's "Hide Gloo" does
    await app.evaluate(({ ipcMain }) => ipcMain.emit('hide-for', {}, 0));
    await sleep(5000);
    res.hidden = await measure(app, pid);
    console.log('hidden ', res.hidden);
    await app.evaluate(({ ipcMain }) => ipcMain.emit('start-session', {}));
    await sleep(2000);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('cmd', { a: 'focus', min: 25 }));
    await sleep(10000);
    res.session = await measure(app, pid);
    console.log('session', res.session);
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(user, { recursive: true, force: true });
  }
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(res, null, 2));
  if (args.includes('--budget')) {
    const bad = [];
    if (res.idle.cpu >= 1) bad.push(`idle CPU ${res.idle.cpu}% >= 1%`);
    if (res.idle.rssMB >= 400) bad.push(`idle memory ${res.idle.rssMB} MB >= 400 MB`);
    if (res.session.cpu >= 5) bad.push(`session CPU ${res.session.cpu}% >= 5%`);
    if (bad.length) {
      console.log('perf-cpu: over budget:', bad.join('; '));
      process.exit(1);
    }
    console.log('perf-cpu: within budget');
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
