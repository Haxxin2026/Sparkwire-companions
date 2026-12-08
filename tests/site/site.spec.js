// Website smoke tests (npm run test:site): every page loads without console errors or broken requests, images
// load, download links lead to real files, axe finds no serious accessibility issues, and motion stays on
// transform/opacity and switches off with reduced motion.
const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;

const PAGES = ['', 'download/', 'download/mac/', 'download/mac-intel/', 'download/windows/', 'demo/', 'demo/?embed', 'app/'];
const REL = 'https://github.com/Haxxin2026/Sparkwire-companions/releases/latest/download/';
const FILES = ['Gloo-mac-arm64.dmg', 'Gloo-mac-x64.dmg', 'Gloo-win-x64.exe'];
const GET = 'https://gloo-dl.gloostudy.workers.dev/get/'; // the download counter: counts, then redirects to the release file
const RELEASE = {
  tag_name: 'v0.11.1',
  assets: FILES.map((name) => ({ name, size: 120e6 })),
};

/* Keeps tests off the network: the GitHub API answers with a fixed release, release downloads with a stub file. */
async function offline(page) {
  // /releases/latest gets one release; the /releases list (download counts, PR #3) gets an array
  await page.route('https://api.github.com/**', (r) =>
    r.fulfill({ json: /\/releases\/latest/.test(r.request().url()) ? RELEASE : [RELEASE] }),
  );
  await page.route(REL + '**', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: 'stub' }));
  // the download links go through the counter Worker: never count test runs (a stub file stands in for the redirect)
  await page.route('https://gloo-dl.gloostudy.workers.dev/**', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: 'stub' }));
  // Cloudflare Web Analytics: an empty beacon script and no page-view reports from test runs
  await page.route('https://static.cloudflareinsights.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.route('https://cloudflareinsights.com/**', (r) => r.fulfill({ status: 204 }));
}

/* Collects console errors, uncaught exceptions and failed same-origin requests from the page and its frames. */
function watch(page, baseURL) {
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push('console: ' + m.text() + ' @ ' + (m.location().url || ''));
  });
  page.on('pageerror', (e) => problems.push('exception: ' + e.message));
  page.on('requestfailed', (r) => {
    if (r.url().startsWith(baseURL) && !/ERR_ABORTED/.test(r.failure().errorText)) problems.push('failed: ' + r.url() + ' ' + r.failure().errorText);
  });
  page.on('response', (r) => {
    if (r.url().startsWith(baseURL) && r.status() >= 400) problems.push('HTTP ' + r.status() + ': ' + r.url());
  });
  return problems;
}

async function brokenImages(page) {
  return page.evaluate(async () => {
    const imgs = [...document.images];
    await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((ok) => ((i.onload = ok), (i.onerror = ok))))));
    return imgs.filter((i) => !i.naturalWidth).map((i) => i.currentSrc || i.src);
  });
}

for (const p of PAGES) {
  test(`page /${p} loads cleanly`, async ({ page, baseURL }) => {
    await offline(page);
    const problems = watch(page, baseURL);
    const res = await page.goto(p, { waitUntil: 'load' });
    expect(res.status(), 'status').toBe(200);
    if (!p.startsWith('download/')) {
      // let scripts settle (the download pages leave for the file after 400 ms, so check those right away)
      await page.waitForTimeout(1500);
      expect(await brokenImages(page), 'broken images').toEqual([]);
    }
    expect(problems).toEqual([]);
  });
}

test('home page: the live demo frame loads without errors', async ({ page, baseURL }) => {
  await offline(page);
  const problems = watch(page, baseURL);
  await page.goto('');
  const frame = page.frameLocator('iframe.live');
  await expect(frame.locator('body')).toHaveClass(/embed/, { timeout: 10000 });
  await page.waitForTimeout(1500);
  expect(problems).toEqual([]);
});

