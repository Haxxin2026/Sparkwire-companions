/* Gloo over full-screen apps with the Dock icon on (desktop/overlaykind.js, applyLevel in desktop/main.js).
   macOS only lets a normal window join another app's full-screen Space when the app has no Dock icon, so with
   "Show Gloo in the Dock" on the overlay is a non-activating panel. Every other case must stay exactly as before. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const fc = require('fast-check');
const { RUNS } = require('./_env');
const { wantPanel, savedSettings, windowOptions, levelPlan } = require('../../desktop/overlaykind.js');

const mac = (o) => Object.assign({ platform: 'darwin', onTop: true, onFull: true, showDock: false, panel: false }, o);

test('the overlay is a panel only on a Mac with the Dock icon on and "Show over full-screen apps" on', () => {
  assert.equal(wantPanel({ platform: 'darwin', showDock: true, onFull: true }), true);
  assert.equal(wantPanel({ platform: 'darwin', showDock: true }), true, 'onFull defaults to on');
  assert.equal(wantPanel({ platform: 'darwin', showDock: false, onFull: true }), false, 'menu bar app path');
  assert.equal(wantPanel({ platform: 'darwin', showDock: true, onFull: false }), false, 'a panel cannot stay out of full-screen Spaces');
  assert.equal(wantPanel({ platform: 'win32', showDock: true, onFull: true }), false);
  assert.equal(wantPanel({ platform: 'linux', showDock: true, onFull: true }), false);
  assert.equal(wantPanel({ platform: 'darwin', showDock: true, onFull: true, test: true }), false, 'test runs keep the plain window');
});

test('window options: only `type: panel` is added, nothing else changes, and the base is not touched', () => {
  const base = { transparent: true, frame: false, webPreferences: { sandbox: true } };
  assert.equal(windowOptions(base, false), base);
  const p = windowOptions(base, true);
  assert.equal(p.type, 'panel');
  assert.deepEqual(Object.assign({}, p, { type: undefined }), Object.assign({}, base, { type: undefined }));
  assert.equal(base.type, undefined);
  assert.equal(p.webPreferences, base.webPreferences);
});

test('Dock icon off: the menu bar app path is unchanged (Electron hides the Dock icon)', () => {
  const p = levelPlan(mac({ showDock: false, onFull: true }));
  assert.deepEqual(p.spaces, { visibleOnFullScreen: true, skipTransformProcessType: false });
  assert.equal(p.dock, false);
  assert.equal(p.top, true);
  assert.equal(p.level, 'screen-saver');
  assert.equal(p.rebuild, false);
});

test('Dock icon on and over full-screen apps: a panel, the Dock icon stays, and Electron never hides it', () => {
  const p = levelPlan(mac({ showDock: true, onFull: true, panel: true }));
  assert.deepEqual(p.spaces, { visibleOnFullScreen: true, skipTransformProcessType: true });
  assert.equal(p.dock, true);
  assert.equal(p.level, 'screen-saver');
  assert.equal(p.rebuild, false);
});

test('"Show over full-screen apps" off: a normal window, out of full-screen Spaces, with the Dock icon', () => {
  for (const showDock of [false, true]) {
    const p = levelPlan(mac({ showDock, onFull: false, onTop: true }));
    assert.deepEqual(p.spaces, { visibleOnFullScreen: false, skipTransformProcessType: true });
    assert.equal(p.dock, true);
    assert.equal(p.level, 'floating');
    assert.equal(p.rebuild, false);
  }
  assert.equal(levelPlan(mac({ onFull: false, onTop: false })).top, false, '"Stay on top" off as well');
});

test('the wrong kind of window asks for a rebuild (the Dock or full-screen toggle just changed)', () => {
  assert.equal(levelPlan(mac({ showDock: true, onFull: true, panel: false })).rebuild, true, 'Dock icon turned on');
  assert.equal(levelPlan(mac({ showDock: false, onFull: true, panel: true })).rebuild, true, 'Dock icon turned off');
  assert.equal(levelPlan(mac({ showDock: true, onFull: false, panel: true })).rebuild, true, 'full-screen turned off');
  // while the rebuild waits, a panel never asks Electron to hide the Dock icon
  assert.equal(levelPlan(mac({ showDock: false, onFull: true, panel: true })).spaces.skipTransformProcessType, true);
});

test('Windows is unchanged: no Spaces, no Dock, no panel, no rebuild', () => {
  for (const showDock of [false, true])
    for (const onFull of [false, true]) {
      const p = levelPlan({ platform: 'win32', onTop: false, onFull, showDock, panel: false });
      assert.equal(p.spaces, null);
      assert.equal(p.dock, false);
      assert.equal(p.rebuild, false);
      assert.equal(p.top, onFull);
      assert.equal(p.level, onFull ? 'screen-saver' : 'floating');
    }
});

test('matches what applyLevel did before, in every case where the window kind is unchanged', () => {
  // the old applyLevel, verbatim in logic
  const old = (o) => {
    const full = o.onFull !== false,
      dock = o.platform === 'darwin' && !!o.showDock;
    return {
      top: !!o.onTop || full,
      level: full ? 'screen-saver' : 'floating',
      spaces: o.platform === 'darwin' ? { visibleOnFullScreen: full, skipTransformProcessType: !full || dock } : null,
      dock: o.platform === 'darwin' && (!full || dock),
    };
  };
  fc.assert(
    fc.property(
      fc.constantFrom('darwin', 'win32', 'linux'),
      fc.boolean(),
      fc.constantFrom(true, false, undefined),
      fc.boolean(),
      (platform, onTop, onFull, showDock) => {
        const o = { platform, onTop, onFull, showDock };
        o.panel = wantPanel(o);
        const p = levelPlan(o);
        assert.equal(p.rebuild, false);
        const was = old(o);
        assert.equal(p.top, was.top);
        assert.equal(p.level, was.level);
        assert.equal(p.dock, was.dock);
        assert.deepEqual(p.spaces, was.spaces); // the panel case too: it already passed skipTransformProcessType true
      },
    ),
    { numRuns: RUNS },
  );
});

test('the level key changes whenever anything applyLevel sets changes', () => {
  const seen = new Map();
  for (const onTop of [false, true])
    for (const onFull of [false, true])
      for (const showDock of [false, true])
        for (const panel of [false, true]) {
          const p = levelPlan(mac({ onTop, onFull, showDock, panel }));
          const what = JSON.stringify([p.top, p.level, p.spaces, p.dock]);
          if (seen.has(p.key)) assert.equal(seen.get(p.key), what);
          seen.set(p.key, what);
        }
});

test('saved settings: read from the crash-safe state copy, safe on anything', () => {
  assert.deepEqual(savedSettings(JSON.stringify({ settings: { showDock: true, onFull: true } })), { showDock: true, onFull: true });
  assert.deepEqual(savedSettings(JSON.stringify({ settings: { showDock: true, onFull: false } })), { showDock: true, onFull: false });
  assert.deepEqual(savedSettings(JSON.stringify({ settings: {} })), { showDock: false, onFull: true });
  for (const bad of ['', 'null', '{', '[]', '"x"', '{"settings":null}', '{"settings":{"showDock":"yes"}}'])
    assert.deepEqual(savedSettings(bad), { showDock: false, onFull: true }, bad);
  fc.assert(
    fc.property(fc.string(), (s) => {
      const r = savedSettings(s);
      assert.equal(typeof r.showDock, 'boolean');
      assert.equal(typeof r.onFull, 'boolean');
    }),
    { numRuns: RUNS },
  );
});

// the wiring in main.js: the overlay's options go through windowOptions, the stats window stays a normal window,
// and a rebuild never happens during a focus session
test('main.js: only the overlay can be a panel, and it is never rebuilt during a session', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', '..', 'desktop', 'main.js'), 'utf8');
  assert.equal((main.match(/new BrowserWindow\(\s*overlayKind\.windowOptions\(/g) || []).length, 1);
  const stats = main.slice(main.indexOf('statsWin = new BrowserWindow('), main.indexOf('statsWin.loadFile('));
  assert.ok(stats.length > 0 && !/panel|windowOptions/.test(stats), 'the stats window stays normal');
  assert.ok(!/^\s*type:\s*'panel'/m.test(main), "only overlaykind.js adds type: 'panel'");
  const rebuild = main.slice(main.indexOf('function rebuildOverlay('), main.indexOf('function panelAtLaunch('));
  assert.ok(/state\.focusing \|\| state\.locked\) return/.test(rebuild), 'rebuildOverlay waits for the session to end');
  assert.ok(
    /function scheduleRebuild\(\) \{\n\s*if \(rebuildTimer \|\| state\.focusing \|\| state\.locked\) return;/.test(main),
    'scheduleRebuild too',
  );
  assert.ok(/createWindow\(\{ panel: panelAtLaunch\(\) \}\)/.test(main), 'the launch picks the kind from the saved settings');
});
