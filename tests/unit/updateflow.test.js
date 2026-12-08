/* Regression: "when making gloo update autoclose it so you can update the application".
   After "Update now", Gloo has to close itself at the right moment (desktop/updateflow.js): save first, then quit in
   the way each update path needs, never in the middle of a focus session without saying so, and never on its own. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const F = require('../../desktop/updateflow.js');
const { newer } = (() => {
  // updater.js needs 'electron'; newer() doesn't, so a tiny stand-in is enough to load it
  const Module = require('module'),
    load = Module._load;
  Module._load = function (req, ...rest) {
    return req === 'electron' ? { app: {}, net: {}, shell: {} } : load.call(this, req, ...rest);
  };
  try {
    return require('../../desktop/updater.js');
  } finally {
    Module._load = load;
  }
})();

// a hand-driven clock, so the tests never sleep
function clock() {
  let now = 0,
    id = 0;
  const due = new Map();
  return {
    setTimeout: (fn, ms) => (due.set(++id, { fn, at: now + ms }), id),
    clearTimeout: (i) => due.delete(i),
    tick(ms) {
      const until = now + ms;
      for (;;) {
        const next = [...due].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > until) break;
        due.delete(next[0]);
        now = next[1].at;
        next[1].fn();
      }
      now = until;
    },
  };
}

// the app around the flow: records every step in order; the fake page answers 'update-quit' by saving
function rig(o = {}) {
  const c = clock(),
    log = [];
  const a = {
    focusing: !!o.focusing,
    locked: !!o.locked,
    pageAnswers: o.pageAnswers !== false,
    log,
    c,
  };
  a.flow = F.create({
    setTimeout: c.setTimeout,
    clearTimeout: c.clearTimeout,
    send: (ch, data) => {
      log.push(['send', ch, data]);
      if (ch === 'cmd' && data.a === 'update-quit' && a.pageAnswers) {
        log.push(['page-saved']); // store.save(true): localStorage + gloo-state.json copy + session record
        c.setTimeout(() => a.flow.saved(), 30);
      }
    },
    isFocusing: () => a.focusing,
    isLocked: () => a.locked,
    setQuitting: () => log.push(['quitting']),
    flushState: () => log.push(['flushState']),
    quitAndInstall: () => log.push(['quitAndInstall']),
    relaunch: (p) => log.push(['relaunch', p]),
    launchInstaller: (exe) => log.push(['launchInstaller', exe]),
    quit: () => log.push(['quit']),
    exit: () => log.push(['exit']),
    markPending: (r) => log.push(['markPending', r.dmg]),
  });
  a.steps = () => log.map((l) => (l[0] === 'send' ? l[1] + ':' + (l[2].a || Object.keys(l[2])[0]) : l[0]));
  return a;
}
const QUITS = ['quit', 'quitAndInstall', 'exit'];
const firstQuit = (s) => s.findIndex((x) => QUITS.includes(x));

test('nothing quits until install() hands over a result (the user tapped "Update now")', () => {
  const a = rig();
  a.c.tick(60 * 60e3);
  assert.deepEqual(a.log, []);
  assert.equal(a.flow.finish(null), 'busy');
  a.c.tick(60e3);
  assert.equal(firstQuit(a.steps()), -1);
});

test('Squirrel.Mac: the page saves, gloo-state.json is flushed, then quitAndInstall', () => {
  const a = rig();
  assert.equal(a.flow.finish({ squirrel: true }), 'closing');
  assert.equal(firstQuit(a.steps()), -1, 'waits for the page to save');
  a.c.tick(100);
  const s = a.steps();
  assert.deepEqual(s, ['update-status:closing', 'quitting', 'cmd:update-quit', 'page-saved', 'flushState', 'quitAndInstall']);
});

test('a page that never answers still gets saved-then-quit after a short wait', () => {
  const a = rig({ pageAnswers: false });
  a.flow.finish({ squirrel: true });
  a.c.tick(F.SAVE_WAIT - 1);
  assert.equal(firstQuit(a.steps()), -1);
  a.c.tick(1);
  const s = a.steps();
  assert.ok(s.indexOf('flushState') >= 0 && s.indexOf('flushState') < s.indexOf('quitAndInstall'), s.join());
});

test('if something keeps Gloo from quitting, it exits after the watchdog (never stuck half-updated)', () => {
  const a = rig();
  a.flow.finish({ squirrel: true });
  a.c.tick(100);
  assert.ok(!a.steps().includes('exit'));
  a.c.tick(F.WATCHDOG);
  assert.ok(a.steps().includes('exit'));
});

test('copied in place: relaunch the new copy, then a normal quit (will-quit cleanup runs)', () => {
  const a = rig();
  a.flow.finish({ relaunch: true, execPath: '/Applications/Gloo.app/Contents/MacOS/Gloo' });
  a.c.tick(100);
  const s = a.steps();
  assert.deepEqual(s.slice(-3), ['flushState', 'relaunch', 'quit']);
  assert.equal(a.log.find((l) => l[0] === 'relaunch')[1], '/Applications/Gloo.app/Contents/MacOS/Gloo');
});

test('Windows: save, start the detached installer helper, then quit', () => {
  const a = rig();
  a.flow.finish({ quit: true, installer: 'C:\\Users\\a\\updates\\Gloo-win-x64.exe' });
  a.c.tick(100);
  const s = a.steps();
  assert.ok(s.indexOf('page-saved') < s.indexOf('launchInstaller'), s.join());
  assert.ok(s.indexOf('flushState') < s.indexOf('launchInstaller'), s.join());
  assert.equal(s.indexOf('launchInstaller') + 1, s.indexOf('quit'), 'installer started right before the quit');
});

test('manual Mac fallback: card first (explains Gloo will close), then save and quit a few seconds later', () => {
  const a = rig();
  assert.equal(a.flow.finish({ opened: true, dmg: '/x/updates/Gloo.dmg' }), 'manual');
  const card = a.log.find((l) => l[1] === 'update-status');
  assert.equal(card[2].opened, true);
  assert.ok(card[2].closeIn >= 3000);
  assert.ok(a.steps().indexOf('markPending') < a.steps().indexOf('update-status:opened'), 'the old copy is guarded before the card');
  a.c.tick(F.MANUAL_CLOSE - 1);
  assert.equal(firstQuit(a.steps()), -1, 'time to read the card');
  a.c.tick(200);
  const s = a.steps();
  assert.deepEqual(s.slice(-4), ['cmd:update-quit', 'page-saved', 'flushState', 'quit']);
  assert.ok(!s.includes('quitAndInstall') && !s.includes('relaunch'));
});

test('never quits in the middle of a focus session: it waits, says so, and goes on when the session ends', () => {
  for (const r of [{ squirrel: true }, { relaunch: true }, { quit: true, installer: 'x.exe' }, { opened: true }]) {
    const a = rig({ focusing: true, locked: true });
    assert.equal(a.flow.finish(r), 'waiting');
    a.c.tick(60 * 60e3);
    assert.equal(firstQuit(a.steps()), -1, JSON.stringify(r));
    const w = a.log.find((l) => l[1] === 'update-status');
    assert.deepEqual(w[2], { waiting: true, locked: true }, 'the card says it waits for the strict session');
    a.focusing = a.locked = false;
    a.flow.sessionChanged();
    a.c.tick(F.MANUAL_CLOSE + 1000);
    assert.ok(firstQuit(a.steps()) > 0, JSON.stringify(r));
  }
});

test('a session started while the "Almost done" card was up: no quit until it ends', () => {
  const a = rig();
  a.flow.finish({ opened: true });
  a.c.tick(1000);
  a.focusing = true;
  a.c.tick(F.MANUAL_CLOSE);
  assert.equal(firstQuit(a.steps()), -1);
  assert.ok(a.log.some((l) => l[1] === 'update-status' && l[2].waiting));
  a.focusing = false;
  a.flow.sessionChanged();
  a.c.tick(F.MANUAL_CLOSE + 1000);
  assert.ok(a.steps().includes('quit'));
});

test('quits once, even if finish/retry/sessionChanged come again', () => {
  const a = rig();
  a.flow.finish({ squirrel: true });
  a.flow.finish({ squirrel: true });
  a.flow.retry();
  a.flow.sessionChanged();
  a.c.tick(F.WATCHDOG - 500);
  assert.equal(a.steps().filter((x) => x === 'quitAndInstall').length, 1);
  assert.equal(a.steps().filter((x) => x === 'cmd:update-quit').length, 1);
});

test('the old copy opened mid manual update is held back; the new one cleans up; stale marks are ignored', () => {
  const now = 1e12;
  assert.equal(F.pendingAtStart({ version: '0.13.0', at: now - 60e3 }, '0.12.0', now, newer), 'finish');
  assert.equal(F.pendingAtStart({ version: '0.13.0', at: now - 60e3 }, '0.13.0', now, newer), 'clean');
  assert.equal(F.pendingAtStart({ version: '0.13.0', at: now - 60e3 }, '0.14.0', now, newer), 'clean');
  assert.equal(F.pendingAtStart({ version: '0.13.0', at: now - F.PENDING_FOR - 1 }, '0.12.0', now, newer), 'stale');
  assert.equal(F.pendingAtStart({ version: '0.13.0', at: now + 60e3 }, '0.12.0', now, newer), 'stale');
  assert.equal(F.pendingAtStart(null, '0.12.0', now, newer), 'stale');
  assert.equal(F.pendingAtStart({}, '0.12.0', now, newer), 'stale');
});

test('the page saves before telling the app it may close, and ends a session that just started', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../desktop/overlay.js'), 'utf8');
  const h = src.slice(src.indexOf("m.a === 'update-quit'"), src.indexOf('desk.updateSaved()') + 20);
  assert.ok(h.length > 40 && h.length < 800, 'handler found');
  assert.ok(h.indexOf('strictRelease()') < h.indexOf("focus.stop('update')"));
  assert.ok(h.indexOf("focus.stop('update')") < h.indexOf('store.save(true)'));
  assert.ok(h.indexOf('store.save(true)') < h.indexOf('desk.updateSaved()'));
});
