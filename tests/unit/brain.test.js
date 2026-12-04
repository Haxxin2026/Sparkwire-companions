/* Gloo's behaviour engine (core/brain.js), driven with a stand-in body and host so no canvas or window is needed. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');
const { load, fakeStore, RUNS } = require('./_env.js');
const SW = load('util', 'store', 'progression');
SW.Analytics = { tracked: [], track(e) { this.tracked.push(e); } };
SW.FOODS = { cookie: 'Star cookie' };
load('brain');

// the body: records what the brain asks of it
function mockGoo() {
  const g = { x: 500, y: 500, r: 60, top: 440, ground: 560, face: 1, onGround: true, held: false, walkTarget: null, leanV: 0, sqV: 0, prop: null, calls: [] };
  for (const f of ['setExpr', 'pose', 'hop', 'emit', 'impulse', 'zing', 'sparkleRing'])
    g[f] = (...a) => g.calls.push([f, ...a]);
  g.walkTo = (x) => {
    g.calls.push(['walkTo', x]);
    g.walkTarget = x;
  };
  return g;
}
function mockHost(over) {
  const h = {
    said: [],
    sounds: [],
    platform: 'desktop',
    cur: null,
    say(t, ms) {
      h.said.push(t);
    },
    sound(n) {
      h.sounds.push(n);
    },
    bounds: () => ({ left: 0, right: 1400 }),
    cursor: () => h.cur,
    event() {},
  };
  return Object.assign(h, over);
}
function make(settings, host) {
  const data = SW.Store.defaults();
  Object.assign(data.settings, settings);
  const goo = mockGoo(),
    h = host || mockHost();
  return { b: new SW.Brain(goo, fakeStore(data), h), goo, host: h, data };
}

test('every line fills its {placeholders}', () => {
  const vars = { name: 'Gloo', food: 'cake', min: 25, task: 'Read', time: '7:00', thing: 'sock', lvl: 3, item: 'Bow' };
  const { b } = make();
  for (const key of Object.keys(SW.LINES)) for (let i = 0; i < 20; i++) assert.doesNotMatch(b.line(key, vars), /[{}]/, key);
  assert.equal(b.line('no such key'), 'no such key');
  assert.equal(b.line('hello', {}).includes('undefined'), false);
});

test('quiet mode silences chatter but never reminders, finds or answers', () => {
  const { b, host } = make({ quiet: true });
  b.say('idle');
  b.say('poke');
  b.sound('boing');
  assert.deepEqual(host.said, []);
  assert.deepEqual(host.sounds, []);
  for (const k of ['remind', 'wake', 'bed', 'focusDone', 'help', 'unknown']) b.say(k, { task: 'x', time: '7', min: 1 });
  b.say('idle', null, 1000, true);
  b.sound('chime');
  assert.equal(host.said.length, 7);
  assert.deepEqual(host.sounds, ['chime']);
});

test('mood and energy stay between 0 and 1 whatever happens', () => {
  const action = fc.oneof(
    fc.record({ k: fc.constant('update'), dt: fc.double({ min: 0, max: 0.05, noNaN: true }), cur: fc.option(fc.record({ x: fc.integer({ min: 0, max: 1400 }), y: fc.integer({ min: 0, max: 900 }), age: fc.double({ min: 0, max: 3, noNaN: true }), speed: fc.integer({ min: 0, max: 3000 }) })) }),
    fc.constantFrom('poke', 'play', 'grab', 'sleepNow', 'celebrate', 'taskDone', 'breakEnd', 'bedRoutine', 'wakeRoutine').map((k) => ({ k })),
    fc.record({ k: fc.constant('pet'), n: fc.integer({ min: 0, max: 900 }) }),
    fc.record({ k: fc.constant('feed'), item: fc.constantFrom('cookie', 'mystery') }),
    fc.record({ k: fc.constant('chat'), key: fc.constantFrom('hello', 'howareyou', 'dance', 'trick', 'sleep', 'wake', 'feed', 'love', 'comfort', 'joke', 'thanks', 'help', 'unknown') }),
    fc.record({ k: fc.constant('drop'), vx: fc.integer({ min: -2000, max: 2000 }), vy: fc.integer({ min: -2000, max: 2000 }) }),
    fc.record({ k: fc.constant('focus'), on: fc.boolean(), done: fc.boolean() }),
  );
  fc.assert(
    fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), fc.array(action, { maxLength: 60 }), (mood, energy, acts) => {
      const { b, host, data } = make();
      data.stats.mood = mood;
      data.stats.energy = energy;
      for (const a of acts) {
        if (a.k === 'update') {
          host.cur = a.cur;
          for (let i = 0; i < 20; i++) b.update(a.dt);
        } else if (a.k === 'pet') b.pet(a.n);
        else if (a.k === 'feed') b.feed(a.item);
        else if (a.k === 'chat') b.chat(a.key);
        else if (a.k === 'drop') b.drop(a.vx, a.vy);
        else if (a.k === 'focus') a.on ? b.focusStart(25) : b.focusEnd(a.done, 25, true);
        else b[a.k]();
      }
      const s = data.stats;
      return s.mood >= 0 && s.mood <= 1 && s.energy >= 0 && s.energy <= 1 && typeof b.act === 'string';
    }),
    { numRuns: RUNS },
  );
});

test('while studying, Gloo sits at the desk until the session ends', () => {
  const { b, goo } = make();
  b.focusStart(25);
  assert.equal(b.act, 'study');
  assert.equal(goo.desk, true);
  b.actT = 1e5;
  b.update(0.016);
  assert.equal(b.act, 'study');
  b.focusEnd(false, 25);
  assert.equal(b.studying, false);
  assert.equal(b.act, 'idle');
});

test('a finished session celebrates and announces new unlocks', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { b, host, data } = make();
  data.focus.history.push({ done: true });
  b.focusStart(25);
  b.focusEnd(true, 25);
  assert.equal(b.act, 'celebrate');
  t.mock.timers.tick(4800);
  assert.match(host.said.at(-1), /New unlock: Study headphones/);
});

test('a sleepy Gloo wakes up when touched, and by itself when rested', () => {
  const { b, host } = make();
  b.sleepNow();
  assert.equal(b.act, 'sleep');
  b.poke();
  assert.equal(b.act, 'idle');
  b.sleepNow();
  b.d.stats.energy = 1;
  b.actT = 21;
  b.update(0.01);
  assert.equal(b.act, 'idle');
  assert.ok(host.said.length >= 2);
});

test('choose follows the weights: holdStill keeps Gloo near, and never picks a switched-off action', () => {
  const { b } = make({}, mockHost({ holdStill: () => true }));
  for (let i = 0; i < 50; i++) {
    b.choose();
    assert.ok(['idle', 'loaf'].includes(b.act));
  }
  const free = make();
  const real = Math.random;
  Math.random = () => 0; // the edge that used to pick a 0-weight action
  try {
    free.b.choose();
    assert.equal(free.b.act, 'idle');
  } finally {
    Math.random = real;
  }
  for (let i = 0; i < 200; i++) {
    free.b.choose();
    assert.ok(!['trick', 'explore', 'chase'].includes(free.b.act), free.b.act);
    if (free.b.act === 'wander') assert.ok(free.b.data.x >= 40 && free.b.data.x <= 1360);
  }
});

test('a thrown Gloo gets dizzy on a hard landing', () => {
  const { b, goo } = make();
  b.drop(1500, 0);
  assert.equal(b.data.thrown, 1);
  goo.onLand(1000);
  assert.equal(b.act, 'dizzy');
  b.drop(10, 10);
  goo.onLand(1000);
  assert.equal(b.act, 'idle');
});

test('explore can find a trinket, at most three a day', () => {
  const real = Math.random;
  Math.random = () => 0.1;
  try {
    const { b, data } = make();
    for (let i = 0; i < 6; i++) {
      b.set('explore', 8, { x: 500, sniffed: false });
      b.goo.walkTarget = null;
      for (let j = 0; j < 200 && !b.data.done; j++) b.update(0.05);
    }
    assert.equal(data.collection.length, 3);
  } finally {
    Math.random = real;
  }
});

test('reminders and routines speak even in quiet mode', () => {
  const { b, host } = make({ quiet: true });
  b.sleepNow();
  b.remind({ text: 'Submit essay' });
  assert.equal(b.act, 'idle');
  assert.match(host.said.at(-1), /Submit essay/);
  b.wakeRoutine();
  b.bedRoutine();
  b.greet(7 * 36e5);
  b.greet(0);
  assert.ok(host.said.length >= 5);
});
