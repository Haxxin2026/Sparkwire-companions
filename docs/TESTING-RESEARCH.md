# Make Gloo prove it is fast, accessible, and crash-safe

Gloo should keep its existing 8 `tools/test-*.js` scripts. On top of them it should add a **wide base of `node:test` + fast-check unit and property tests**, a **thin Playwright `_electron` E2E layer** (a handful of smoke, crash-recovery, reduced-motion, axe and element-level screenshot tests), and a **separate perf lane** that measures rAF frame intervals and `app.getAppMetrics()` CPU. Cheap Linux CI runs on every push. Short macOS and Windows E2E jobs run only on PRs to main and nightly. The biggest correctness risk today is that nothing catches crashes: `desktop/main.js` has no `uncaughtException`, `unhandledRejection`, `render-process-gone` or `crashReporter` handling, and Electron offers all of these locally with no upload [31][32][34]. The biggest performance risk is structural. The overlay sets `backgroundThrottling: false`, which turns off Chromium's own idling [43][44], and its rAF loop in `desktop/overlay.js` (~2060–2079) runs every frame forever. That makes "idle CPU < 1% after 30 s" impossible until the loop stops itself. A second, outside risk sits on top: **Electron 33 on macOS 26 has the `_cornerMask` WindowServer GPU bug, which is fixed only in Electron 36.9.2 / 37.6.0 / 38.2.0 and later** [46][47]. Upgrading Electron is the founder's call. It is not a silent change. Most of the tooling is mature: fast-check, `node:test`, Playwright's retry and flaky handling, and axe. The weak spots are that Playwright's Electron support is still labelled experimental [18], that axe's contrast checks are unreliable on a transparent overlay, and that hosted macOS runners cost about 10x Linux per minute [50].

---

## Apply to Gloo

Builders: read this section first. Every bullet names the file, the tool, the pass rule and how to run it. "Acceptance" refers to the founder's checks in `gloo_repo_facts.md`:
- frame time p95 ≤ 16.7 ms while animating
- idle CPU < 1% after 30 s
- with reduced motion on, no transform animation longer than 200 ms
- killing the renderer mid-slime-wall: the overlay restarts and the wall and cursor are cleared within 3 s
- axe: 0 serious/critical issues on the panel, cards, stats and site
- launch time and app size no worse than today
- `npm audit --omit=dev`: no high or critical findings

### Shared conventions (all workstreams)

- **Runners.**
  - Unit, property and contract tests use `node:test` + `node:assert/strict` + `fast-check`. `node:test` has been stable since Node 20 and includes mocks and mock timers [11]. fast-check works with any test runner [9].
  - E2E, site, a11y and perf tests use `@playwright/test` with `_electron` [18].
  - No Jest or Vitest. Gloo has no transforms or bundler for them to help with.
- **Layout.**
  - `tests/unit/*.test.js`: plain `node:test`. Property tests are named `*.prop.test.js`.
  - `tests/helpers/`: a browser-global loader (see T1) and an MCP RPC client.
  - `tests/e2e/*.spec.js`, `tests/perf/*.spec.js`, `tests/a11y/*.spec.js`, `tests/site/*.spec.js`.
  - `tests/e2e/fixtures.js`: one shared Electron launch fixture.
  - `playwright.config.js` at the repo root, with one project per folder.
  - Baselines go in `tests/__screenshots__/{platform}/...`.
- **npm scripts.**
  - `test`: the existing 8 scripts chained with `&&`, plus `&& node --test tests/unit/`. The existing scripts keep passing unchanged.
  - `test:e2e`: `playwright test --project=e2e`.
  - `test:perf`: `playwright test --project=perf`.
  - `test:a11y`: `playwright test --project=a11y`.
  - Optional extras: `test:site` and `test:fuzz` (nightly, large `numRuns`).
  - Pass a directory or an explicit file list to `node --test`. Glob support in positional arguments is version-dependent and unverified [12].
- **Fresh state per E2E test.**
  - Before `app.whenReady()`, `desktop/main.js` honours `GLOO_USER_DATA`: if set, it calls `app.setPath('userData', …)`. The renderer `localStorage` profile (`sparkwire-companion-v1`) lives under userData, so a fresh temp dir means a fresh profile.
  - Add a second override, e.g. `GLOO_HOME`, for `~/.sparkwire-companions/bridge.json`. **That file sits outside userData, so an E2E run would otherwise overwrite the founder's real bridge token.**
  - `GLOO_TEST=1` turns off the 6-hour `checkUpdates` call and any network access.
  - Pass `env: { ...process.env, GLOO_USER_DATA, GLOO_HOME, GLOO_TEST: '1' }`. Supplying `env` replaces the default rather than merging with it [18].
  - Delete the temp dirs in `afterEach`.
  - Playwright creates no userData dir of its own [20]. This override pattern is our own design, not a documented recipe.
- **Retries.**
  - Unit and property tests: 0 retries. A flaky unit test is a bug.
  - Playwright: `retries: process.env.CI ? 1 : 0`, `workers: 1` in CI, `forbidOnly: !!process.env.CI` [13][14][56]. A test that passes only on retry is reported as **flaky**, never as passed [13].
  - Nightly runs add `--fail-on-flaky-tests` [62].
  - Quarantine a test with `{ todo: 'FLAKY #<issue>' }`, plus an owner and a fix-by date.
- **Seeds.**
  - Every `fc.assert` takes `process.env.FC_SEED ? { seed: Number(FC_SEED) } : {}`. fast-check prints `seed` and `path` on failure, and a run can be replayed with `{ seed, path, endOnFailure: true }` [7][9].
  - Commit fixed counterexamples as `examples` entries [7].
