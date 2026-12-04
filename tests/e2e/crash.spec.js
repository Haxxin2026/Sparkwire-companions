/* The crash test: the overlay's renderer dies in the middle of a slime wall.
   Within 3 s the overlay must be back (a live page with Gloo in it), with no wall, no hidden cursor, click-through
   again, and the main process no longer in "blocking" mode.
   Expected to fail until workstream P (perf-crash: render-process-gone handling in desktop/main.js) lands. When it
   passes, Playwright reports "expected to fail but passed": then remove the test.fail line. */
const { test, expect } = require('@playwright/test');
const G = require('./fixtures');

test('renderer killed mid slime wall: overlay recovers within 3 s, wall and cursor cleared', async ({}, testInfo) => {
  test.fail(true, 'needs workstream P (perf-crash): main.js does not restart a dead overlay renderer yet');
  const { app, page, hooks } = await G.launch(testInfo, { seed: G.profile({ settings: { lock: 'strict' } }) });
  try {
    await G.makePlan(page, 'Write the essay intro');
    await G.front(page, hooks, G.DOCS);
    await G.front(page, hooks, G.YOUTUBE);
    await expect.poll(() => G.strict(page).then((s) => s.phase), { timeout: 5000 }).toBe('wall');
    const mid = { x: G.YOUTUBE.b.x + 200, y: G.YOUTUBE.b.y + 200 };
    await hooks((t, p) => (t.cursor = p), mid);
    await page.mouse.move(mid.x, mid.y);
    await expect.poll(() => hooks((t) => t.clickThrough)).toBe(false);

    // the distraction is gone by the time the overlay is back (otherwise the wall would rightly return)
    await hooks((t, w) => {
      t.front = w;
      t.cursor = { x: -1000, y: -1000 };
      t.crashedAt = Date.now();
      t.win().webContents.forcefullyCrashRenderer();
    }, G.DOCS);

    const t0 = Date.now();
    await expect
      .poll(
        () =>
          hooks(async (t) => {
            const w = t.win();
            if (!w || w.isDestroyed() || w.webContents.isCrashed()) return 'down';
            const ok = await Promise.race([
              w.webContents
                .executeJavaScript(
                  `!!(window.__sw && window.__sw.goo && !window.__sw.Strict.on && document.body.style.cursor === '' && (document.querySelector('canvas:not(#stage)') || {style:{}}).style.display !== 'block')`,
                )
                .catch(() => false),
              new Promise((r) => setTimeout(() => r(false), 500)),
            ]);
            return ok && t.clickThrough && !t.state().blocking ? 'ok' : 'not yet';
          }),
        { timeout: 3000, intervals: [100] },
      )
      .toBe('ok');
    expect(Date.now() - t0).toBeLessThan(3000);
  } finally {
    await app.close().catch(() => {});
  }
});

test('a renderer that keeps crashing is not reloaded forever (crash-loop guard)', async ({}, testInfo) => {
  test.fail(true, 'needs workstream P (perf-crash): at most 3 restarts per 60 s');
  const { app, page, hooks } = await G.launch(testInfo);
  try {
    // 4 crashes within a minute: the first 3 are restarted, the 4th is left alone
    for (let i = 0; i < 4; i++) {
      await hooks((t) => t.win().webContents.forcefullyCrashRenderer());
      if (i < 3)
        await expect
          .poll(() => hooks((t) => !t.win().webContents.isCrashed() && t.win().webContents.executeJavaScript('!!window.__sw').catch(() => false)), {
            timeout: 3000,
          })
          .toBe(true);
    }
    await page.waitForTimeout(4000);
    expect(await hooks((t) => t.win().webContents.isCrashed())).toBe(true);
  } finally {
    await app.close().catch(() => {});
  }
});
