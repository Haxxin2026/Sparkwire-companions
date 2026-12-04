const test = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');
const { load, fakeStore, RUNS } = require('./_env.js');
const SW = load('util', 'focus');
const T0 = Date.UTC(2026, 11, 3, 15);
const MIN = 60000;

const make = () => new SW.Focus(fakeStore({ focus: { history: [] } }));
const clock = (t) => t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: T0 });

test('a full session: focus → complete → break → idle', (t) => {
  clock(t);
  const f = make(),
    ev = [];
  for (const e of ['start', 'complete', 'breakEnd']) f.on(e, (x) => ev.push([e, x]));
  f.start(25);
  assert.equal(f.mode, 'focus');
  assert.equal(f.brk, 5);
  assert.equal(f.left, 25 * 60);
  assert.equal(f.progress, 0);
  t.mock.timers.tick(10 * MIN);
  assert.ok(Math.abs(f.progress - 0.4) < 1e-9);
  t.mock.timers.tick(15 * MIN);
  f.tick();
  assert.equal(f.mode, 'break');
  assert.deepEqual(f.store.data.focus.history, [{ at: T0, min: 25, done: true }]);
  t.mock.timers.tick(5 * MIN);
  f.tick();
  assert.equal(f.mode, 'idle');
  assert.deepEqual(ev, [['start', 25], ['complete', 25], ['breakEnd', undefined]]);
  assert.equal(f.store.data.focus.live, null);
});

test('start clamps minutes and picks a longer break for long sessions', () => {
  const f = make();
  f.start(500);
  assert.equal(f.total, 180 * 60);
  assert.equal(f.brk, 10);
  f.start(0);
  assert.equal(f.total, 25 * 60);
  f.start(-3, 0);
  assert.equal(f.total, 60);
  assert.equal(f.brk, 0);
});

test('pause freezes the time left; resume carries on; stop records whole minutes', (t) => {
  clock(t);
  const f = make();
  f.start(30, null, 'Essay');
  t.mock.timers.tick(12.5 * MIN);
  f.pause();
  assert.equal(f.mode, 'paused');
  t.mock.timers.tick(60 * MIN);
  assert.equal(f.left, 17.5 * 60);
  assert.equal(f.running, false);
  f.resume();
  assert.equal(f.mode, 'focus');
  t.mock.timers.tick(2 * MIN);
  f.stop('quit');
  assert.deepEqual(f.store.data.focus.history, [{ at: T0, min: 14, done: false, left: 'quit' }]);
  f.stop(); // already idle: nothing more
  assert.equal(f.store.data.focus.history.length, 1);
});

test('stopping in the first minute, or during a break, records nothing', (t) => {
  clock(t);
  const f = make();
  f.start(25);
  t.mock.timers.tick(59 * 1000);
  f.stop();
  f.startBreak(5);
  f.pause();
  f.stop();
  assert.equal(f.store.data.focus.history.length, 0);
  f.startBreak();
  assert.equal(f.total, 5 * 60);
  f.skipBreak();
  assert.equal(f.mode, 'idle');
});

test('finish records at least one minute and the plan details from meta()', (t) => {
  clock(t);
  const f = make();
  f.meta = () => ({ goal: 'Essay' });
  f.start(25);
  t.mock.timers.tick(10 * 1000);
  assert.equal(f.finish(), 1);
  assert.deepEqual(f.store.data.focus.history[0], { at: T0, min: 1, done: true, goal: 'Essay' });
});

test('history keeps the newest 500 sessions', () => {
  const f = make();
  for (let i = 0; i < 520; i++) f.record(1, true, { i });
  assert.equal(f.store.data.focus.history.length, 500);
  assert.equal(f.store.data.focus.history[0].i, 20);
});

test('recover: a crash mid-session resumes, counts or stays paused', (t) => {
  clock(t);
  const store = fakeStore({ focus: { history: [] } });
  const a = new SW.Focus(store);
  a.start(25, null, 'Essay');
  t.mock.timers.tick(10 * MIN);
  a.heartbeat();
  // the app restarts 5 minutes later: 10 left
  t.mock.timers.tick(5 * MIN);
  const b = new SW.Focus(store);
  assert.deepEqual(b.recover(), { kind: 'resumed', leftMin: 10, awayMin: 5 });
  assert.equal(b.label, 'Essay');
  // it closes again and only comes back after the end: the part before closing counts
  t.mock.timers.tick(MIN);
  b.persist();
  t.mock.timers.tick(60 * MIN);
  const c = new SW.Focus(store);
  assert.deepEqual(c.recover(), { kind: 'ended', mins: 16 });
  assert.deepEqual(store.data.focus.history, [{ at: T0, min: 16, done: false, left: 'closed' }]);
  assert.equal(store.data.focus.live, null);
  // paused stays paused
  c.start(20);
  t.mock.timers.tick(5 * MIN);
  c.pause();
  const p = new SW.Focus(store);
  assert.deepEqual(p.recover(), { kind: 'paused', leftMin: 15 });
  p.resume();
  assert.equal(p.mode, 'focus');
  // nothing saved: nothing to recover
  assert.equal(make().recover(), null);
});

test('recover never counts more than the session length or a negative time', (t) => {
  clock(t);
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 180 }), fc.integer({ min: 0, max: 400 }), fc.integer({ min: 0, max: 400 }), (min, beatAt, backAt) => {
      const store = fakeStore({ focus: { history: [] } });
      const now0 = Date.now();
      const a = new SW.Focus(store);
      a.start(min);
      store.data.focus.live.seen = now0 + Math.min(beatAt, min) * MIN;
      const b = new SW.Focus(store);
      const r = b.recover(now0 + Math.max(beatAt, backAt) * MIN);
      const h = store.data.focus.history;
      if (r.kind === 'resumed') return r.leftMin >= 1 && r.leftMin <= min && h.length === 0;
      return r.kind === 'ended' && r.mins >= 0 && r.mins <= min && h.every((x) => x.min >= 1 && x.min <= min);
    }),
    { numRuns: RUNS },
  );
});

test('a break that was running when the app closed resumes or ends', (t) => {
  clock(t);
  const store = fakeStore({ focus: { history: [] } });
  const a = new SW.Focus(store);
  a.startBreak(5);
  assert.equal(new SW.Focus(store).recover(), null);
  t.mock.timers.tick(10 * MIN);
  const b = new SW.Focus(store);
  b.recover();
  assert.equal(b.mode, 'idle');
});

test('minutesOn, weekMinutes and sessionsDone add up the history', (t) => {
  clock(t);
  const f = make();
  const h = f.store.data.focus.history;
  h.push({ at: Date.now(), min: 25, done: true }, { at: Date.now() - 864e5, min: 30, done: false }, { at: Date.now() - 10 * 864e5, min: 99, done: true });
  assert.equal(f.minutesOn(0), 25);
  assert.equal(f.minutesOn(1), 30);
  assert.equal(f.weekMinutes(), 55);
  assert.equal(f.sessionsDone(), 2);
});

test('heartbeat saves at most every 20 s, and only while a session runs', (t) => {
  clock(t);
  const f = make();
  f.heartbeat();
  assert.equal(f.store.saves, 0);
  f.start(25);
  const s = f.store.saves;
  f.heartbeat();
  f.heartbeat();
  assert.equal(f.store.saves, s + 1);
  t.mock.timers.tick(20000);
  f.heartbeat();
  assert.equal(f.store.saves, s + 2);
});
