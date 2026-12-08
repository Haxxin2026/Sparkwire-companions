/* The main study loop in the real desktop app:
   launch → click Gloo → make a plan → tick a step → focus guard (gentle nudge) → the session ends → stats window. */
const { test, expect } = require('@playwright/test');
const G = require('./fixtures');

test.describe.configure({ mode: 'serial' });

test('plan, tick a step, gentle nudge, finish, stats window', async ({}, testInfo) => {
  const { app, page, hooks } = await G.launch(testInfo, { seed: G.profile({ settings: { lock: 'nudge' } }) });
  try {
    // launch: an invisible, click-through overlay with Gloo on the ground, idle, no card
    // (a test run keeps the real window inert: never on top, never focusable; t.onTop and t.clickThrough say what Gloo asked for)
    const shell = await hooks((t, _, { screen }) => {
      const w = t.win();
      return { visible: w.isVisible(), onTop: t.onTop, focusable: w.isFocusable(), bounds: w.getBounds(), work: screen.getPrimaryDisplay().workArea };
    });
    expect(shell).toMatchObject({ visible: true, onTop: true, focusable: false });
    expect(shell.bounds).toEqual(shell.work); // covers the work area exactly
    await expect.poll(() => hooks((t) => t.clickThrough)).toBe(true);
    await expect(G.card(page)).toHaveCount(0);

    // click Gloo → make a plan
    await G.makePlan(page, 'Write the essay intro');
    const steps = G.card(page).locator('ul li');
    expect(await steps.count()).toBeGreaterThanOrEqual(2);
    await expect(page.locator('.sw-pill.on')).toContainText(/Focus session · \d+:\d\d/);
    await expect(G.card(page)).toHaveScreenshot('plan-card.png', { mask: [G.card(page).locator('.tm')], style: G.STILL });

    // the guard is watching now (a focus session runs and the guard is on)
    await expect.poll(() => hooks((t) => t.guardOn())).toBe(true);
    expect(await hooks((t) => t.state().focusing)).toBe(true);

    // tick the first step
    const first = (await steps.first().innerText()).trim();
    await G.press(page, steps.first().locator('.bx'));
    await expect(steps.first()).toHaveClass(/done/);
    expect(await page.evaluate(() => SW.Cards.plan.steps[0].done)).toBe(true);

    // working in the doc: allowed
    await G.front(page, hooks, G.DOCS);
    await expect.poll(() => page.evaluate(() => SW.Cards.host.lastSeen())).toContain('allowed');

    // YouTube in front: a gentle nudge card, no slime
    await G.front(page, hooks, G.YOUTUBE);
    await expect(G.cardTitle(page)).toHaveText('Off track?');
    await expect(G.cardButton(page, 'Back to')).toBeVisible();
    expect((await G.strict(page)).on).toBe(false);
    await expect(G.card(page)).toHaveScreenshot('nudge-card.png', { style: G.STILL });

    // "Back to work" brings the doc back (in the app it switches the browser tab)
    await G.press(page, G.cardButton(page, 'Back to'));
    await expect(G.card(page)).toHaveCount(0);
    // on a Mac that is AppleScript (or `open`), recorded instead of run; Windows has no tab switching
    if (process.platform === 'darwin') await expect.poll(() => hooks((t) => t.calls.some((c) => c[0] === 'exec' && /osascript|open/.test(c[1])))).toBe(true);
    await G.front(page, hooks, G.DOCS);

    // the timer runs out (the test clock jumps past the end) → the session is recorded
    const total = await page.evaluate(() => window.__sw.focus.total);
    await hooks((t, ms) => t.setClock(ms), total * 1000 + 5000);
    await expect.poll(() => page.evaluate(() => window.__sw.focus.mode), { timeout: 15000 }).not.toBe('focus');
    const hist = await page.evaluate(() => window.__sw.store.data.focus.history);
    expect(hist.length).toBe(1);
    expect(hist[0].done).toBe(true);
    expect(hist[0].min).toBe(Math.round(total / 60));
    await expect.poll(() => hooks((t) => t.guardOn())).toBe(false);
    await expect.poll(() => hooks((t) => t.calls.some((c) => c[0] === 'notify' && /complete/i.test(c[1])))).toBe(true);

    // stats window, opened the way the menu bar does it: Focus panel → Stats
    await hooks((t) => t.win().webContents.send('cmd', { a: 'panel', tab: 'focus' }));
    const statsBtn = page.locator('[data-f="stats"]');
    await expect(statsBtn).toBeVisible();
    const [stats] = await Promise.all([app.waitForEvent('window'), statsBtn.click()]);
    await stats.waitForLoadState('domcontentloaded');
    await expect(stats.locator('#app')).toContainText(`${Math.round(total / 60)}m`);
    await expect.poll(() => hooks((t) => !!t.statsWin() && t.statsWin().isVisible())).toBe(true); // shown on ready-to-show
    expect(await hooks((t) => t.statsWin().webContents.getLastWebPreferences().sandbox)).toBe(true);
    expect(first.length).toBeGreaterThan(0);
  } finally {
    await app.close();
  }
});

test('ticking a step too soon asks what got done (honesty check)', async ({}, testInfo) => {
  const { app, page } = await G.launch(testInfo, { seed: G.profile({ settings: { lock: 'nudge', honesty: true } }) });
  try {
    await G.makePlan(page, 'Read chapter 3 of the biology book');
    await G.press(page, G.card(page).locator('ul li .bx').first());
    await expect(G.cardTitle(page)).toHaveText(/That was quick|Did you finish\?/);
    expect(await page.evaluate(() => SW.Cards.plan.steps[0].done)).toBe(false);
    await G.press(page, G.cardButton(page, 'Not yet'));
    await expect(G.cardTitle(page)).toHaveText('Your focus plan');
  } finally {
    await app.close();
  }
});
