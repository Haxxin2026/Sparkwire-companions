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
| `crash.spec.js` | the overlay renderer is killed mid wall → back within 3 s with the wall and cursor cleared (marked `test.fail` until workstream P lands) |
| `stats.spec.js` | the stats window with a seeded week and a frozen clock |

## Test hooks

`GLOO_TEST=1` (set by `tests/e2e/fixtures.js`, never by the app) turns on a small hook block in `desktop/main.js`,
reachable from tests as `global.__glooTest`:

- its own data folder (`GLOO_USER_DATA`, a temp dir per test, deleted afterwards), so a test never sees or changes your real Gloo and the single-instance lock doesn't clash with it; `GLOO_HOME` moves the Claude bridge token file too, and the bridge and the update check stay off
- the window is invisible (opacity 0; `GLOO_TEST_SHOW=1` to watch) and always click-through; `clickThrough` records what Gloo asked for
- nothing leaves the app: no AppleScript, `open`, links, notifications, login item, Claude bridge, global shortcuts or audio; `calls` lists what it would have done
- `front` / `visible`: the window in front and the other visible windows, as the OS would report them
- `cursor` and `idle`: the mouse position and idle seconds the overlay is told about
- `setClock(ms)` / `setNow(t)`: moves `Date.now()` and `new Date()` in the main process and the pages (timers still run in real time)

## Screenshots

Key frames are compared with `toHaveScreenshot` (cards, the stats window); the slime wall, which is random by
design, is checked by how much of the distraction's window it covers. Baselines live in `tests/__screenshots__/<platform>/` and should be generated on the matching CI runner (fonts differ between machines); a missing baseline is written on the first local run.
After an intended visual change, refresh them with `npx playwright test --update-snapshots` and review the diff.
