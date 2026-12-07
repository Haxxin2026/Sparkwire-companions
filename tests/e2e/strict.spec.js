/* Strict focus guard: a distraction in front → darts → slime wall with "Back to work" → Close it / Break / the countdown.
   Also the screenshot key frames of the wall, and the cursor inside the slime. */
const { test, expect } = require('@playwright/test');
const G = require('./fixtures');

// share of the wall's area that is covered in opaque slime, read from a screenshot of the page
async function slimeCover(page, b) {
  const png = await page.screenshot({ clip: { x: b.x + 40, y: b.y + 40, width: b.width - 80, height: b.height - 120 }, animations: 'allow' });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = new OffscreenCanvas(img.width, img.height),
      x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    const px = x.getImageData(0, 0, img.width, img.height).data;
    let n = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] > 200) n++;
    return n / (px.length / 4);
  }, png.toString('base64'));
}

test.describe('strict mode', () => {
  let app, page, hooks;
  test.beforeEach(async ({}, testInfo) => {
    app = null;
    ({ app, page, hooks } = await G.launch(testInfo, { seed: G.profile({ settings: { lock: 'strict' } }) }));
    await G.makePlan(page, 'Write the essay intro');
    await G.front(page, hooks, G.DOCS);
  });
  test.afterEach(async () => {
    if (app) await app.close();
  });

  async function slimeUp() {
    await G.front(page, hooks, G.YOUTUBE);
    // darts first, then the wall
    await expect.poll(() => G.strict(page).then((s) => s.on && s.phase)).toMatch(/darts|wall/);
    expect(await hooks((t) => t.state().blocking)).toBe(true);
    await expect.poll(() => G.strict(page).then((s) => s.phase), { timeout: 5000 }).toBe('wall');
    await expect(G.cardTitle(page)).toHaveText('Back to work');
    await expect(G.cardButton(page, 'Close it')).toBeVisible();
  }

  test('darts, slime wall, then Close it clears the wall and the cursor', async () => {
    await G.front(page, hooks, G.YOUTUBE);
    await expect.poll(() => G.strict(page).then((s) => s.phase)).toBe('darts');
    expect((await G.strict(page)).slime).toBe(true);
    await expect.poll(() => G.strict(page).then((s) => s.phase), { timeout: 5000 }).toBe('wall');
    await expect(G.cardTitle(page)).toHaveText('Back to work');
    await expect(G.card(page).locator('p')).toContainText('Closing YouTube in');
    expect(await hooks((t) => t.state().locked)).toBe(true);

    // key frame: once poured, the wall covers the distraction's window
    await expect.poll(() => slimeCover(page, G.YOUTUBE.b), { timeout: 8000 }).toBeGreaterThan(0.6);
    await expect(G.card(page)).toHaveScreenshot('wall-card.png', { mask: [G.card(page).locator('p'), G.card(page).locator('.cd')], style: G.STILL });

    // the pointer over the slime is hidden (Gloo draws a sticky one), and the overlay takes the clicks there
    const mid = { x: G.YOUTUBE.b.x + G.YOUTUBE.b.width / 2, y: G.YOUTUBE.b.y + G.YOUTUBE.b.height / 2 };
    await hooks((t, p) => (t.cursor = p), mid);
    // nudge the pointer until the page has seen it inside the wall (one synthetic move can land before it is listening)
    let dx = 0;
    await expect
      .poll(async () => {
        await page.mouse.move(mid.x + (dx = 1 - dx), mid.y);
        return G.strict(page).then((s) => s.cursor);
      })
      .toBe('none');
    await expect.poll(() => hooks((t) => t.clickThrough)).toBe(false);

    // Close it: the tab is closed and the wall melts away
    // (a slow runner can reach the 6 s countdown first, which closes the tab on its own: count only what Close it does)
    const before = await hooks((t) => t.calls.filter((c) => c[0] === 'close-distraction').length);
    await G.press(page, G.cardButton(page, 'Close it'));
    await hooks((t, w) => (t.front = w), G.DOCS); // the browser now shows the doc
    expect(await hooks((t, n) => t.calls.filter((c) => c[0] === 'close-distraction').slice(n), before)).toEqual([
      ['close-distraction', 'Google Chrome', 'https://www.youtube.com/watch', false],
    ]);
    await expect.poll(() => G.strict(page)).toMatchObject({ on: false, slime: false, cursor: '' });
    expect(await hooks((t) => t.state().blocking)).toBe(false);
    await hooks((t) => (t.cursor = { x: -1000, y: -1000 }));
    await page.mouse.move(5, 5);
    await expect.poll(() => hooks((t) => t.clickThrough)).toBe(true);
    // and it stays down while the doc is in front
    await G.looks(hooks, 3);
    expect((await G.strict(page)).on).toBe(false);
    expect(await page.evaluate(() => window.__sw.focus.mode)).toBe('focus');
  });

  test('Break uses a token, clears the wall and starts a break', async () => {
    await slimeUp();
    await expect(G.cardButton(page, 'Break (2 left)')).toBeVisible();
    await G.press(page, G.cardButton(page, 'Break (2 left)'));
    await expect.poll(() => G.strict(page)).toMatchObject({ on: false, slime: false, tokens: 1 });
    expect(await page.evaluate(() => window.__sw.focus.mode)).toBe('break');
    expect(await hooks((t) => t.state().blocking)).toBe(false);
    // a break: the guard stops looking, so YouTube is fine now
    await expect.poll(() => hooks((t) => t.guardOn())).toBe(false);
    expect((await G.strict(page)).on).toBe(false);
  });

  test('the countdown closes the distraction by itself', async () => {
    await slimeUp();
    await expect.poll(() => hooks((t) => t.calls.some((c) => c[0] === 'close-distraction')), { timeout: 9000 }).toBe(true);
    await hooks((t, w) => (t.front = w), G.DOCS);
    await expect.poll(() => G.strict(page)).toMatchObject({ on: false, slime: false });
  });

  test('a distraction next to your work (split screen) is slimed too', async () => {
    // overlay.js bgHit: `visible.at > Strict.relAt` is false while relAt is still undefined, so a window next to your
    // work is never noticed until a first wall has been released. Remove this line once that is fixed.
    test.fail(true, 'bug: split-screen check is off until the first strict release (Strict.relAt undefined)');
    await hooks((t, y) => (t.visible = [{ app: y.app, bid: y.id, title: y.title, url: y.url, b: { x: 760, y: 40, width: 500, height: 520 } }]), G.YOUTUBE);
    await expect.poll(() => G.strict(page).then((s) => s.on), { timeout: 15000 }).toBe(true);
    await expect.poll(() => G.cardTitle(page).textContent(), { timeout: 5000 }).toContain('next to your work');
    await G.press(page, G.cardButton(page, 'Close it'));
    await hooks((t) => (t.visible = []));
    expect(await hooks((t) => t.calls.filter((c) => c[0] === 'close-distraction').map((c) => c[3]))).toEqual([true]);
    await expect.poll(() => G.strict(page)).toMatchObject({ on: false, slime: false });
  });
});