- **Node and CI.**
  - Use Node **22** everywhere in CI. Coverage thresholds and `--test-isolation` need 22.8+ [12], and the MCP Inspector CLI needs 22.23.4+ [17].
  - `pages.yml` currently runs `npm test` on Node 20. Bump it to 22 in the same PR. Also check that it installs devDependencies, or `require('fast-check')` will fail there.
- **Local heavy runs.** Anything that launches Electron or Playwright runs as `~/Gloo/tools/heavy.sh npm run test:e2e` (or `test:perf`, `test:a11y`). heavy.sh uses 1 slot at `nice -n 20`.
  - **Caveat:** perf numbers taken under nice 20 on a busy Mac are pessimistic. Treat local perf failures as "re-run when idle" before calling them regressions.
  - Run `unset ELECTRON_RUN_AS_NODE` first. Agent terminals, including Claude Code, have been reported to leak it, which makes `electron .` start as plain Node. `_electron.launch` deletes it for its own child process [20].

### R — Research (this report)

- Turn the conventions above into `docs/testing.md`, the single page every PR links to. Include the budget table from "Perf budgets" below and the risk register from "Risks to flag".
- Write `docs/electron-upgrade-decision.md` for the founder. It should cover:
  - the cost: Electron 33 is in the range affected by the macOS 26 `_cornerMask` WindowServer GPU bug [46][47];
  - the fix: Electron ≥ 36.9.2, 37.6.0 or 38.2.0;
  - the test plan: before/after WindowServer CPU in Activity Monitor and the `test:perf` idle number.
  - Do not bump `package.json`'s Electron range yourself.
- Keep a running list of claims marked **unverified** in this report. Each one closes when a workstream confirms it on Electron 33:
  - `emulateMedia` reduced motion works in Electron windows;
  - `getAppMetrics` behaves on 33 as the latest docs describe;
  - whether `hasShadow: false` avoids the cornerMask bug;
  - Electron's handling of `--force-device-scale-factor`.
- Pass criterion: every other workstream's PR cites a rule in `docs/testing.md` rather than inventing its own.

### T1 — Core unit and property tests

- Add `tests/helpers/load-browser.js`. It uses `vm.createContext` (or the existing `global.window = global` trick from `tools/test-parser.js`) with an in-memory `localStorage` shim, then loads `core/util.js`, `core/tasks.js`, `core/store.js`, `core/focus.js` and `core/progression.js` in dependency order and returns `window.SW`.
- **Parser fuzz (`core/tasks.js`):**
  - `SW.parseCommand` and `SW.extractTime` never throw on `fc.string({ unit: 'binary', maxLength: 2000 })` [10].
  - `extractTime` returns either null or a time inside the valid range.
  - Run grammar-shaped strings built with `fc.constantFrom` (times, "at", "for 25 min", etc.) through a parse-then-reformat check. Normalise first, because exact round-trips are often the wrong invariant [9].
- **Store model test (`core/store.js`):**
  - Use `fc.commands` with add, complete and delete-task commands, plus a "reload from localStorage" command, checked against a simple in-memory model with `fc.modelRun` [8].
  - Extra property: if `localStorage['sparkwire-companion-v1']` holds garbage or truncated JSON, loading returns defaults and never throws.
- **Timers:**
  - `core/focus.js` (SW.Focus) and the 350 ms timer in `desktop/nextline.js` use `t.mock.timers.enable({ apis: ['setTimeout','setInterval','Date'] })` and `tick()` [11].
  - Note: destructured `require('node:timers')` imports are not mocked [11], so modules must call the global timers.
- **CommonJS modules:**
  - Write direct `require` tests for `core/coach.js`, `context.js`, `distract.js`, `plans.js`, `helper.js`, `proof.js`, `desktop/ai.js`, `ai-setup.js` and `updater.js`.
  - For `desktop/ai.js`, fuzz the AI-response parsing with `fc.string` and `fc.jsonValue()`-style inputs. Rule: an error stays a handled error and never an uncaught throw.
- Pass criterion: `npm test` is green on Node 22, with the existing 8 scripts untouched. The PR run uses the default 100 runs per property [7]. The nightly `test:fuzz` sets `fc.configureGlobal({ numRuns: 100_000 })` with a random seed, and the seed is logged [9].
- Cost: about 3 s, CPU only, no heavy.sh needed.

### T2 — Electron E2E and screenshots

- **Shared fixture (`tests/e2e/fixtures.js`):**
  - Launch with `_electron.launch({ args: ['.'], env })` using the shared-conventions env.
  - Find the overlay with `firstWindow()`. Find the stats window with `waitForEvent('window')`, which fires only once a window is created **and loaded** [19].
  - Collect main-process console output with `app.on('console')` [19].
  - Start a trace with `app.context().tracing.start(...)` and keep it only on failure. Using tracing on Electron contexts is unverified [20].
- **Smoke tests.** Use `app.evaluate(({ BrowserWindow }) => …)` to assert:
  - the overlay `isAlwaysOnTop()`, and its bounds;
  - the stats window has `sandbox: true`.
  - Click-through cannot be tested with `page.click()`, because CDP input bypasses `setIgnoreMouseEvents`. Instead, add a test-only main-process record of the last `setIgnoreMouseEvents` argument (behind `GLOO_TEST`). This is an inference and unverified.
