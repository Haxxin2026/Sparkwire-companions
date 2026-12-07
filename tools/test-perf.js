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
 * A Chromium trace of the same frames gives each one's wall time and the main thread's own CPU time, and what slow
 * frames waited on.
 *
 * Machines without a GPU (CI: GitHub's ubuntu runners, 2 vCPUs, xvfb; app.getGPUFeatureStatus() says
 * gpu_compositing "disabled_software"): every pixel of the 1440x900 offscreen page is rasterized and composited on
 * the CPU by the compositor, the display compositor and the browser's offscreen copy. There the overlay's own frame
 * work stays small (CI: ~2 ms p50, ~9 ms p95 of main-thread CPU) but about one frame in fifteen sits 150-300 ms in
 * LayerTreeHost::WaitForCommitCompletion, waiting for that software pipeline to take the previous frame, so
 * wall-clock frame time p95 lands far over budget no matter what the page does; and the renderer process's CPU at
 * rest includes software raster that a GPU does elsewhere. So with no GPU the same budgets apply to the overlay's own
 * work instead: main-thread CPU per frame p95 <= 16.7 ms, and main + compositor thread CPU at rest < 1 %, from the
 * trace. Wall-clock numbers are still printed. With a GPU (any real Mac or PC) the wall-clock budgets apply as above.
 * Either way the overlay has to reach its resting loop before resting is measured, or the run fails and says why.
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
      p: app
        .getAppMetrics()
        .map((m) => ({
          pid: m.pid,
          type: m.type,
          cum: m.cpu.cumulativeCPUUsage,
          pct: m.cpu.percentCPUUsage,
          wake: m.cpu.idleWakeupsPerSecond || 0,
        })),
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

/* Chromium trace of the overlay renderer. Trace events carry both wall time (dur) and the thread's own CPU time (tdur),
   which is what tells "the overlay did too much work" apart from "the machine made the overlay wait": on a box with
   no GPU every pixel is rasterized and composited on the CPU by other threads and processes, and the renderer's main
   thread blocks on them (or just doesn't get a core) without doing any work of its own. */