test('home page: every image, video poster and CSS background loads', async ({ page, request }) => {
  await offline(page);
  await page.goto('');
  // scroll through so lazy content gets a chance to load
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 30));
    }
  });
  expect(await brokenImages(page)).toEqual([]);
  const extra = await page.evaluate(() => [
    ...[...document.querySelectorAll('video[poster]')].map((v) => v.poster),
    ...[...document.querySelectorAll('video source')].map((s) => s.src),
    ...[...document.querySelectorAll('link[rel~=icon], link[rel=apple-touch-icon], link[rel=preload]')].map((l) => l.href),
  ]);
  expect(extra.length).toBeGreaterThan(3);
  for (const u of extra) expect((await request.head(u)).status(), u).toBe(200);
});

test('home page: each font file downloads once (the preload matches what the CSS asks for)', async ({ page }) => {
  await offline(page);
  const fonts = [];
  page.on('request', (r) => r.url().includes('.woff2') && fonts.push(new URL(r.url()).pathname));
  await page.goto('');
  await page.evaluate(() => document.fonts.ready);
  expect(fonts.length).toBeGreaterThan(0);
  expect(fonts.length, fonts.join(', ')).toBe(new Set(fonts).size);
});

test('home page: in-page anchors and same-site links all resolve', async ({ page, request, baseURL }) => {
  await offline(page);
  await page.goto('');
  const hrefs = await page.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href')));
  for (const h of new Set(hrefs)) {
    if (h.startsWith('#')) {
      if (h.length > 1) expect(await page.locator(h).count(), h).toBe(1);
    } else if (!/^(https?:|mailto:)/.test(h)) {
      const r = await request.get(new URL(h, baseURL).href);
      expect(r.status(), h).toBe(200);
    }
  }
});