- **Crash recovery (acceptance).**
  - Put the overlay into the slime-wall state through whatever IPC or test hook `desktop/overlay.js` exposes.
  - Call `webContents.forcefullyCrashRenderer()` from `app.evaluate` [32].
  - Then `expect.poll` until `!isCrashed()` and the renderer reports the wall cleared and the cursor and click-through state reset, within **3000 ms**. Use `timeout: 3000` on the poll.
  - Repeat the crash 4 times in 60 s and assert the crash-loop guard from P stops reloading.
- **Reduced motion (acceptance).**
  - Call `overlay.emulateMedia({ reducedMotion: 'reduce' })`, and call it again on every window that opens later, since emulation is per page [30].
  - Assert `matchMedia('(prefers-reduced-motion: reduce)').matches`.
  - Walk `document.getAnimations()`. Every animation that touches `transform` must have `getTiming().duration ≤ 200`.
  - Whether emulation applies to Electron 33 windows is **unverified**. If it does not, use a `GLOO_REDUCED_MOTION=1` override.
- **Screenshots:**
  - Element-level only: `expect(locator).toHaveScreenshot()` on a card, the panel and the stats panel.
  - Options: `omitBackground: true`, `animations: 'disabled'`, `mask` on timestamps, counters and AI text, `maxDiffPixelRatio: 0.01`, and a fixed clock via `page.clock.setFixedTime` [23][24][25].
  - Keep one set of baselines per platform (`darwin`, `win32`), **generated only on the matching CI runner, never on the founder's Mac** [23].
  - These screenshots are the guard for "keep the look exactly" in A1, A2 and X.
- **Budget.**
  - Keep the whole mac E2E project under about 5 minutes of wall time.
  - Keep at most about 8 specs. Push everything else down to T1 [2].
  - Run locally with `~/Gloo/tools/heavy.sh npm run test:e2e`.
  - If `release.yml` flips Electron fuses, E2E must target the unpackaged `electron .`. Playwright cannot attach when `nodeCliInspect` is off [18][21].

### CI — GitHub Actions

- **New file `.github/workflows/ci.yml`.**
  - Global settings:
    - `permissions: contents: read` [59];
    - `concurrency: { group: ${{ github.workflow }}-${{ github.head_ref || github.run_id }}, cancel-in-progress: true }` [54];
    - pin third-party actions to full commit SHAs [59].
  - Triggers: `pull_request`, `push` to main, `schedule` (nightly), `workflow_dispatch`. Never use `pull_request_target` [59].
- **Job `unit`:**
  - `ubuntu-latest`, Node 22, `timeout-minutes: 10`.
  - Steps: `npm ci`, `npm test` (which includes the MCP contract test from W), `npm audit --omit=dev --audit-level=high` (acceptance; fails on high or critical) [63].
  - Runs on every push and PR.
- **Job `site`:**
  - `ubuntu-latest`.
  - Steps: `npx playwright install --with-deps chromium`, then `npm run test:site` plus the site part of `test:a11y`.
  - Site screenshot baselines are made only in this Linux environment [23][56].
- **Job `e2e`:**
  - Matrix `os: [macos-15, windows-latest]`, `fail-fast: false`, `timeout-minutes: 15`.
  - Skip `playwright install`: Electron comes from `npm ci` [18].
  - Runs only on non-draft PRs to main, nightly, and `workflow_dispatch`, and is skipped for `paths-ignore: ['**/*.md','notes/**','docs/**','site/**']`.
  - **Do not use `macos-14`: it was retired on 2026-11-02** [52]. `macos-latest` is now macOS 26 on M1 [51].
  - Add a Linux `xvfb-run` leg only if it proves stable. It is unverified on Ubuntu 24.04 [55].
- **Artifacts and reporters:**
  - Use `actions/upload-artifact` with `if: ${{ !cancelled() }}`. Name each artifact `playwright-report-${{ matrix.os }}`, because v4+ artifacts are immutable and need unique names [58]. Set `retention-days: 7` to stay under the 500 MB Free storage limit [49].
  - Reporters: `github` (inline annotations), `html` (`open: 'never'`) and `junit` [57].
  - Write the list of flaky tests to `$GITHUB_STEP_SUMMARY`.
- **Cost guard.** If the repo is private:
  - The free allowance is $12 a month on Free and $18 on Pro or Team [49].
  - macOS costs $0.062/min against $0.006/min for Linux and $0.010/min for Windows [50]. That is about 10.3x and 1.67x Linux.
  - $12 buys about 193 mac minutes, roughly 28 pushes that each run a 6-minute mac job and a 6-minute Windows job.
  - If the repo is public, standard runners are free [49].
  - Either way, the 15-minute timeout caps a hung mac job at about $0.93 instead of 6 hours.
- **Nightly job:** `test:fuzz`, `test:perf` (soft-fail), E2E with `--fail-on-flaky-tests` [62], and an external-link check.
- Also: bump `pages.yml` to Node 22, and add `.github/dependabot.yml` for `github-actions` and `npm` updates [59].

### A1 — Overlay and goo animation, idle loop

- **`desktop/overlay.js` ~2060–2079 rAF `frame` loop.**
  - Make it event-driven: `start()` on any state change (IPC, pointer, task event), and `stop()` with `cancelAnimationFrame` after the slime has been settled for about 2 s [39].
  - Also stop on `visibilitychange`. Because `backgroundThrottling: false`, Chromium will never do this for us [43][44].
  - Pass criterion: idle CPU < 1% after 30 s, measured in P's perf spec.
