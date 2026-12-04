/* Overlay smoothness + idle CPU budget, measured on the real Electron app.
 *
 *   npm run test:perf            run and enforce the budgets
 *   npm run test:perf -- --json  also print the raw numbers as JSON (for PR tables)
 *
 * Budgets (SPEC-app.md, acceptance check 4):
 *   - overlay frame time p95 <= 16.7 ms while Gloo is animating (throws, drag, slime wall with darts/splats/sticky cursor)
 *   - idle CPU < 1 % for the overlay renderer, measured after 30 s with no input while Gloo rests
 *     (also printed: every process together, and idle while Gloo wanders about, which is full-rate animation)
 *
 * "Frame time" is main-thread time per frame: from the first rAF callback of the frame until a message posted from
 * inside that frame arrives, i.e. rAF callbacks + style + layout + paint of the overlay renderer. (Time from vsync to
 * done is printed too; it also counts how long the OS took to schedule the renderer, so it swings with machine load.)
 *
 * Headless: tools/perf-main.js renders the real overlay page offscreen (no window on screen, no tray) in its
 * browser-preview mode, so the slime wall only draws and never blocks or closes anything, with a throwaway data folder.
 * Offscreen rendering skips the on-screen compositor, so absolute CPU is a little lower than the visible app; compare
 * before/after numbers from this same harness. Run it through ~/Gloo/tools/heavy.sh on a shared Mac.
 */
const { _electron: electron } = require('@playwright/test');
const fs = require('fs'),
  os = require('os'),
  path = require('path');

const ROOT = path.join(__dirname, '..');
const BUDGET = { frameP95: 16.7, idleCPU: 1 };
const IDLE_WAIT = +(process.env.PERF_IDLE_WAIT || 30) * 1000,
  IDLE_SAMPLE = +(process.env.PERF_IDLE_SAMPLE || 20) * 1000;
const wantJSON = process.argv.includes('--json');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (a, p) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const r1 = (x) => Math.round(x * 100) / 100;

// CPU of every Gloo process over `ms`, from cumulative CPU seconds (100 % = one core busy)
async function cpuSample(app, ms) {
  const read = () =>
    app.evaluate(({ app }) => ({
      t: Date.now(),
      p: app.getAppMetrics().map((m) => ({ pid: m.pid, type: m.type, cum: m.cpu.cumulativeCPUUsage, pct: m.cpu.percentCPUUsage, wake: m.cpu.idleWakeupsPerSecond || 0 })),
    }));
  const a = await read();
  await pause(ms);
  const b = await read();
  const was = new Map(a.p.map((m) => [m.pid, m.cum])),
    secs = (b.t - a.t) / 1000,
    by = {};
  let total = 0,
    wake = 0;
  for (const m of b.p) {
    const c0 = was.get(m.pid);
    // cumulative CPU seconds when Electron has them, else percentCPUUsage (which is "since the previous call")
    const used = m.cum != null && c0 != null ? (100 * (m.cum - c0)) / secs : m.pct || 0;
    by[m.type] = r1((by[m.type] || 0) + used);
    total += used;
    wake += m.wake;
  }
  return { total: r1(total), wakeups: Math.round(wake), by };
}

