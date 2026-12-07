// Playwright config for the website smoke tests (npm run test:site). Builds _site/ and serves it on localhost.
// Locally it drives the installed Google Chrome; in CI (or with PW_BUNDLED=1) the Playwright Chromium
// (`npx playwright install chromium`).
const { defineConfig, devices } = require('@playwright/test');
const PORT = +process.env.SITE_PORT || 4173;
const chrome = !process.env.CI && !process.env.PW_BUNDLED ? { channel: 'chrome' } : {};
module.exports = defineConfig({
  testDir: 'tests/site',
  timeout: 30000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  workers: 1, // one browser at a time (light on the Mac and on CI runners)
  use: { baseURL: `http://127.0.0.1:${PORT}/`, ...chrome },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], ...chrome }, grepInvert: /@phone/ },
    { name: 'phone', use: { ...devices['Pixel 7'], ...chrome }, grep: /@phone/ },
  ],
  webServer: {
    command: `node tools/build-web.js && node tools/serve-site.js ${PORT}`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
});