test('home page: share preview image is an absolute, working URL', async ({ page, request, baseURL }) => {
  await page.goto('');
  const og = await page.getAttribute('meta[property="og:image"]', 'content');
  expect(og).toMatch(/^https:\/\//);
  // the same file has to exist in the built site
  const local = new URL(new URL(og).pathname.replace(/^\//, ''), baseURL).href;
  expect((await request.head(local)).status()).toBe(200);
});

for (const [plat, slug, get] of [
  ['Mac', 'download/mac/', 'mac'],
  ['Windows', 'download/windows/', 'windows'],
]) {
  test(`download button for ${plat} goes to its page, which links /get/${get} on the counter`, async ({ page }) => {
    await offline(page);
    await page.goto('');
    await page.locator('.plats button', { hasText: plat }).click();
    await expect(page.locator('.plats button', { hasText: plat })).toHaveAttribute('aria-pressed', 'true');
    const href = await page.locator('#download [data-dl]').getAttribute('href');
    expect(href).toBe(slug);
    await expect(page.locator('[data-rel]')).toContainText('120 MB');
    // the download page links the counter (which redirects to the release file) and starts it by itself
    const fileReq = page.waitForRequest(GET + get + '?from=site');
    await page.locator('#download [data-dl]').click();
    await expect(page.locator('#dl')).toHaveAttribute('href', GET + get + '?from=site');
    await fileReq;
  });
}

test('every download page links /get/<platform>?from=site (nofollow), with no separate counter ping', async ({ page }) => {
  await offline(page);
  // stay on the download page instead of leaving for the file
  await page.addInitScript(() => (window.setTimeout = ((st) => (f, ms) => (ms === 400 ? 0 : st(f, ms)))(window.setTimeout)));
  const pings = [];
  page.on('request', (r) => {
    if (/\/hit\b/.test(r.url()) || r.resourceType() === 'ping' || r.resourceType() === 'beacon') pings.push(r.url());
  });
  for (const p of ['mac', 'mac-intel', 'windows']) {
    await page.goto(`download/${p}/`);
    const dl = page.locator('#dl');
    await expect(dl).toHaveAttribute('href', `${GET}${p}?from=site`);
    await expect(dl).toHaveAttribute('rel', 'nofollow');
    const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    expect(csp).not.toContain('gloo-dl'); // the page sends nothing to the counter; the link itself is a navigation
  }
  expect(pings).toEqual([]);
});

test('/download/ picks the page for the visitor’s computer', async ({ page }) => {
  await offline(page);
  await page.goto('download/');
  await page.waitForURL(/download\/(mac|windows)\/$/);
});

test('release download links resolve to real files on GitHub', async ({ request }) => {
  test.skip(!!process.env.GLOO_OFFLINE, 'GLOO_OFFLINE is set');
  for (const f of FILES) {
    const r = await request.fetch(REL + f, { method: 'HEAD', maxRedirects: 5, timeout: 20000 });
    expect(r.status(), f).toBe(200);
    expect(r.url(), f).not.toContain('github.com/Haxxin2026'); // ended at the file store, not an error page
  }
});

for (const p of ['', 'download/mac/']) {
  test(`axe: /${p} has no serious or critical accessibility issues`, async ({ page }) => {
    await offline(page);
    // stay on the download page instead of leaving for the file
    if (p) await page.addInitScript(() => (window.setTimeout = ((st) => (f, ms) => (ms === 400 ? 0 : st(f, ms)))(window.setTimeout)));
    await page.goto(p);
    await page.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')));
    await page.waitForTimeout(800); // reveal fade-ins finish so contrast is measured at full opacity
    const r = await new AxeBuilder({ page }).exclude('iframe').analyze();
    const bad = r.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
    expect(bad).toEqual([]);
  });
}

test('site motion only animates transform and opacity', async ({ page }) => {
  await offline(page);
  await page.goto('');
  const bad = await page.evaluate(() => {
    const ok = new Set(['transform', 'opacity', 'none']);
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      for (const pseudo of [null, '::before', '::after']) {
        const cs = getComputedStyle(el, pseudo);
        const durs = cs.transitionDuration.split(',').map(parseFloat);
        cs.transitionProperty.split(',').forEach((prop, i) => {
          prop = prop.trim();
          if ((durs[i] ?? durs[0]) > 0 && !ok.has(prop)) out.push(`${el.tagName.toLowerCase()}.${el.className}${pseudo || ''}: ${prop}`);
        });
        if (cs.animationName && cs.animationName !== 'none') out.push(`${el.tagName.toLowerCase()}${pseudo || ''}: keyframes ${cs.animationName} (check by hand)`);
      }
    }
    return [...new Set(out)];
  });
  expect(bad).toEqual([]);
});

test('reduced motion: content shows at once and nothing animates', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', baseURL });
  const page = await ctx.newPage();
  await offline(page);
  await page.goto('');
  const s = await page.evaluate(() => ({
    scroll: getComputedStyle(document.documentElement).scrollBehavior,
    hidden: [...document.querySelectorAll('.reveal')].filter((e) => getComputedStyle(e).opacity !== '1').length,
    moving: [...document.querySelectorAll('body *')].filter((e) => {
      const cs = getComputedStyle(e);
      return cs.transitionDuration.split(',').some((d) => parseFloat(d) > 0.2) || (cs.animationName && cs.animationName !== 'none');
    }).length,
  }));
  expect(s).toEqual({ scroll: 'auto', hidden: 0, moving: 0 });
  // a hovered/pressed button doesn't get a long transform animation either
  await page.locator('.btn').first().hover();
  const long = await page.evaluate(() => document.getAnimations().filter((a) => (a.effect.getTiming().duration || 0) > 200).length);
  expect(long).toBe(0);
  await ctx.close();
});

test('compare slider moves with the keyboard', async ({ page }) => {
  await offline(page);
  await page.goto('');
  const range = page.locator('[data-compare] input');
  await range.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-compare]')).toHaveAttribute('style', /--pos:\s*51%/);
});

test('@phone phones get the promo video, not the live demo', async ({ page, baseURL }) => {
  await offline(page);
  const problems = watch(page, baseURL);
  await page.goto('');
  await expect(page.locator('video.promo')).toBeVisible();
  expect(await page.locator('iframe.live').getAttribute('src')).toBeNull();
  await expect(page.locator('.top [data-dl]')).toHaveAttribute('href', 'app/');
  expect(problems).toEqual([]);
});