const TRACE_CATS = ['toplevel', 'cc', 'blink', 'benchmark', 'viz', 'gpu', 'disabled-by-default-devtools.timeline'];
// Electron 45's contentTracing writes Perfetto protobuf only, so the trace comes over the DevTools protocol instead,
// as JSON trace events (same fields as before: ph, pid, tid, ts, dur, tdur).
let tracing = null;
async function traceStart(page) {
  const cdp = await page.context().newCDPSession(page);
  const events = [];
  cdp.on('Tracing.dataCollected', (d) => events.push(...d.value));
  const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.start', {
    transferMode: 'ReportEvents',
    traceConfig: { includedCategories: TRACE_CATS, excludedCategories: ['*'] },
  });
  tracing = { cdp, events, done };
}
async function traceStop() {
  const { cdp, events, done } = tracing;
  tracing = null;
  await cdp.send('Tracing.end');
  await done;
  await cdp.detach().catch(() => {});
  const raw = events;
  const ev = raw.traceEvents || raw,
    names = new Map();
  for (const e of ev) if (e.ph === 'M' && e.name === 'thread_name') names.set(e.pid + ':' + e.tid, e.args.name);
  const main = [...names].find(([, v]) => v === 'CrRendererMain');
  if (!main) return null;
  const pid = +main[0].split(':')[0],
    byThread = new Map();
  let t0 = Infinity,
    t1 = -Infinity;
  for (const e of ev) {
    if (e.ph !== 'X' || e.pid !== pid) continue;
    const k = e.pid + ':' + e.tid;
    if (!byThread.has(k)) byThread.set(k, []);
    byThread.get(k).push(e);
    t0 = Math.min(t0, e.ts);
    t1 = Math.max(t1, e.ts + (e.dur || 0));
  }
  // CPU per renderer thread: the thread CPU time of its outermost events (nested events are already inside them)
  const cpu = {};
  for (const [k, list] of byThread) {
    list.sort((a, b) => a.ts - b.ts || (b.dur || 0) - (a.dur || 0));
    let end = -Infinity,
      sum = 0;
    for (const e of list)
      if (e.ts >= end) {
        sum += e.tdur || 0;
        end = e.ts + (e.dur || 0);
      }
    const n = (names.get(k) || 'other').replace(/\d+$/, '');
    cpu[n] = (cpu[n] || 0) + sum;
  }
  return { main: byThread.get(main[0]) || [], cpu, span: t1 - t0 };
}
// one entry per frame the renderer's main thread produced: rAF callbacks + style + layout + paint + commit
function traceFrames(tr) {
  const out = [];
  const inner = tr.main;
  for (const f of inner) {
    if (f.name !== 'ProxyMain::BeginMainFrame') continue;
    const fe = f.ts + f.dur,
      parts = {};
    for (const e of inner) {
      if (e === f || e.ts < f.ts || e.ts + e.dur > fe || e.dur < 1000) continue;
      if (
        /^(Commit|ProxyMain::BeginMainFrame::commit|LayerTreeHost::WaitForCommitCompletion|ProxyMain::BeginMainFrame::.*|FrameRequestCallbackCollection::ExecuteFrameCallbacks|LocalFrameView::Run\w+|UpdateLayoutTree|PaintArtifactCompositor::Update|Canvas\w*|RasterImplementation::\w+|.*Wait.*)$/.test(
          e.name,
        )
      )
        parts[e.name] = Math.max(parts[e.name] || 0, e.dur / 1000);
    }
    out.push({ wall: f.dur / 1000, cpu: (f.tdur || 0) / 1000, parts });
  }
  return out;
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
    out.gpu = await app.evaluate(({ app }) => app.getGPUFeatureStatus());
    await traceStart(page);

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
      S.strictEngage(
        {
          x: Math.round(innerWidth * 0.2),
          y: Math.round(innerHeight * 0.12),
          w: Math.round(innerWidth * 0.45),
          h: Math.round(innerHeight * 0.5),
        },
        'youtube',
      );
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
    const tf = traceFrames(await traceStop());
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
    const tw = tf.map((f) => f.wall),
      tc = tf.map((f) => f.cpu),
      slow = tf.filter((f) => f.wall > 2 * vsync),
      parts = {};
    for (const f of slow) for (const [k, v] of Object.entries(f.parts)) parts[k] = (parts[k] || 0) + v / slow.length;
    out.animating.main = {
      frames: tf.length,
      wallP50: r1(pct(tw, 50)),
      wallP95: r1(pct(tw, 95)),
      cpuP50: r1(pct(tc, 50)),
      cpuP95: r1(pct(tc, 95)),
      cpuP99: r1(pct(tc, 99)),
      cpuMax: r1(Math.max(0, ...tc)),
      slow: slow.length,
      slowWall: r1(slow.reduce((a, f) => a + f.wall, 0) / Math.max(1, slow.length)),
      slowCPU: r1(slow.reduce((a, f) => a + f.cpu, 0) / Math.max(1, slow.length)),
      slowParts: Object.fromEntries(
        Object.entries(parts)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
          .map(([k, v]) => [k, r1(v)]),
      ),
    };

    /* ---------- idle CPU ---------- */
    await page.mouse.move(5, 5);
    await pause(IDLE_WAIT);
    await sw(() => window.__sw.loop && (window.__sw.loop.perf = []));
    out.idle = await cpuSample(app, IDLE_SAMPLE);
    out.idle.fps = await sw(
      (s) => (window.__sw.loop && window.__sw.loop.perf ? Math.round((10 * window.__sw.loop.perf.length) / s) / 10 : null),
      IDLE_SAMPLE / 1000,
    );
    // and resting: Gloo idle with nothing to do (no wandering), the floor of what the overlay costs
    await sw(() => window.__sw.brain.set('idle', 9999));
    await pause(3000);
    // the loop must actually be resting (not drawing) before we measure what resting costs; if it never gets there,
    // say what kept it awake instead of reporting the cost of a busy overlay as "idle"
    const restState = () =>
      sw(() => {
        const S = window.__sw,
          g = S.goo,
          C = window.SW.Cards,
          U = window.SW.UI;
        return {
          mode: S.loop.mode,
          gooRestless: g.restless(),
          gooStill: g.still(),
          expr: g.expr,
          armPose: g.armPose,
          onGround: g.onGround,
          walk: g.walkTarget,
          ambient: Math.round(g.ambient * 1000) / 1000,
          act: S.brain.act,
          focus: S.focus.mode,
          card: C.spec ? C.spec.k || true : null,
          bubble: !!(U.bubbleEl && U.bubbleEl.classList.contains('on')),
          strict: S.Strict.on,
        };
      });
    for (let i = 0; i < 30 && (await restState()).mode !== 'rest'; i++) await pause(500);
    out.restState = await restState();
    await sw(() => window.__sw.loop && (window.__sw.loop.perf = []));
    await traceStart(page);
    out.rest = await cpuSample(app, 10000);
    const rt = await traceStop();
    // CPU % per renderer thread while resting (tracing itself adds a little)
    out.rest.threads = Object.fromEntries(
      Object.entries(rt.cpu)
        .map(([k, v]) => [k, r1((100 * v) / rt.span)])
        .filter(([, v]) => v > 0),
    );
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
  const M = A.main;
  console.log(
    `renderer main thread (trace): ${M.frames} frames, wall p50 ${M.wallP50} ms, p95 ${M.wallP95} ms; own CPU p50 ${M.cpuP50} ms, p95 ${M.cpuP95} ms, p99 ${M.cpuP99} ms, max ${M.cpuMax} ms` +
      (M.slow
        ? `; ${M.slow} frames over 2 vsyncs: avg wall ${M.slowWall} ms of which own CPU ${M.slowCPU} ms, inside ${JSON.stringify(M.slowParts)}`
        : ''),
  );
  const SOFTWARE = out.gpu.gpu_compositing !== 'enabled';
  if (SOFTWARE)
    console.log(
      `no GPU (gpu_compositing ${out.gpu.gpu_compositing}, 2d_canvas ${out.gpu['2d_canvas']}): every pixel is rasterized and composited on the CPU, ` +
        "so the budgets apply to the overlay renderer's own CPU time (main-thread CPU per frame; main + compositor thread CPU at rest); wall-clock frame time and process CPU are printed only",
    );
  console.log(
    `idle, Gloo wandering (after ${IDLE_WAIT / 1000} s): CPU ${out.idle.total} % ${JSON.stringify(out.idle.by)}, ${out.idle.wakeups} wakeups/s, ${out.idle.fps ?? '?'} fps drawn`,
  );
  console.log(
    `idle, Gloo resting: CPU ${out.rest.total} % ${JSON.stringify(out.rest.by)}, ${out.rest.wakeups} wakeups/s, ${out.rest.fps ?? '?'} fps drawn; renderer threads ${JSON.stringify(out.rest.threads)}`,
  );
  if (out.restState.mode !== 'rest') console.log(`not resting: ${JSON.stringify(out.restState)}`);
  if (wantJSON) console.log(JSON.stringify(out));
  const fails = [];
  if (out.restState.mode !== 'rest') fails.push(`the overlay never came to rest (loop mode ${out.restState.mode})`);
  if (!SOFTWARE) {
    if (A.frameP95 > BUDGET.frameP95) fails.push(`frame time p95 ${A.frameP95} ms > ${BUDGET.frameP95} ms`);
    const tab = out.rest.by.Tab || 0;
    if (tab >= BUDGET.idleCPU) fails.push(`idle renderer CPU ${tab} % >= ${BUDGET.idleCPU} %`);
  } else {
    // no GPU: the same budgets, on the overlay's own work (see the note at the top)
    if (M.cpuP95 > BUDGET.frameP95) fails.push(`renderer main-thread CPU per frame p95 ${M.cpuP95} ms > ${BUDGET.frameP95} ms`);
    const own = r1((out.rest.threads.CrRendererMain || 0) + (out.rest.threads.Compositor || 0));
    if (own >= BUDGET.idleCPU) fails.push(`idle renderer main + compositor thread CPU ${own} % >= ${BUDGET.idleCPU} %`);
  }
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
