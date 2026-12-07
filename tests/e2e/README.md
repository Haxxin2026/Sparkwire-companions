# Desktop end-to-end tests

Playwright drives the real Electron app (`_electron`), one app at a time:

```bash
npm run test:e2e
```

It opens real (invisible, click-through) Gloo windows, so on a Mac it is skipped unless `CI` is set or you opt in
while nobody is using the Mac, through the heavy-job queue:

```bash
GLOO_E2E_LOCAL=1 ~/Gloo/tools/heavy.sh npm run test:e2e
```

| Spec | What it covers |
| --- | --- |
| `focus-flow.spec.js` | launch → click Gloo → make a plan → tick a step → gentle nudge → "Back to work" → the timer runs out → stats window; the honesty check on a step ticked too soon |
| `strict.spec.js` | strict guard: darts → slime wall → Close it, Break, the 6 s countdown, the sticky cursor over the wall, split screen |
| `crash.spec.js` | the overlay renderer is killed mid wall → back within 3 s with the wall and cursor cleared; the crash-loop guard (3 restarts a minute, then it gives up) |
| `stats.spec.js` | the stats window with a seeded week and a frozen clock |

## Test hooks

`GLOO_TEST=1` (set by `tests/e2e/fixtures.js`, never by the app) turns on a small hook block in `desktop/main.js`,
reachable from tests as `global.__glooTest`. It only works when Gloo runs from source: a packaged app (`app.isPackaged`)
ignores `GLOO_TEST` and `GLOO_FAKE_WINDOW`, and has `--inspect` fused off, so Playwright can't attach to it anyway.

- its own data folder (`GLOO_USER_DATA`, a temp dir per test, deleted afterwards), so a test never sees or changes your real Gloo and the single-instance lock doesn't clash with it; `GLOO_HOME` moves the Claude bridge token file too, and the bridge and the update check stay off
- the window is inert, as in main's other test runs (`testSafeWindow`): opacity 0, never on top, never focusable, always click-through; `clickThrough` and `onTop` record what Gloo asked for
- the page's clock arrives as a `--gloo-e2e-clock` renderer argument (no IPC from the preload), and is updated on every page load
- nothing leaves the app: no AppleScript, `open`, links, notifications, login item, Claude bridge, global shortcuts or audio; `calls` lists what it would have done
- `front` / `visible`: the window in front and the other visible windows, as the OS would report them
- `cursor` and `idle`: the mouse position and idle seconds the overlay (and the guard's look interval) is told about
- `looks()`: how many times the guard has looked at the window in front, so a test waits for looks instead of sleeping
- `setClock(ms)` / `setNow(t)`: moves `Date.now()` and `new Date()` in the main process and the pages (timers still run in real time)

## Screenshots

Key frames are compared with `toHaveScreenshot` (cards, the stats window); the slime wall, which is random by
design, is checked by how much of the distraction's window it covers. Baselines live in `tests/__screenshots__/<platform>/` and should be generated on the matching CI runner (fonts differ between machines); a missing baseline is written on the first run. None are committed yet.
After an intended visual change, refresh them with `npx playwright test --update-snapshots` and review the diff.
