/* Regression: "when I click off, sometimes the windows Gloo opens don't disappear".
   The overlay lets clicks through, so a click on another app never reaches the page; the panel only closed when the
   click happened to land on Gloo's own layer. Now losing the keyboard closes the menu and the panel
   (desktop/clickaway.js), and opening them really takes the keyboard. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { watch, makeKey } = require('../../desktop/clickaway.js');

// a hand-driven clock, so the tests never sleep
function clock() {
  let now = 0,
    id = 0;
  const due = new Map();
  return {
    setTimeout: (fn, ms) => (due.set(++id, { fn, at: now + ms }), id),
    clearTimeout: (i) => due.delete(i),
    tick(ms) {
      now += ms;
      for (const [i, t] of [...due].sort((a, b) => a[1].at - b[1].at))
        if (t.at <= now) {
          due.delete(i);
          t.fn();
        }
    },
  };
}

function page() {
  const c = clock();
  const p = { focused: true, closes: 0, c };
  p.w = watch({ hasFocus: () => p.focused, close: () => p.closes++, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout });
  return p;
}

test('clicking another app (the window loses the keyboard) closes the menu and panel', () => {
  const p = page();
  p.focused = false;
  p.w.lost();
  p.c.tick(200);
  assert.equal(p.closes, 1);
});

test('the page blur and main\'s "away" for the same click close once', () => {
  const p = page();
  p.focused = false;
  p.w.lost();
  p.w.lost();
  p.c.tick(200);
  assert.equal(p.closes, 1);
});

test('a focus that bounces straight back closes nothing', () => {
  const p = page();
  p.w.lost();
  p.w.back();
  p.c.tick(200);
  assert.equal(p.closes, 0);
  // and a blur while the window still has the keyboard closes nothing either
  p.w.lost();
  p.c.tick(200);
  assert.equal(p.closes, 0);
});

test('every click away closes, not just the first', () => {
  const p = page();
  for (let i = 1; i <= 5; i++) {
    p.focused = false; // reopened, then clicked away again
    p.w.lost();
    p.c.tick(200);
    assert.equal(p.closes, i);
  }
});

function fakeWin({ focusWorks = true } = {}) {
  const w = {
    calls: [],
    focused: false,
    isDestroyed: () => false,
    isVisible: () => true,
    isFocused: () => w.focused,
    setIgnoreMouseEvents: (ignore, opts) => w.calls.push(['ignore', ignore, !!(opts && opts.forward)]),
    focus: () => (w.calls.push(['focus']), focusWorks && (w.focused = true)),
  };
  return w;
}

test('taking the keyboard leaves the mouse as the page asked (the overlay never catches every click)', () => {
  for (const want of [false, true]) {
    const w = fakeWin();
    makeKey(w, { wantMouse: () => want, platform: 'darwin', app: { focus() {} } });
    const last = w.calls.filter((x) => x[0] === 'ignore').pop();
    assert.deepEqual(last, ['ignore', !want, true]);
  }
});

test('macOS refused the focus: Gloo comes forward, so a click away can be seen', () => {
  const c = clock(),
    w = fakeWin({ focusWorks: false }),
    asked = [];
  makeKey(w, { wantMouse: () => false, platform: 'darwin', app: { focus: (o) => asked.push(o) }, setTimeout: c.setTimeout });
  c.tick(200);
  assert.deepEqual(asked, [{ steal: true }]);
});

test('never steals when the focus worked, in a test run, for a card, or off macOS', () => {
  const cases = [
    [{ focusWorks: true }, { platform: 'darwin' }],
    [{ focusWorks: false }, { platform: 'darwin', test: true }], // also a card's text box (main passes test: !pop)
    [{ focusWorks: false }, { platform: 'win32' }],
  ];
  for (const [wo, o] of cases) {
    const c = clock(),
      w = fakeWin(wo),
      asked = [];
    makeKey(w, { wantMouse: () => false, app: { focus: (x) => asked.push(x) }, setTimeout: c.setTimeout, ...o });
    c.tick(200);
    assert.deepEqual(asked, [], JSON.stringify(o));
  }
});

// the wiring the bug was about: the panel (not just the menu) closes on a click away, and main reports the blur
test('the overlay closes its panel on a click away, and main.js forwards the window blur', () => {
  const root = path.join(__dirname, '..', '..', 'desktop');
  const overlay = fs.readFileSync(path.join(root, 'overlay.js'), 'utf8'),
    main = fs.readFileSync(path.join(root, 'main.js'), 'utf8'),
    html = fs.readFileSync(path.join(root, 'overlay.html'), 'utf8');
  const watchBlock = overlay.slice(overlay.indexOf('SW.clickAway.watch('), overlay.indexOf("addEventListener('focus'"));
  assert.match(watchBlock, /hideMenu\(\)/);
  assert.match(watchBlock, /if \(panelOpen\) SW\.UI\.close\(\)/);
  assert.match(watchBlock, /addEventListener\('blur', \(\) => clickOff\.lost\(\)\)/);
  assert.match(overlay, /m\.a === 'away'\) clickOff\.lost\(\)/);
  assert.match(main, /win\.on\('blur', \(\) => send\('cmd', \{ a: 'away' \}\)\)/);
  assert.match(main, /clickAway\.makeKey\(/);
  assert.ok(html.indexOf('clickaway.js') > 0 && html.indexOf('clickaway.js') < html.indexOf('overlay.js'));
});