- **Delta time.** Compute motion from the rAF timestamp and clamp `dt` at 50 ms. Otherwise motion runs at double speed on 120 Hz screens and teleports after a stall [39].
- **Drawing cost (`core/goo.js`, 1622 lines).**
  - In the frame callback, write only `transform` and `opacity` [37][38].
  - Do all layout reads (`getBoundingClientRect`, `offsetWidth`, `getComputedStyle`) once at the top of the frame, never after a write [40].
  - Pass rule: no long-animation-frame entry with `forcedStyleAndLayoutDuration > 0` during a 5-second animation sample [41].
  - Whether goo.js draws to canvas or the DOM decides which check applies. Confirm in the code.
- **Pollers.**
  - Replace the 100 ms `guideDragged` poll (~2088) with drag events.
  - Pause the menuWatch (~315), ~583 and permPoll (2 s, ~840) intervals while the overlay is idle or the screen is locked. Do the same for `Strict.timer` (~1199), unless strict mode is active.
- **Reduced motion.**
  - Add a `matchMedia('(prefers-reduced-motion: reduce)')` listener. When it matches, stop the rAF loop and show a static or opacity-only pose [60].
  - Pass criterion: T2's reduced-motion spec (no transform animation longer than 200 ms).
- **Frame budget (acceptance).**
  - `test:perf` samples rAF intervals for 5 s while the slime moves. Pass: p95 ≤ 16.7 ms on a 60 Hz display, or p95 ≤ 1.5× the measured median interval on other refresh rates.
  - At 60 Hz only about 10 ms of each frame is really available to the app [37].
  - Run with `~/Gloo/tools/heavy.sh npm run test:perf`.
  - T2's screenshots must stay unchanged, to keep the look.

### A2 — Cards, ui.css and stats animation

- **`core/ui.css`.**
  - Today, reduced-motion rules cover only the `.tr-*`, `.gd-*` and `.pc-*` classes. Extend them to the cards and slime classes.
  - Under `@media (prefers-reduced-motion: reduce)`, cap `transition-duration` and `animation-duration` for transform effects at ≤ 200 ms, or swap them for opacity fades [60].
  - Pass criterion: T2's `getAnimations()` check.
- **Audit the ~52 transition and animation rules.** Any rule that animates `width`, `height`, `top`, `left` or `box-shadow` should become a `transform` or `opacity` equivalent with the same visual result [37][38]. Pass criterion: card screenshots unchanged within `maxDiffPixelRatio: 0.01`.
- **Intervals.**
  - `core/cards.js` intervals (~97, ~176) and `core/ui.js` (~64) run only while their card or panel is visible.
  - `core/stats.js` keeps its 60-second redraw but stops it while the stats window is hidden or closed.
- **Measurement.**
  - Add a CDP `Performance.getMetrics` check in `tests/perf/cards.spec.js`, via `page.context().newCDPSession(page)`: `LayoutCount` and `RecalcStyleCount` deltas should be roughly 0 during an idle card animation.
  - This count is a robust signal on noisy runners. The exact metric names are **unverified** [41].
- **No new features and no visual change.** Each PR attaches before/after element screenshots from T2's spec.

### P — Perf and CPU in main.js, plus crash-proofing

- **Crash capture.**
  - At the very top of `desktop/main.js`, before ready, call `crashReporter.start({ uploadToServer: false, compress: true })`. Minidumps stay in `app.getPath('crashDumps')` and nothing is uploaded [31].
  - Add `process.on('uncaughtException')` and `process.on('unhandledRejection')` handlers that log locally.
  - Add a `renderer-error` IPC channel. The preload forwards `window` `error` and `unhandledrejection` events to it.
  - Log `app.on('child-process-gone')` (GPU and friends) [34].
- **Overlay recovery (acceptance).**
  - On `webContents.on('render-process-gone')`, unless the reason is `clean-exit`: reset the main-side slime-wall and cursor state (`setIgnoreMouseEvents(true, { forward: true })`), then `reload()`.
  - Add a crash-loop guard: at most 3 restarts per 60 s [32][33].
  - On `unresponsive`, wait about 5 s, then call `forcefullyCrashRenderer()` and `reload()`, which runs the page in a new process [32].
  - Pass criterion: T2's 3-second crash test.
- **Local log.**
  - Write a 1 MB rotating file in `app.getPath('logs')` [34]. electron-log does this by default (1 MB, then `.old.log`, synchronous writes, remote transport off) [35]. It does add a runtime dependency, which S must weigh. A roughly 30-line hand-rolled appender also works.
  - Add a "Reveal crash logs" item to the existing menus only if the founder agrees, since it counts as a feature.
- **Atomic saves.**
  - `ALLOWED_FILE` is written with plain `writeFileSync`. Change it to write a temp file, `fsync`, then `rename`. This is the same pattern as `write-file-atomic`, whose `fsync` defaults to true [36].
  - Keep `bridge.json` at mode `0o600`.
- **Pollers.**
  - Turn the activity `setInterval` (~1017) and the one at ~1104 into a `setTimeout` chain whose interval stretches on `powerMonitor` `on-battery`, `lock-screen`, `suspend` and `thermal-state-change`. The docs say to listen for these events rather than poll [45].
  - Leave `checkUpdates` (6 h) alone, but turn it off under `GLOO_TEST`.
- **Idle CPU (acceptance) in `tests/perf/idle.spec.js`:**
  1. Launch the app.
  2. Wait 30 s.
  3. Call `app.getAppMetrics()` once to reset the interval. The first call returns 0 [42].
  4. Wait 10 s.
  5. Sum `cpu.percentCPUUsage` across all processes. Pass: < 1%.
  - Assert `idleWakeupsPerSecond` on macOS only. It is **always 0 on Windows** [42].
  - Production code must never call `getAppMetrics()`, because each call resets the shared measurement interval [34].
  - Whether `percentCPUUsage` is normalised per core is **unverified**, so record the raw value alongside the result.
  - Run with `~/Gloo/tools/heavy.sh npm run test:perf`. In CI this is a soft signal only.

