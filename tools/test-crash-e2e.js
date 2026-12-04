/* End-to-end crash checks on the real Electron app (Playwright's _electron), on a throwaway profile with a fake
   "window in front" (no macOS permission prompts):
     1. kill the overlay's renderer in the middle of a slime wall: the page comes back, and within 3 s there's no wall,
        no blocking in the main process and the mouse goes through to other apps
     2. the guard stops answering during a wall: the main process clears the wall on its own
     3. a storm of page errors: the page restarts itself; the local log has the errors and no personal data
     4. quitting writes the crash-safe state copy
   Usage: node tools/test-crash-e2e.js   (skips when playwright isn't installed) */
const path = require('path'),
  os = require('os'),
  fs = require('fs');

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
  console.log('crash e2e: skipped (playwright is not installed)');
  process.exit(0);
}
const electronBin = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0,
  n = 0;
const ok = (name, cond, extra) => {
  n++;
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond || extra === undefined ? '' : '  ' + JSON.stringify(extra)));
  if (!cond) fail++;
};
const YT = { app: 'Google Chrome', id: 'com.google.Chrome', title: 'Funny cats - YouTube', url: 'https://www.youtube.com/watch?v=cats', b: { x: 0, y: 0, width: 1200, height: 800 }, ax: true, browser: 'Google Chrome' };
const DOC = { app: 'Google Chrome', id: 'com.google.Chrome', title: 'Secret goal doc', url: 'https://docs.google.com/document/d/x', b: { x: 0, y: 0, width: 1200, height: 800 }, ax: true, browser: 'Google Chrome' };

async function until(fn, ms, step) {
  const end = Date.now() + ms;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) {}
    if (Date.now() > end) return false;
    await sleep(step || 100);
  }
}

(async () => {
  const user = fs.mkdtempSync(path.join(os.tmpdir(), 'gloo-crash-e2e-'));
  const env = Object.assign({}, process.env, { GLOO_USER_DATA: user, GLOO_HOME: user, GLOO_FAKE_WINDOW: '1' });
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: electronBin, args: [path.join(__dirname, '..')], env });
  const page = () => app.windows().find((w) => /overlay\.html/.test(w.url()));
  const ready = () => until(async () => page() && (await page().evaluate(() => !!(window.__sw && window.__sw.store))), 20000);
  const setFake = (w) => app.evaluate((_e, w) => (global.__glooPerf.fake = w), w);
  const blocking = () => app.evaluate(() => global.__glooPerf.blocking);
  const strictOn = () => page().evaluate(() => !!(window.__sw.Strict.on && window.__sw.Strict.phase !== 'melt'));
  try {
    await app.firstWindow();
    await ready();
    // a returning user in a strict session, with a goal that must never reach the log
    await page().evaluate(() => {
      const d = window.__sw.store.data;
      Object.assign(d, { adopted: true, tourDone: Date.now(), guideDone: Date.now() });
      Object.assign(d.settings, { guard: true, lock: 'strict', sound: false });
      d.plan = { goal: 'Secret goal: apply to Hogwarts', steps: [{ t: 'Write the secret essay' }], created: Date.now() };
      window.__sw.store.save(true);
    });
    await page().reload();
    await ready();
    const wall = async () => {
      await setFake(DOC);
      await page().evaluate(() => window.__sw.focus.mode === 'idle' && window.__sw.focus.start(25, 5));
      await sleep(1500);
      await setFake(YT);
      return until(async () => (await strictOn()) && (await blocking()), 15000);
    };

    /* 1. renderer killed mid-wall */
    ok('slime wall goes up on a distraction', await wall());
    await setFake(DOC);
    const mark = await app.evaluate(() => global.__glooPerf.mouse.length);
    const t0 = Date.now();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => /overlay/.test(x.webContents.getURL())).webContents.forcefullyCrashRenderer());
    const back = await until(async () => page() && (await page().evaluate(() => !!(window.__sw && window.__sw.Strict))) && !(await blocking()), 3000, 50);
    ok('page is back within 3 s of a crash', !!back, Date.now() - t0);
    ok('no wall after the crash', !(await strictOn()) && !(await blocking()));
    ok('mouse let go when the page died', await app.evaluate((_e, m) => global.__glooPerf.mouse.slice(m).includes(true), mark));

    /* 2. the guard stops answering while a wall is up */
    await ready();
    ok('wall up again', await wall());
    await setFake({ fail: 'unknown' });
    const cleared = await until(async () => !(await strictOn()) && !(await blocking()), 25000, 250);
    ok('stalled guard clears the wall by itself', !!cleared);
    await setFake(DOC);

    /* 3. error storm */
    await page().evaluate(() => {
      window.__old = 1;
      for (let i = 0; i < 25; i++) setTimeout(() => { throw new Error('boom ' + 'Secret goal: apply to Hogwarts'.length); }, 0);
      Promise.reject(new Error('Plan "Secret goal: apply to Hogwarts" failed'));
    });
    const restarted = await until(async () => page() && (await page().evaluate(() => !window.__old && !!window.__sw)), 5000);
    ok('error storm restarts the page', !!restarted);
    const logFile = path.join(user, 'logs', 'gloo.log');
    const log = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';
    ok('errors are in the local log', /error overlay: Error: boom/.test(log) && /render-process-gone/.test(log));
    ok('log holds no goal, title or address', !/Hogwarts|Secret|youtube|cats|docs\.google/i.test(log), log.match(/.*(Hogwarts|Secret|youtube|cats).*/i));
  } finally {
    await app.close().catch(() => {});
  }
  /* 4. quitting leaves a crash-safe copy of the state */
  const st = path.join(user, 'gloo-state.json');
  let saved = null;
  try {
    saved = JSON.parse(fs.readFileSync(st, 'utf8'));
  } catch (e) {}
  ok('state copy written on quit', !!(saved && saved.adopted && saved.savedAt));
  ok('no temp files left', !fs.readdirSync(user).some((f) => f.endsWith('.tmp')));
  fs.rmSync(user, { recursive: true, force: true });
  console.log(fail ? `${fail} of ${n} crash e2e checks FAILED` : `All ${n} crash e2e checks passed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
