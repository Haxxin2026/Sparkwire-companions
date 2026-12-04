const test = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');
const { load, RUNS } = require('./_env.js');
const SW = load('util', 'store', 'progression');
const P = SW.Prog;
const profile = () => SW.Store.defaults();

test('need() grows with every level and starts at 0', () => {
  assert.equal(P.need(1), 0);
  for (let n = 1; n < 12; n++) assert.ok(P.need(n + 1) > P.need(n));
});

test('gain keeps level and xp consistent, and never unlocks twice', () => {
  fc.assert(
    fc.property(fc.array(fc.oneof(fc.constantFrom('feed', 'play', 'task', 'find', 'greet', 'focusMin', 'nope'), fc.integer({ min: 0, max: 400 })), { maxLength: 80 }), (events) => {
      const d = profile();
      for (const e of events) typeof e === 'number' ? P.gain(d, 'focus', e) : P.gain(d, e);
      const L = d.stats.level;
      const levelOk = L >= 1 && L <= 10 && d.stats.xp >= P.need(L) && (L === 10 || d.stats.xp < P.need(L + 1));
      const noDupes = Object.values(d.unlocked).every((list) => new Set(list).size === list.length);
      const info = P.levelInfo(d);
      return levelOk && noDupes && info.cur >= 0 && (info.max || info.cur < info.span) && d.stats.bond === d.stats.xp;
    }),
    { numRuns: RUNS },
  );
});

test('levelling up unlocks the catalog items for that level and reports them', () => {
  const d = profile();
  const fresh = P.gain(d, 'focus', P.need(3));
  assert.equal(d.stats.level, 3);
  assert.equal(fresh.levelUp, 3);
  const ids = fresh.map((f) => f[1]);
  for (const want of ['leaf', 'party', 'berry', 'mint', 'peach', 'cactus', 'stripe', 'ratlab', 'scarf']) assert.ok(ids.includes(want), want);
  assert.deepEqual(P.gain(d, 'pet'), []);
  const top = profile();
  P.gain(top, 'focus', 1e9);
  assert.equal(top.stats.level, 10);
  assert.equal(P.levelInfo(top).max, true);
  assert.equal(P.levelInfo(top).name, 'Soul jellies');
});

test('petting gives at most ~40 xp an hour', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 3, 10) });
  P.petBudget = { hour: -1, n: 0 };
  const d = profile();
  for (let i = 0; i < 100; i++) P.gain(d, 'pet');
  assert.equal(d.stats.xp, 40);
  t.mock.timers.tick(36e5);
  P.gain(d, 'pet');
  assert.equal(d.stats.xp, 42);
});

test('focus milestones unlock the headphones after 1 session and Midnight after 5', () => {
  const d = profile();
  assert.deepEqual(P.focusMilestones(d), []);
  d.focus.history.push({ done: false }, { done: true });
  assert.deepEqual(P.focusMilestones(d), [['hat', 'headphones', 'Study headphones']]);
  for (let i = 0; i < 4; i++) d.focus.history.push({ done: true });
  assert.deepEqual(P.focusMilestones(d), [['tint', 'midnight', 'Midnight']]);
  assert.deepEqual(P.focusMilestones(d), []);
});

test('findTrinket finds every trinket once before repeating', () => {
  const d = profile();
  const got = [];
  for (let i = 0; i < P.TRINKETS.length; i++) got.push(P.findTrinket(d)[0]);
  assert.equal(new Set(got).size, P.TRINKETS.length);
  assert.ok(P.trinket(P.findTrinket(d)[0]));
  assert.equal(d.collection.length, P.TRINKETS.length);
  assert.equal(P.trinket('nope'), undefined);
});