### X — Accessibility

- **Markup.**
  - `overlay.html` and `stats.html` have **zero** `aria-` or `role` attributes today. Add landmarks or roles and accessible names to the panel, the cards (`core/cards.js`), the buttons in `core/ui.js`, and the stats charts (with text alternatives).
  - Make no visual change. Verify with T2 screenshots.
- **axe tests in `tests/a11y/*.spec.js`.**
  - Run `new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze()` on the overlay panel, a rendered card, the stats window, `site/index.html` and `site/download/page.html` [26][61].
  - Pass (acceptance): `violations.filter(v => v.impact === 'serious' || v.impact === 'critical')` is empty [27].
  - Attach the full results with `testInfo.attach`.
  - Track moderate and minor findings with a rule-id and target fingerprint, without blocking [26].
- **Contrast on the transparent overlay is unreliable.** axe cannot know what desktop content sits behind the window (an inference; no source covers this).
  - Option 1: run the overlay scan twice, once with a white and once with a near-black `body` background injected via `addStyleTag`.
  - Option 2: run `color-contrast` only on opaque surfaces (cards, stats, site) and check overlay text by hand against worst-case wallpapers.
  - Report `incomplete` contrast items for manual review [27].
- If a renderer CSP blocks axe injection, launch with `bypassCSP: true` [18].
- **Keyboard.** Add an E2E check that Tab reaches every control in the panel and stats window, and that focus is visible. axe finds only about 57% of WCAG issues on average, so keep a short manual checklist (VoiceOver on Mac, Narrator on Windows) in `docs/testing.md` [28][26].
- Run with `~/Gloo/tools/heavy.sh npm run test:a11y`.

### S — Startup and size

- **Lazy requires.**
  - Move the top-level `require`s of `ai`, `ai-setup`, `ocr`, `helper` and `nextline` in `desktop/main.js` (lines ~710–786) into first-use getters.
  - Electron's performance guide says module loading is "surprisingly expensive, especially on Windows" and recommends deferring it [48].
  - Profile with `node --cpu-prof`, run through heavy.sh [48].
- **Startup marks.**
  - Record `process.hrtime.bigint()` at the top of `main.js`, again at `app.on('ready')`, and again at the overlay's `did-finish-load`. Log them, and expose them to `test:perf` when `GLOO_TEST` is set.
  - Pass (acceptance): the median of 5 launches is no worse than the baseline in `tests/perf/baseline.json`, with about 10% tolerance for noise. Set the tolerance after measuring.
- **Size.**
  - Record the electron-builder output size per platform in the baseline file.
  - Confirm that the new devDependencies (`@playwright/test`, `fast-check`, `@axe-core/playwright`) are **not** packaged. electron-builder normally leaves devDependencies out, but that is **unverified here**, so diff the packaged `app.asar` file list.
- If P chooses electron-log or write-file-atomic, S signs off on the size change.
- Do not change the Electron version (see Risks). If the founder approves an upgrade, S re-baselines launch time and size afterwards.

### W — Website and extension tests

- **Site smoke (`tests/site/smoke.spec.js`).**
  - Configure Playwright's `webServer` to run `tools/build-web.js`, then serve `_site` with `tools/serve.js`, and set `baseURL` [29].
  - For each page (`/` and the download page), pass when:
    - the response is `ok()`;
    - there are no `console` errors and no `pageerror` events;
    - every same-origin `a[href]` returns a status below 400.
  - Check external links only in the nightly job and never block on them, since third-party hosts throttle HEAD requests.
- **Site visuals and motion.**
  - Take element-level screenshots in Linux CI only.
  - Emulate `reducedMotion: 'reduce'` and assert that the promo mp4 does not autoplay, or that animations are short, depending on what `site.js` does [30].
- **MCP contract (`tests/unit/mcp-contract.test.js`, part of `npm test`).**
  - Spawn `node claude-extension/server/index.js` with `HOME` (or `GLOO_HOME`) pointed at a temp dir. Speak newline-delimited JSON-RPC: `initialize`, then `notifications/initialized`, then `tools/list` [15].
  - Assert all **10** names in `TOOLS` (`gloo_look_at_screen` … `gloo_react`) match `^[A-Za-z0-9_.-]{1,128}$`, and that each `inputSchema` is an object [16].
  - Assert **stdout carries nothing but JSON-RPC** [15].
- **MCP error paths:**
  - An unknown tool returns a JSON-RPC `error`. The spec's example code is -32602 [16].
  - When `bridge.json` is missing, `callGoo()` returns `isError: true`, not a crash [16].
  - A garbage line (`{"jsonrpc":`) leaves the process alive, and the next valid request still succeeds.
  - fast-check fuzzes `arguments` with random JSON. Rule: the server always replies within 5 s and stays alive.
  - The -32700 parse-error code is **unverified** in these notes.
- **Stub bridge.** Start a tiny `http.createServer` on 127.0.0.1 and write a matching temp `bridge.json`. Then assert that `gloo_add_task`, `gloo_complete_task` and the others forward the right method, body and token. The MCP spec requires servers to validate all tool inputs [16].
- **Optional CI step:** `npx @modelcontextprotocol/inspector --cli node claude-extension/server/index.js --method tools/list`. It needs Node 22.23.4+ [17].

### V — Security threat model

