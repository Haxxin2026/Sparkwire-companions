// Accessibility checks for the desktop app: axe-core scans of the panel, the cards, the menu and the stats window
// (0 serious or critical issues allowed), plus keyboard, focus-ring and reduced-motion checks.
// Runs the real pages headless in Chromium, in the overlay's browser-demo mode: no Gloo window, no desktop bridge,
// no window list and nothing blocked, and a throwaway profile. Locally it uses the installed Chrome; in CI (or with
// PW_BUNDLED=1) Playwright's own Chromium (`npx playwright install chromium`). Usage: npm run test:a11y
const path = require('path'),
  fs = require('fs');
const { chromium } = require('playwright-core');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const ROOT = path.join(__dirname, '..');

const fails = [];
const results = [];
const ok = (cond, msg) => {
  if (cond) console.log('  ok  ' + msg);
  else {
    console.log('  FAIL ' + msg);
    fails.push(msg);
  }
};

async function axe(page, name, include) {
  await page.waitForFunction(() => !document.getAnimations().some((a) => a.playState === 'running' && a.effect.getTiming().iterations !== Infinity), null, { timeout: 3000 }).catch(() => {});
  await page.evaluate(AXE); // evaluated over CDP, so the pages' strict CSP is untouched
  const r = await page.evaluate(
    async ({ include }) => {
      const res = await window.axe.run(
        { include: include.map((s) => [s]), exclude: [['.fakewin'], ['.demo-note']] },
        { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } },
      );
      return res.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.map((n) => n.target.join(' ') + (n.any[0] ? ' :: ' + n.any[0].message : '')).slice(0, 6),
      }));
    },
    { include },
  );
  const bad = r.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const minor = r.filter((v) => !(v.impact === 'serious' || v.impact === 'critical'));
  results.push({ name, serious: bad.length, minor: minor.map((v) => `${v.id} (${v.impact})`) });
  for (const v of r) {
    console.log(`    [${v.impact}] ${v.id}: ${v.help}`);
    v.nodes.forEach((n) => console.log('        ' + n));
  }
  ok(!bad.length, `axe ${name}: ${bad.length} serious/critical` + (minor.length ? ` (${minor.length} minor)` : ''));
}

// every running CSS animation/transition that moves something (transform), with its duration in ms
const motion = (page) =>
  page.evaluate(() =>
    document.getAnimations().flatMap((a) => {
      const t = a.effect && a.effect.getTiming ? a.effect.getTiming() : {},
        kf = a.effect && a.effect.getKeyframes ? a.effect.getKeyframes() : [];
      const moves =
        (a.transitionProperty && /transform|translate|scale|rotate|^all$/.test(a.transitionProperty)) ||
        kf.some((k) => k.transform && k.transform !== 'none');
      if (!moves) return [];
      const dur = (+t.duration || 0) * (t.iterations === Infinity ? Infinity : t.iterations || 1);
      const el = a.effect.target;
      return [{ what: (a.animationName || a.transitionProperty) + ' on ' + (el ? el.className || el.tagName : '?'), dur }];
    }),
  );

