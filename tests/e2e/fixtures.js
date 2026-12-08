/* Shared helpers for the desktop end-to-end tests.
   Gloo runs with GLOO_TEST=1, which turns on the test hooks in desktop/main.js (global.__glooTest):
   its own data folder, no AppleScript or links, an invisible click-through window, and a fake window in front,
   cursor and clock that the tests set. */
const fs = require('fs');
const path = require('path');
const { _electron: electron, expect } = require('@playwright/test');

const ROOT = path.join(__dirname, '..', '..');
const KEY = 'sparkwire-companion-v1';

// the windows the guard "sees" (bounds are in screen points; the overlay starts at the work area's top-left)
const DOCS = {
  app: 'Google Chrome',
  id: 'com.google.Chrome',
  title: 'History essay - Google Docs',
  url: 'https://docs.google.com/document/d/1c7mK2pA/edit',
  b: { x: 40, y: 40, width: 700, height: 520 },
};
const YOUTUBE = {
  app: 'Google Chrome',
  id: 'com.google.Chrome',
  title: 'funny cats compilation - YouTube',
  url: 'https://www.youtube.com/watch?v=dQw4',
  b: { x: 120, y: 60, width: 640, height: 420 },
};

// an existing user who has done the tour and the guide, with sounds off and nothing that pops up on its own
function profile(over = {}) {
  const base = {
    adopted: true,
    adoptedAt: Date.now() - 864e5,
    tourDone: true,
    guideDone: true,
    name: 'Gloo',
    settings: {
      sound: false,
      checkins: false,
      stuck: false,
      nextLine: false,
      hints: false,
      guard: true,
      guardAsked: true,
      lock: 'strict',
      honesty: false,
      updates: false,
      claudeBridge: false,
      simpleV1: true,
      focusOnlyV1: true,
    },
  };
  const out = Object.assign({}, base, over);
  out.settings = Object.assign({}, base.settings, over.settings || {});
  return out;
}

/* Launches Gloo. `seed` is the saved profile to start from (written to localStorage, then the page reloads).
   Returns { app, page, hooks } where hooks(fn, arg) runs fn(global.__glooTest, arg) in the main process. */
// Gloo's window must never appear on someone's Mac while they work: off CI, a Mac only runs these when told the
// person is away (GLOO_E2E_LOCAL=1). CI runners and the PC run them as usual.
const LOCAL_OK = !!process.env.CI || process.platform !== 'darwin' || process.env.GLOO_E2E_LOCAL === '1';

async function launch(testInfo, { seed = profile(), env = {} } = {}) {
  testInfo.skip(!LOCAL_OK, 'desktop E2E on a Mac in use: set GLOO_E2E_LOCAL=1 when nobody is using it, or let CI run it');
  // a fresh data folder and home for the bridge token per test: never the real ~/.sparkwire-companions
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'gloo-e2e-'));
  const e = Object.assign({}, process.env, {
    GLOO_TEST: '1',
    GLOO_USER_DATA: path.join(dir, 'user-data'),
    GLOO_HOME: path.join(dir, 'home'),
    TZ: 'UTC',
    LANG: 'en_US.UTF-8',
    ...env,
  });
  delete e.ELECTRON_RUN_AS_NODE; // agent terminals can leak it, and then Electron starts as plain Node
  const app = await electron.launch({ args: [ROOT], cwd: ROOT, env: e });
  const logs = [];
  app.process().stderr.on('data', (b) => logs.push(String(b)));
  app.on('console', (m) => logs.push('main: ' + m.text()));
  app.on('close', () => fs.rmSync(dir, { recursive: true, force: true }));
  const page = await app.firstWindow();
  page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
  await ready(page);
  if (seed) {
    // through the page's own store, so the crash-safe copy in the data folder (desktop/resilience.js) gets the seed
    // too: the store loads whichever copy is newer
    await page.evaluate((s) => {
      const st = window.__sw.store;
      st.data = s;
      st.save(true);
    }, seed);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready(page);
  }
  // hooks(fn, arg): runs fn(global.__glooTest, arg, electron) in the main process
  const hooks = (fn, arg) =>
    app.evaluate((electron, [src, a]) => new Function('t', 'a', 'electron', `return (${src})(t, a, electron)`)(global.__glooTest, a, electron), [String(fn), arg]);
  return { app, page, hooks, logs };
}

// the overlay page is up and Gloo has landed on the ground
async function ready(page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__sw && window.__sw.store && window.SW && SW.Cards && SW.Cards.el && window.innerWidth > 0);
  await page.waitForFunction(() => {
    const g = window.__sw.goo;
    return g.y > 0 && Math.abs(g.y - (g.ground - g.r)) < 3 && Math.abs(g.vy || 0) < 5;
  });
}

// card screenshots: the animated canvases (Gloo, the slime) show through the card's edges, so hide them while shooting
const STILL = 'canvas { visibility: hidden !important; }';

const card = (page) => page.locator('.sw-acard.on');
const cardTitle = (page) => page.locator('.sw-acard.on h3 span').first();
const cardButton = (page, name) => page.locator('.sw-acard.on .row button', { hasText: name });

// clicks a button on the card. core/cards.js ignores clicks in the first 250 ms after a card appears (so the second
// click of a double-click can't hit the next card), so wait until the card has been up that long
async function press(page, locator) {
  await page.waitForFunction(() => performance.now() - (SW.Cards._shownAt || 0) >= 300);
  await locator.click();
}

// clicks Gloo itself (where it is drawn on the canvas)
async function clickGloo(page) {
  const p = await page.evaluate(() => ({ x: window.__sw.goo.x, y: window.__sw.goo.y }));
  await page.mouse.click(p.x, p.y);
}

// click Gloo → "What are you working on?" → type the goal → Make a plan → "Your focus plan"
async function makePlan(page, goal) {
  await clickGloo(page);
  await expect(cardTitle(page)).toHaveText('What are you working on?');
  await card(page).locator('[data-in]').fill(goal);
  await press(page, cardButton(page, 'Make a plan'));
  await expect(cardTitle(page)).toHaveText('Your focus plan');
  await expect.poll(() => page.evaluate(() => window.__sw.focus.mode)).toBe('focus');
}

// puts a window in front, as the OS would report it, and waits until the overlay has looked at it
async function front(page, hooks, w) {
  await hooks((t, w) => (t.front = w), w);
  if (!w) return;
  const host = new URL(w.url).host.replace(/^www\./, '');
  await expect.poll(() => page.evaluate(() => SW.Cards.host.lastSeen()), { timeout: 8000 }).toContain(host);
}

// waits until the guard has looked at the window in front n more times (instead of sleeping for "a while")
async function looks(hooks, n = 3) {
  const from = await hooks((t) => t.looks());
  await expect.poll(() => hooks((t) => t.looks()), { timeout: 15000 }).toBeGreaterThanOrEqual(from + n);
}

const strict = (page) =>
  page.evaluate(() => {
    const S = window.__sw.Strict,
      slime = document.querySelector('canvas:not(#stage)');
    return {
      on: S.on,
      phase: S.phase,
      tokens: S.tokens,
      slime: !!slime && slime.style.display !== 'none',
      cursor: document.body.style.cursor,
    };
  });

module.exports = { ROOT, KEY, DOCS, YOUTUBE, profile, launch, ready, card, cardTitle, cardButton, clickGloo, press, makePlan, front, looks, strict, STILL };