- Write `docs/threat-model.md` covering these assets: the renderer `localStorage` profile, the `bridge.json` token, the 127.0.0.1 bridge port, the ~35 `ipcMain` handlers, the `setWindowOpenHandler` allowlist (github + mailto) and the update channel.
- **Overlay sandbox.** The overlay `webPreferences` in `desktop/main.js` (~59) has `contextIsolation: true` and `nodeIntegration: false`, but no `sandbox: true`. `statsWin` (~132) has it. Evaluate turning it on for the overlay. It is behaviour-neutral only if the overlay preload needs nothing beyond the sandboxed subset.
  - Pass criterion: T2's smoke and crash specs still pass, plus an E2E assertion of the overlay's webPreferences.
- **Window-open test (E2E).** `window.open('https://example.invalid')` from the overlay is denied, and GitHub and `mailto:` links open externally.
- **Bridge tests (unit, `desktop/bridge.js`):**
  - wrong or missing token is rejected;
  - the server binds only to 127.0.0.1;
  - `bridge.json` is written with mode `0o600` (skip this check on Windows).
- **IPC fuzz.** For the handlers that take renderer input, fuzz the extracted validation functions with fast-check so bad payloads are rejected rather than thrown. Do this in T1 style, without Electron.
- **Fuses.** If V proposes turning off the `RunAsNode` or `nodeCliInspect` fuses for releases, Playwright can then only test the unpackaged app [18][21]. Agree this with T2. Check the result with `npx @electron/fuses read --app …` [21].
- **Supply chain.**
  - `npm audit --omit=dev --audit-level=high` blocks CI (acceptance).
  - SHA-pin actions, keep `contents: read` and avoid `pull_request_target` [59].
  - Record Electron 33's age as a security item in the upgrade memo. Electron's own support-window policy was **not fetched** for this report.

---

## Risks to flag

| Risk | What it means for Gloo | Source |
|---|---|---|
| **Electron 33 + macOS 26 `_cornerMask` GPU spike** | System-wide WindowServer GPU load. Fixed only in Electron 36.9.2 / 37.6.0 / 38.2.0+. Whether a frameless, shadowless window triggers it is unverified. The fix PR mentions shadows, so `hasShadow: false` may already avoid it. **The founder's no-version-bump rule is about Gloo's version. An Electron upgrade is a founder decision, not something to do silently.** | [46][47] |
| **macOS 14 runners are gone** | `macos-14` was retired on 2026-11-02. Use `macos-15` or `macos-latest` (macOS 26, M1, 3 vCPU). | [51][52] |
| **Mac minutes cost about 10x** | $0.062/min against $0.006/min on Linux. A $12 private allowance buys about 193 mac minutes. At most 5 concurrent macOS jobs on Free and Pro. | [49][50][53] |
| **Playwright Electron is experimental** | APIs can change between releases. Launches time out if the `nodeCliInspect` fuse is off, because Playwright passes `--inspect=0 --remote-debugging-port=0`. | [18][20][22] |
| **axe contrast on a transparent overlay** | axe cannot see the desktop behind the window, so results land in `incomplete` or assume a background. Inject a test background or check by hand. | [27] (inference) |
| **`getAppMetrics` semantics** | The first call returns 0. Each call resets the interval for every caller. `idleWakeupsPerSecond` is always 0 on Windows. | [34][42] |
| **`backgroundThrottling: false`** | Chromium never pauses rAF or slows timers for Gloo, and frames are drawn for the whole window. Gloo has to idle itself. | [43][44] |
| **CI frame-time numbers are noisy** | Hosted mac runners have no real display, and heavy.sh runs at nice 20. Treat CI frame numbers as regression signals only. The true p95 gate runs on an idle dev Mac. | inference |
| **E2E clobbering real state** | `bridge.json` lives outside userData. Without `GLOO_HOME`, a test run overwrites the founder's token. | repo facts |

---

## A wide base, a thin top: shaping Gloo's test pyramid

No authority sets a fixed ratio. Fowler calls the pyramid "a way of thinking": many fast low-level tests and few broad UI tests, which are "brittle, expensive to write, and time consuming to run" [1]. Vocke adds the operating rule: **push each check as far down as it can go**, and when a high-level test catches a bug, add a low-level test for it [2]. Kent C. Dodds' testing trophy leans toward integration tests and calls ratio debates "a distraction". Google's 2015 post is often quoted as suggesting 70/20/10, though the body of that post was not fetched for this report [3][4]. Google's data also says why size matters: **larger tests are flakier**, mostly because of timing [6]. In 2016 about 1.5% of all Google test runs were flaky and about 16% of tests showed some flakiness [5].

For Gloo this sets a clear shape. Most of the risky logic already lives in plain modules: the parser in `core/tasks.js`, the store, progression, the AI-response handling and the MCP server. Those belong in `node:test`, which is stable since Node 20 and ships mocks, mock timers, snapshots and JUnit/lcov reporters with no dependency [11][12]. The browser-global IIFE modules need only a `window`/`localStorage` shim, a trick `tools/test-parser.js` already uses. The "subcutaneous" middle layer Fowler recommends [1] maps onto two seams: the MCP server driven over real stdio, and `desktop/bridge.js` driven over HTTP. Only behaviour that truly needs Electron goes in E2E: always-on-top windows, crash recovery, reduced-motion CSS, axe on the real windows and pixels.

## Property tests find the inputs nobody typed

fast-check's `fc.assert(fc.property(...))` runs 100 cases by default, takes its seed from `Date.now()`, shrinks failures, and prints a `seed` and `path` that replay the exact counterexample [7][9]. Three input tiers fit Gloo's parsers:
- `fc.string({ unit: 'binary' })` for "never throws" checks [10];
- grammar-shaped generators built from `fc.constantFrom` tokens, for parse-and-reformat checks after normalising, since exact round-trips are often the wrong invariant [9];
- saved counterexamples passed in as `examples` [7].

