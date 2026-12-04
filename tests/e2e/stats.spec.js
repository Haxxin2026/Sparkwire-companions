/* The stats window with a known week of sessions and a frozen clock, so its screenshot is the same every run. */
const { test, expect } = require('@playwright/test');
const G = require('./fixtures');

const NOW = Date.UTC(2026, 10, 18, 16, 0); // Wed 18 Nov 2026, 16:00 UTC (the tests run with TZ=UTC)
const H = 3600e3,
  D = 24 * H;
const history = [
  { at: NOW - 6 * D - 3 * H, min: 25, done: true, goal: 'Biology flashcards', steps: 3, stepsDone: 3, focusPct: 92 },
  { at: NOW - 4 * D - 5 * H, min: 50, done: true, goal: 'History essay outline', steps: 4, stepsDone: 4, focusPct: 81 },
  { at: NOW - 2 * D - 2 * H, min: 18, done: false, goal: 'Math problem set 4', steps: 5, stepsDone: 2, left: 'distracted' },
  { at: NOW - 1 * D - 4 * H, min: 25, done: true, goal: 'Math problem set 4', steps: 5, stepsDone: 5, focusPct: 88 },
  { at: NOW - 2 * H, min: 45, done: true, goal: 'Write the essay intro', steps: 3, stepsDone: 3, focusPct: 95, rating: 'good' },
];

test('stats window: a week of sessions', async ({}, testInfo) => {
  const seed = G.profile({ created: NOW - 30 * D, focus: { history, dailyGoal: 60, weeklyGoal: 300, preset: 25, brk: 5 } });
  const { app, page, hooks } = await G.launch(testInfo, { seed });
  try {
    await hooks((t, now) => t.setNow(now), NOW);
    await hooks((t) => t.win().webContents.send('cmd', { a: 'panel', tab: 'focus' }));
    const [stats] = await Promise.all([app.waitForEvent('window'), page.locator('[data-f="stats"]').click()]);
    await stats.waitForLoadState('load');
    await expect(stats.locator('#app')).toContainText('2h 43m'); // 25 + 50 + 18 + 25 + 45 minutes this week
    expect(await stats.evaluate(() => new Date().toISOString())).toMatch(/^2026-11-18T16:/);
    await stats.setViewportSize({ width: 960, height: 720 });
    await expect(stats).toHaveScreenshot('stats-week.png', { fullPage: true });
  } finally {
    await app.close();
  }
});
