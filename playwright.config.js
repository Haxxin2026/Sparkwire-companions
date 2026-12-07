// Playwright for Gloo. `npm run test:e2e` runs the desktop end-to-end project (tests/e2e, see its README).
// Other workstreams add their own projects here (perf, a11y, site).
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  outputDir: 'test-results', // CI uploads test-results and playwright-report (.github/workflows/ci.yml)
  // one Gloo at a time: each test launches its own app with its own data folder
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  // a test that passes only on its retry is reported as flaky, never as passed
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never', outputFolder: 'playwright-report' }]] : [['list']],
  // baselines are per platform (fonts and window chrome differ); a missing one is written on the first run
  snapshotPathTemplate: '{testDir}/../__screenshots__/{platform}/{arg}{ext}',
  updateSnapshots: 'missing',
  expect: {
    timeout: 10_000,
    toHaveScreenshot: { animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.01 },
  },
  use: { trace: 'retain-on-failure' },
  projects: [{ name: 'e2e', testDir: 'tests/e2e', testMatch: '*.spec.js', timeout: 90_000 }],
});