For `core/store.js`, model-based testing is the right tool. `fc.commands` generates sequences of add, complete, delete and reload commands, and checks them against "a simplified representation" of the store, which shrinks to the shortest failing sequence [8]. Long fuzz runs belong in a nightly job using `fc.configureGlobal({ numRuns })` [9].

## Flaky tests are reported, never hidden

The policy follows Google's line that "a test that fails reliably is far better than a test that is flaky" [5]:
- deterministic clocks via `t.mock.timers`, which mocks `Date` and timers on one shared clock [11];
- seeded fast-check runs;
- no real network, enforced by `GLOO_TEST`.

Playwright reports three statuses: passed, **flaky** (failed and then passed on retry) and failed [13]. Gloo allows one retry in CI and lists flaky tests in the job summary. The nightly run turns on `failOnFlakyTests` [14][62]. `node:test` has no in-run retry, and its newer `--test-rerun-failures` and `--test-randomize` flags need Node 24.7 and 26.1 respectively [12]. On Node 22 the quarantine tools are `todo` and skip patterns. Screenshots get the strictest treatment. Playwright's own advice is to compare only in the environment that made the baseline [23]. So baselines are per platform, generated on CI runners, element-level and masked, and taken with a frozen clock [23][24][25].

## Crashes stay on the machine, and the overlay heals itself

A fully local crash pipeline needs no telemetry. Its pieces:
- `crashReporter.start({ uploadToServer: false })` stores minidumps under `app.getPath('crashDumps')` and needs no `submitURL` [31];
- `render-process-gone` reports a reason such as `crashed`, `oom` or `killed` [32][33];
- calling `reload()` right after `forcefullyCrashRenderer()` "will force the reload to occur in a new process" [32].

The same call is the test hook for the founder's 3-second recovery check. A crash-loop guard is essential: for an always-on-top transparent window, an endless reload loop is worse than a dead window. electron-log's defaults show what a local log should look like: a 1 MB file rotated to `.old.log`, synchronous writes so the last lines survive a crash, and the remote transport off [35]. Atomic temp-file-then-rename writes protect `ALLOWED_FILE` from being cut off halfway [36].

## Idle is a feature Gloo has to build itself

The perf problem is structural, not a matter of tuning. Chromium normally pauses rAF on hidden pages and slows timers to once per second, or once per minute under intensive throttling [44]. `backgroundThrottling: false` turns all of that off and forces frames to be "drawn and swapped for the whole window" [43]. Gloo's overlay pairs that with a rAF loop that never stops, plus seven or more fixed-interval pollers. The fix is an event-driven loop:
- start on a state change, stop when the slime settles;
- compute motion from the rAF timestamp, clamped [39];
- change only `transform` and `opacity` [38];
- make no forced layout reads after writes [40];
- adapt main-process pollers to `powerMonitor` events [45].

Measurement has three layers:
- In-page rAF interval percentiles and Long Animation Frame entries. LoAF's `forcedStyleAndLayoutDuration` catches layout thrash automatically, and Electron 33's Chromium 130 already has it [41].
- CDP layout and style-recalc counts, which ignore runner speed.
- `app.getAppMetrics()` over a fixed window, for CPU per process [34][42].

At 60 Hz the app has only about 10 ms of each 16.7 ms frame [37]. So a p95 of 16.7 ms is a ceiling, not a target. CI runners without a real display measure regressions, not the truth.

## Conclusion

Gloo needs less test volume than an outside eye would guess. Most of its risk sits in about a dozen plain-JS modules and one hand-written stdio server, and cheap, deterministic Node tests cover those best. The expensive layer stays small on purpose: roughly eight Electron specs, run only where the minutes are worth it. The most important point is that two of the founder's acceptance checks, idle CPU under 1% and frame p95 at or under 16.7 ms, are **design requirements, not test requirements**. No test can pass until A1, A2 and P make the overlay idle itself, and the cornerMask bug may cap what Electron 33 can reach on macOS 26 no matter how good the code is. That is why the Electron upgrade memo is the decision with the most leverage in this plan, and it belongs to the founder.

Several claims remain **unverified** and should be checked on Electron 33 before anyone relies on them:
- `emulateMedia` reduced-motion on Electron windows;
- Playwright tracing on `_electron` contexts;
- whether `percentCPUUsage` is per core;
- CDP `Performance.getMetrics` metric names;
- whether `hasShadow: false` avoids the cornerMask bug;
- Linux `xvfb` stability on Ubuntu 24.04;
- whether electron-builder excludes the new devDependencies;
- the JSON-RPC -32700 code;
- the exact `initialize` params for the MCP handshake;
- `node --test` glob handling on the pinned Node version;
- whether `~/Gloo/tools/heavy.sh` affects measured frame times beyond its nice-20 scheduling.

---

## Sources