async function main() {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'gloo-perf-'));
  const app = await electron.launch({
    args: [path.join(__dirname, 'perf-main.js')],
    cwd: ROOT,
    env: Object.assign({}, process.env, { GLOO_USER_DATA: ud }),
    timeout: 60000,
  });
  const out = {};
  let closing = false;
  try {
    let page = await app.firstWindow();
    const watch = (pg) => {
      pg.on('crash', () => console.error('renderer crashed'));
      pg.on('pageerror', (e) => console.error('page error: ' + e.message));
    };
    watch(page);
    app.process().on('exit', (c, sig) => closing || console.error(`electron exited early (${c ?? sig})`));
    await page.waitForFunction(() => window.__sw && window.__sw.goo, null, { timeout: 30000 });
    // a returning user: no welcome tour or walkthrough cards in the way
    await page.evaluate(() => {
      const s = window.__sw.store;
      Object.assign(s.data, { adopted: true, adoptedAt: Date.now() - 864e5, tourDone: true, guideDone: true, lastSeen: Date.now() });
      s.data.settings.chatty = 0;
      s.save(true);
    });
    await page.reload();
    await page.waitForFunction(() => window.__sw && window.__sw.goo && window.SW.GooArt.ready, null, { timeout: 30000 });
    await pause(2500); // Gloo drops in and settles
    out.display = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio }));

    /* ---------- frame time while animating ---------- */
    await page.evaluate(() => {
      // every rAF callback goes through this wrapper, so we know when each frame's work really starts
      const P = (window.__perf = { on: true, frames: [], start: new Map() });
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) =>
        raf((ts) => {
          if (P.on && !P.start.has(ts)) P.start.set(ts, performance.now());
          return cb(ts);
        });
      const probe = (ts) => {
        if (!P.on) return;
        const ch = new MessageChannel();
        ch.port1.onmessage = () => {
          const t = performance.now();
          P.frames.push({ ts, work: t - (P.start.get(ts) || ts), late: t - ts });
          P.start.delete(ts);
        };
        ch.port2.postMessage(0);
        window.requestAnimationFrame(probe);
      };
      window.requestAnimationFrame(probe);
    });
    const sw = (fn, arg) => page.evaluate(fn, arg);
    // 1) throws and bounces
    for (let i = 0; i < 4; i++) {
      await sw((i) => {
        const g = window.__sw.goo;
        g.held = null;
        g.onGround = false;
        g.vx = i % 2 ? -1100 : 1100;
        g.vy = -1300;
      }, i);
      await pause(900);
    }
    // 2) drag: Gloo held and swung around under the pointer
    await sw(() => {
      const g = window.__sw.goo;
      g.held = { x: 0, y: 0 };
      g.hold.x = g.x;
      g.hold.y = g.y - 200;
    });
    for (let i = 0; i < 40; i++) {
      await sw((i) => {
        const g = window.__sw.goo;
        g.hold.x = innerWidth / 2 + Math.cos(i / 4) * 260;
        g.hold.y = innerHeight / 2 + Math.sin(i / 3) * 160;
      }, i);
      await pause(50);
    }
    await sw(() => {
      const g = window.__sw.goo;
      g.held = null;
      g.vx = 900;
      g.vy = -600;
    });
    await pause(1200);
    // 3) the strict-mode slime wall: darts, splats, the pour, drips, the sticky cursor, then the melt
    const strict = await sw(() => {
      const S = window.__sw;
      if (!S.strictEngage) return false;
      S.store.data.settings.guard = true;
      S.store.data.settings.lock = 'strict';
      S.focus.start(25, 5);
      S.strictEngage({ x: Math.round(innerWidth * 0.2), y: Math.round(innerHeight * 0.12), w: Math.round(innerWidth * 0.45), h: Math.round(innerHeight * 0.5) }, 'youtube');
      return S.Strict.on;
    });
    if (strict) {
      await pause(2200);
      // pointer caught in the goo
      const box = await sw(() => window.__sw.Strict.rect);
      for (let i = 0; i < 30; i++) {
        await page.mouse.move(box.x + box.w * (0.3 + 0.4 * Math.sin(i / 5)), box.y + box.h * (0.3 + 0.3 * Math.cos(i / 4)));
        await pause(50);
      }
      await sw(() => {
        const S = window.__sw;
        S.strictRelease && S.strictRelease(true);
        S.focus.stop && S.focus.stop();
      });
      await pause(1500);
    }
    const frames = await sw(() => {
      window.__perf.on = false;
      return window.__perf.frames;
    });
    const work = frames.map((f) => f.work),
      late = frames.map((f) => f.late),
      iv = frames.slice(1).map((f, i) => f.ts - frames[i].ts),
      vsync = pct(iv, 50) || 16.7;
    out.animating = {
      frames: frames.length,
      strictWall: !!strict,
      frameP50: r1(pct(work, 50)),
      frameP95: r1(pct(work, 95)),
      frameP99: r1(pct(work, 99)),
      frameMax: r1(Math.max(...work)),
      vsyncToDoneP95: r1(pct(late, 95)),
      intervalP50: r1(vsync),
      intervalP95: r1(pct(iv, 95)),
      dropped: r1((100 * iv.filter((x) => x > vsync * 1.5).length) / Math.max(1, iv.length)),
    };

    /* ---------- idle CPU ---------- */
    await page.mouse.move(5, 5);
    await pause(IDLE_WAIT);
    await sw(() => window.__sw.loop && (window.__sw.loop.perf = []));
    out.idle = await cpuSample(app, IDLE_SAMPLE);
    out.idle.fps = await sw((s) => (window.__sw.loop && window.__sw.loop.perf ? Math.round((10 * window.__sw.loop.perf.length) / s) / 10 : null), IDLE_SAMPLE / 1000);
    // and resting: Gloo idle with nothing to do (no wandering), the floor of what the overlay costs
    await sw(() => window.__sw.brain.set('idle', 9999));
    await pause(3000);
    await sw(() => window.__sw.loop && (window.__sw.loop.perf = []));
    out.rest = await cpuSample(app, 10000);
    out.rest.fps = await sw(() => (window.__sw.loop && window.__sw.loop.perf ? Math.round(window.__sw.loop.perf.length) / 10 : null));
  } finally {
    closing = true;
    await app.close().catch(() => {});
    fs.rmSync(ud, { recursive: true, force: true });
  }

  const A = out.animating;
  console.log(`display ${out.display.w}x${out.display.h} @${out.display.dpr}x`);
  console.log(
    `animating: ${A.frames} frames, frame time p50 ${A.frameP50} ms, p95 ${A.frameP95} ms, p99 ${A.frameP99} ms, max ${A.frameMax} ms (vsync to done p95 ${A.vsyncToDoneP95} ms); ` +
      `rAF interval p50 ${A.intervalP50} ms, p95 ${A.intervalP95} ms, dropped ${A.dropped} %${A.strictWall ? '' : ' (slime wall not exercised)'}`,
  );
  console.log(`idle, Gloo wandering (after ${IDLE_WAIT / 1000} s): CPU ${out.idle.total} % ${JSON.stringify(out.idle.by)}, ${out.idle.wakeups} wakeups/s, ${out.idle.fps ?? '?'} fps drawn`);
  console.log(`idle, Gloo resting: CPU ${out.rest.total} % ${JSON.stringify(out.rest.by)}, ${out.rest.wakeups} wakeups/s, ${out.rest.fps ?? '?'} fps drawn`);
  if (wantJSON) console.log(JSON.stringify(out));
  const fails = [];
  if (A.frameP95 > BUDGET.frameP95) fails.push(`frame time p95 ${A.frameP95} ms > ${BUDGET.frameP95} ms`);
  const tab = out.rest.by.Tab || 0;
  if (tab >= BUDGET.idleCPU) fails.push(`idle renderer CPU ${tab} % >= ${BUDGET.idleCPU} %`);
  if (fails.length) {
    console.error('FAIL: ' + fails.join('; '));
    process.exit(1);
  }
  console.log('perf: OK');
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