(async () => {
  const local = !process.env.CI && !process.env.PW_BUNDLED;
  const browser = await chromium.launch({ headless: true, args: ['--mute-audio'], ...(local ? { channel: 'chrome' } : {}) });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  page.on('pageerror', (e) => console.log('  page error: ' + e.message));
  await page.goto('file://' + path.join(ROOT, 'desktop', 'overlay.html') + '?embed=1');
  await page.waitForFunction(() => window.SW && SW.UI && SW.UI.panel && SW.Cards && SW.Cards.el);
  await page.evaluate(() => {
    SW.Sound.enabled = false;
    // a few tasks so the list has done, open and late rows
    const T = SW.UI.tasks;
    T.add('Read chapter 4', Date.now() - 3600e3);
    T.add('Essay outline', null);
    const t = T.add('Flashcards', null);
    T.toggle(t.id);
  });
  const wait = (ms) => page.waitForTimeout(ms);

  console.log('Panel');
  for (const tab of ['focus', 'tasks', 'settings']) {
    await page.evaluate((t) => SW.UI.open(t), tab);
    await wait(260);
    await axe(page, `panel: ${tab}`, ['.sw-panel']);
  }
  for (const sec of ['focus', 'help', 'more']) {
    await page.evaluate((s) => {
      SW.UI.open('settings');
      SW.UI.body.querySelector(`[data-sec="${s}"]`).click();
      SW.UI.body.querySelectorAll('details').forEach((d) => (d.open = true));
    }, sec);
    await wait(100);
    await axe(page, `panel: settings › ${sec}`, ['.sw-panel']);
  }
  await page.evaluate(() => SW.UI.open('settings'));

  // keyboard: the panel takes focus, Tab reaches the controls with a visible ring, arrows move between tabs, Esc closes
  await page.evaluate(() => SW.UI.open('focus'));
  await wait(220);
  ok(await page.evaluate(() => SW.UI.panel.contains(document.activeElement)), 'panel: keyboard focus moves into the panel');
  const rings = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    rings.push(
      await page.evaluate(() => {
        const a = document.activeElement,
          cs = getComputedStyle(a),
          wrap = a.closest('.sw-ask') && getComputedStyle(a.closest('.sw-ask'));
        const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2) || (wrap && wrap.boxShadow !== 'none');
        return { el: a.tagName + '.' + a.className + (a.dataset.tab ? '#' + a.dataset.tab : ''), ring: !!ring, inPanel: SW.UI.panel.contains(a) };
      }),
    );
  }
  ok(rings.every((r) => r.inPanel), 'panel: Tab stays on the panel controls');
  ok(rings.every((r) => r.ring), 'panel: every focused control shows a focus ring (' + rings.filter((r) => !r.ring).map((r) => r.el).join(', ') + ')');
  await page.evaluate(() => SW.UI.panel.querySelector('[data-tab=focus]').focus());
  await page.keyboard.press('ArrowRight');
  ok(await page.evaluate(() => document.activeElement.dataset.tab === 'tasks'), 'panel: ArrowRight moves to the next tab');
  await page.keyboard.press('Enter');
  ok(await page.evaluate(() => SW.UI.tab === 'tasks' && document.activeElement.getAttribute('aria-selected') === 'true'), 'panel: Enter opens the tab');
  // tasks: tick one from the keyboard and keep focus on it
  await page.evaluate(() => SW.UI.body.querySelector('.sw-list li:not(.done) .ck').focus());
  const id = await page.evaluate(() => document.activeElement.closest('li').dataset.id);
  await page.keyboard.press('Space');
  await wait(80);
  ok(
    await page.evaluate((id) => {
      const li = SW.UI.body.querySelector(`li[data-id="${id}"]`);
      return li && li.classList.contains('done') && li.contains(document.activeElement);
    }, id),
    'tasks: Space ticks a task and focus stays on it',
  );
  await page.evaluate(() => SW.UI.body.querySelector('.sw-list li .rm').focus());
  await wait(250);
  ok(await page.evaluate(() => getComputedStyle(document.activeElement).opacity === '1'), 'tasks: the delete button is visible when focused');
  // settings: Enter on a row opens its page and focus follows; Back returns to the row
  await page.evaluate(() => {
    SW.UI.close(); // Settings opens on its menu again
    SW.UI.open('settings');
    SW.UI.body.querySelector('[data-sec=more]').focus();
  });
  await page.keyboard.press('Enter');
  ok(await page.evaluate(() => document.activeElement.matches('[data-back]')), 'settings: focus moves to Back on the opened page');
  await page.keyboard.press('Enter');
  ok(await page.evaluate(() => document.activeElement.matches('[data-sec=more]')), 'settings: Back returns focus to the row');
  await page.keyboard.press('Escape');
  ok(await page.evaluate(() => !SW.UI.isOpen()), 'panel: Esc closes it');

  console.log('Menu');
  await page.evaluate(() => {
    const g = SW.Cards.goo,
      cv = document.getElementById('stage');
    cv.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: g.x, clientY: g.y }));
  });
  await wait(60);
  ok(await page.evaluate(() => document.getElementById('menu').classList.contains('on')), 'menu: opens on right-click');
  await axe(page, 'menu', ['#menu']);
  await page.keyboard.press('ArrowDown');
  ok(await page.evaluate(() => document.activeElement.getAttribute('role') === 'menuitem'), 'menu: ArrowDown focuses the first item');
  await page.keyboard.press('ArrowUp');
  ok(await page.evaluate(() => document.activeElement === [...document.querySelectorAll('#menu button')].pop()), 'menu: ArrowUp wraps to the last item');
  await page.keyboard.press('Escape');
  ok(await page.evaluate(() => !document.getElementById('menu').classList.contains('on')), 'menu: Esc closes it');

  console.log('Cards');
  await page.evaluate(() => SW.Cards.askPlan(undefined, null, true));
  await wait(320);
  await axe(page, 'card: what are you working on', ['.sw-acard']);
  ok(await page.evaluate(() => document.activeElement.matches('.sw-acard [data-in]')), 'card: the input gets focus');
  await page.keyboard.type('Write the essay intro, then the body');
  await page.keyboard.press('Enter');
  await wait(320);
  ok(await page.evaluate(() => SW.Cards.spec && SW.Cards.spec.k === 'plan'), 'card: Enter makes the plan');
  await axe(page, 'card: focus plan', ['.sw-acard']);
  await axe(page, 'focus pill', ['.sw-pill']);
  await page.evaluate(() => SW.Cards.el.querySelector('.bx').focus());
  const before = await page.evaluate(() => JSON.stringify(SW.Cards.spec && SW.Cards.spec.k) + SW.Cards.el.innerHTML.length);
  await page.keyboard.press('Space');
  await wait(320);
  ok(
    (await page.evaluate(() => JSON.stringify(SW.Cards.spec && SW.Cards.spec.k) + SW.Cards.el.innerHTML.length)) !== before,
    'card: Space on a step tick box ticks it',
  );
  if (await page.evaluate(() => SW.Cards.spec && SW.Cards.spec.k !== 'plan')) await axe(page, 'card: after a tick', ['.sw-acard']);
  await page.evaluate(() => SW.Cards.editPlan());
  await wait(320);
  await axe(page, 'card: edit plan', ['.sw-acard']);
  await page.keyboard.press('Escape');
  ok(await page.evaluate(() => !SW.Cards.open), 'card: Esc closes a card that has a close button');
  await page.evaluate(() =>
    SW.Cards.show({ k: 'lock', close: false, title: 'Back to work', text: 'Closing it in 6…', buttons: [{ label: 'Close it', primary: true, go() {} }] }),
  );
  await wait(320);
  await axe(page, 'card: strict wall', ['.sw-acard']);
  await page.keyboard.press('Escape');
  ok(await page.evaluate(() => SW.Cards.open), 'card: Esc does not dismiss a card without a close button (strict wall)');
  await page.evaluate(() => SW.Cards.hide());
  await page.evaluate(() => SW.UI.open('focus'));
  await wait(260);
  await axe(page, 'panel: focus (session running)', ['.sw-panel']);
  await page.evaluate(() => SW.UI.close());

  console.log('Reduced motion');
  const longest = async () => {
    // everything closed and settled first, so only motion started in the current mode is measured
    await page.evaluate(() => {
      SW.Cards.hide();
      SW.UI.close();
      clearTimeout(SW.UI._tt);
      SW.UI.toastEl.classList.remove('on');
      document.getElementById('menu').classList.remove('on');
    });
    await wait(500);
    await page.evaluate(() => {
      SW.UI.toast('Saved');
      SW.UI.open('settings');
      SW.Cards.show({ k: 't', title: 'Hi', text: 'Motion check', buttons: [{ label: 'Ok', primary: true, go() {} }] });
      const g = SW.Cards.goo;
      document.getElementById('stage').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: g.x, clientY: g.y }));
    });
    await wait(40);
    return motion(page);
  };
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => SW.A11y.apply({}));
  const normal = await longest();
  ok(normal.some((m) => m.dur > 200), 'motion on: the usual card/toast motion runs (' + normal.map((m) => `${m.what} ${m.dur}ms`).join(', ') + ')');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await wait(30);
  ok(await page.evaluate(() => document.documentElement.classList.contains('sw-reduce') && SW.reduceMotion), 'OS reduce motion: on');
  let anim = await longest();
  ok(anim.every((m) => m.dur <= 200), 'OS reduce motion: no transform animation over 200 ms (' + anim.map((m) => `${m.what} ${m.dur}ms`).join(', ') + ')');
  ok(
    await page.evaluate(() => {
      SW.UI.open('settings');
      SW.UI.body.querySelector('[data-sec=more]').click();
      const i = SW.UI.body.querySelector('[data-s=reduceMotion]');
      return i && i.checked && i.disabled;
    }),
    'OS reduce motion: the Settings toggle shows it is on',
  );
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await wait(30);
  ok(await page.evaluate(() => !document.documentElement.classList.contains('sw-reduce')), 'OS reduce motion off: motion is back');
  ok(
    await page.evaluate(() => {
      SW.UI.open('settings');
      SW.UI.body.querySelector('[data-sec=more]').click();
      const i = SW.UI.body.querySelector('[data-s=reduceMotion]');
      i.click(); // the in-app toggle in Settings › General
      return SW.UI.d.settings.reduceMotion === true && document.documentElement.classList.contains('sw-reduce');
    }),
    'in-app toggle: Settings › General › Reduce motion turns it on and saves it',
  );
  anim = await longest();
  ok(anim.every((m) => m.dur <= 200), 'in-app reduce motion: no transform animation over 200 ms (' + anim.map((m) => `${m.what} ${m.dur}ms`).join(', ') + ')');
  await page.evaluate(() => {
    SW.UI.d.settings.reduceMotion = false;
    SW.UI.store.save();
    SW.A11y.apply(SW.UI.d.settings);
    SW.Cards.hide();
    SW.UI.close();
  });

  console.log('Stats window');
  await page.evaluate(() => {
    const d = SW.Store.data,
      day = 864e5,
      now = Date.now();
    const goals = ['Essay intro', 'Chemistry problem set', null, 'Flashcards'];
    for (let i = 0; i < 12; i++)
      d.focus.history.push({
        at: now - (i % 6) * day - 3600e3 * (i % 5),
        min: 15 + ((i * 7) % 40),
        done: i % 4 !== 1,
        goal: goals[i % 4] || undefined,
        steps: 3,
        stepsDone: i % 3,
        focusPct: 60 + ((i * 9) % 40),
        rating: ['great', 'ok', 'rough'][i % 3],
        why: i % 4 === 1 ? 'stop' : undefined,
      });
    SW.Store.save(true);
  });
  await page.goto('file://' + path.join(ROOT, 'desktop', 'stats.html'));
  await page.waitForFunction(() => document.querySelector('.st-tiles'));
  await axe(page, 'stats: week', ['main']);
  await page.click('[data-days="30"]');
  await axe(page, 'stats: month', ['main']);
  ok(await page.evaluate(() => /Mon|Tue|Wed|Thu|Fri|Sat|Sun/.test(document.querySelector('.st-chart').getAttribute('aria-label'))), 'stats: the chart has a text summary for screen readers');

  await browser.close();
  console.log('\nSummary');
  for (const r of results) console.log(`  ${r.serious ? 'FAIL' : 'ok  '} ${r.name}: ${r.serious} serious/critical${r.minor.length ? '; minor: ' + r.minor.join(', ') : ''}`);
  if (fails.length) {
    console.log(`\n${fails.length} check(s) failed`);
    process.exit(1);
  }
  console.log('\nAll accessibility checks passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