1. Martin Fowler, TestPyramid — https://martinfowler.com/bliki/TestPyramid.html
2. Ham Vocke, The Practical Test Pyramid — https://martinfowler.com/articles/practical-test-pyramid.html
3. Kent C. Dodds, The Testing Trophy and Testing Classifications — https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications
4. Google Testing Blog, Just Say No to More End-to-End Tests (2015; body not fetched) — https://testing.googleblog.com/2015/04/just-say-no-to-more-end-to-end-tests.html
5. Google Testing Blog, Flaky Tests at Google and How We Mitigate Them (2016) — https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html
6. Google Testing Blog, Where do our flaky tests come from? (2017) — https://testing.googleblog.com/2017/04/where-do-our-flaky-tests-come-from.html
7. fast-check, Parameters API — https://fast-check.dev/docs/api/interfaces/Parameters/
8. fast-check, Model-based testing — https://fast-check.dev/docs/advanced/model-based-testing/
9. fast-check, llms-full.txt (runners, replay, fuzzing, configureGlobal) — https://fast-check.dev/llms-full.txt
10. fast-check, string arbitrary — https://fast-check.dev/docs/core-blocks/arbitraries/primitives/string/
11. Node.js, Test runner docs — https://nodejs.org/api/test.html
12. Node.js, CLI docs — https://nodejs.org/api/cli.html
13. Playwright, Retries — https://playwright.dev/docs/test-retries
14. Playwright, TestConfig — https://playwright.dev/docs/api/class-testconfig
15. MCP spec 2025-11-25, Transports — https://modelcontextprotocol.io/specification/2025-11-25/basic/transports
16. MCP spec 2025-11-25, Tools — https://modelcontextprotocol.io/specification/2025-11-25/server/tools
17. MCP Inspector docs — https://modelcontextprotocol.io/docs/tools/inspector
18. Playwright, class Electron — https://playwright.dev/docs/api/class-electron
19. Playwright, class ElectronApplication — https://playwright.dev/docs/api/class-electronapplication
20. playwright-core, electron.ts source — https://raw.githubusercontent.com/microsoft/playwright/main/packages/playwright-core/src/server/electron/electron.ts
21. Electron, Fuses — https://www.electronjs.org/docs/latest/tutorial/fuses
22. Electron, Automated Testing — https://www.electronjs.org/docs/latest/tutorial/automated-testing
23. Playwright, Visual comparisons — https://playwright.dev/docs/test-snapshots
24. Playwright, PageAssertions — https://playwright.dev/docs/api/class-pageassertions
25. Playwright, Clock — https://playwright.dev/docs/clock
26. Playwright, Accessibility testing — https://playwright.dev/docs/accessibility-testing
27. axe-core, API.md — https://github.com/dequelabs/axe-core/blob/develop/doc/API.md
28. axe-core, README — https://github.com/dequelabs/axe-core/blob/develop/README.md
29. Playwright, Web server — https://playwright.dev/docs/test-webserver
30. Playwright, Emulation — https://playwright.dev/docs/emulation
31. Electron, crashReporter — https://www.electronjs.org/docs/latest/api/crash-reporter
32. Electron, webContents — https://www.electronjs.org/docs/latest/api/web-contents
33. Electron, RenderProcessGoneDetails — https://www.electronjs.org/docs/latest/api/structures/render-process-gone-details
34. Electron, app — https://www.electronjs.org/docs/latest/api/app
35. electron-log README and file transport docs — https://github.com/megahertz/electron-log
36. npm, write-file-atomic — https://github.com/npm/write-file-atomic
37. web.dev, Rendering performance — https://web.dev/articles/rendering-performance
38. web.dev, Stick to compositor-only properties — https://web.dev/articles/stick-to-compositor-only-properties-and-manage-layer-count
39. MDN, requestAnimationFrame — https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame
40. Paul Irish, What forces layout/reflow — https://gist.github.com/paulirish/5d52fb081b3570c81e3a
41. Chrome for Developers, Long Animation Frames API — https://developer.chrome.com/docs/web-platform/long-animation-frames
42. Electron, CPUUsage structure — https://www.electronjs.org/docs/latest/api/structures/cpu-usage
43. Electron, WebPreferences — https://www.electronjs.org/docs/latest/api/structures/web-preferences
44. Chrome for Developers, Timer throttling in Chrome 88 — https://developer.chrome.com/blog/timer-throttling-in-chrome-88
45. Electron, powerMonitor — https://www.electronjs.org/docs/latest/api/power-monitor
46. Electron releases, PR #48376 (cornerMask fix) — https://releases.electronjs.org/pr/48376
47. The Register, macOS 26 Electron slowdown — https://www.theregister.com/2025/10/02/macos_26_electron_slowdown/
48. Electron, Performance — https://www.electronjs.org/docs/latest/tutorial/performance
49. GitHub Docs, GitHub Actions billing — https://docs.github.com/en/billing/concepts/product-billing/github-actions
50. GitHub Docs, Actions runner pricing — https://docs.github.com/en/billing/reference/actions-runner-pricing
51. GitHub Docs, GitHub-hosted runners reference — https://docs.github.com/en/actions/reference/runners/github-hosted-runners
52. GitHub Changelog, macOS 14 runner image retirement (2026-10-01) — https://blog.github.com/changelog/2026-10-01-github-actions-macos-14-runner-image-retirement/
53. GitHub Docs, Actions limits — https://docs.github.com/en/actions/reference/limits
54. GitHub Docs, Control workflow concurrency — https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency
55. Electron, Testing on Headless CI — https://www.electronjs.org/docs/latest/tutorial/testing-on-headless-ci
56. Playwright, CI — https://playwright.dev/docs/ci
57. Playwright, Reporters — https://playwright.dev/docs/test-reporters
58. actions/upload-artifact README — https://github.com/actions/upload-artifact
59. GitHub Docs, Secure use reference — https://docs.github.com/en/actions/reference/security/secure-use
60. MDN, prefers-reduced-motion — https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion
61. @axe-core/playwright README — https://github.com/dequelabs/axe-core-npm/blob/develop/packages/playwright/README.md
62. Playwright, Command line — https://playwright.dev/docs/test-cli
63. npm Docs, npm audit (not fetched by researchers; flags are long-standing) — https://docs.npmjs.com/cli/commands/npm-audit
