const test = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');
const { load, RUNS, mem } = require('./_env.js');
const SW = load('util', 'store');
const Store = SW.Store;
const KEY = 'sparkwire-companion-v1';

const fresh = (saved) => {
  mem.clear();
  if (saved !== undefined) localStorage.setItem(KEY, typeof saved === 'string' ? saved : JSON.stringify(saved));
  return Store.load();
};
const code = (obj) => 'SWC1.' + Buffer.from(JSON.stringify(obj), 'utf8').toString('base64');

test('load: defaults on first run, and after a corrupt save', () => {
  for (const saved of [undefined, '{not json', 'null', '42', '"text"', '[]']) {
    const d = fresh(saved);
    assert.equal(d.name, 'Gloo');
    assert.ok(Array.isArray(d.tasks));
    assert.equal(d.settings.guard, true);
    assert.equal(d.focus.preset, 25);
  }
});

test('load: keeps what the user saved and runs the one-time migrations', () => {
  const d = fresh({ name: 'Goo', settings: { sound: false, guard: false }, routine: { morning: ['Drink a glass of water', 'Check today’s tasks', 'Stretch for a minute'] } });
  assert.equal(d.name, 'Gloo');
  assert.equal(d.settings.sound, false);
  assert.equal(d.settings.guard, true); // turned on once for everyone
  assert.deepEqual(d.routine.morning, []);
  assert.equal(d.settings.chatty, 2); // new settings come from the defaults
  const again = fresh({ name: 'Blob', settings: { guard: false, focusOnlyV1: true, simpleV1: true }, wear: { hat: 'bow' } });
  assert.equal(again.name, 'Blob');
  assert.equal(again.settings.guard, false);
  assert.equal(again.wear.hat, 'bow');
});

test('load → save → load round-trips any profile edits', () => {
  fc.assert(
    fc.property(fc.string(), fc.boolean(), fc.integer({ min: 0, max: 600 }), fc.array(fc.string(), { maxLength: 5 }), (name, sound, goal, tasks) => {
      fresh();
      Object.assign(Store.data, { name });
      Store.data.settings.sound = sound;
      Store.data.focus.dailyGoal = goal;
      Store.data.tasks = tasks.map((text) => ({ text }));
      Store.save(true);
      const d = Store.load();
      return d.name === (name === 'Goo' ? 'Gloo' : name) && d.settings.sound === sound && d.focus.dailyGoal === goal && d.tasks.length === tasks.length;
    }),
    { numRuns: RUNS },
  );
});

test('save waits 300 ms and writes once', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  fresh();
  Store.data.name = 'Later';
  Store.save();
  Store.save();
  assert.equal(JSON.parse(localStorage.getItem(KEY) || 'null'), null);
  t.mock.timers.tick(300);
  assert.equal(JSON.parse(localStorage.getItem(KEY)).name, 'Later');
});

test('save survives storage that is full or blocked', () => {
  fresh();
  const real = localStorage.setItem;
  localStorage.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  try {
    assert.doesNotThrow(() => Store.save(true));
  } finally {
    localStorage.setItem = real;
  }
});

test('reset wipes back to defaults', () => {
  fresh({ name: 'Blob' });
  assert.equal(Store.reset().name, 'Gloo');
  assert.equal(JSON.parse(localStorage.getItem(KEY)).name, 'Gloo');
});

test('companion code: export → import round-trips any name, including emoji', () => {
  fc.assert(
    fc.property(fc.string({ unit: 'grapheme' }), fc.array(fc.string({ unit: 'grapheme' }), { maxLength: 4 }), (name, tasks) => {
      fresh();
      Store.data.name = name;
      Store.data.tasks = tasks.map((text) => ({ text }));
      const c = Store.exportCode();
      fresh();
      const d = Store.importCode('  ' + c + '\n');
      return d.name === name && d.tasks.map((t) => t.text).join('\u0000') === tasks.join('\u0000');
    }),
    { numRuns: RUNS },
  );
  assert.throws(() => Store.importCode('hello'), /doesn’t look like/);
  assert.throws(() => Store.importCode(code({ character: 'cat' })), /different companion/);
});

// Bug (security): merge() copied every key from a pasted companion code, "__proto__" included. JSON.parse makes
// "__proto__" an own key, so a crafted code reached Object.prototype and changed every object in the app.
test('regression: a companion code cannot pollute Object.prototype', () => {
  fresh();
  const evil = 'SWC1.' + Buffer.from('{"character":"goo","__proto__":{"polluted":"yes"},"settings":{"__proto__":{"isAdmin":true},"constructor":{"prototype":{"bad":1}}}}').toString('base64');
  Store.importCode(evil);
  assert.equal({}.polluted, undefined);
  assert.equal({}.isAdmin, undefined);
  assert.equal({}.bad, undefined);
  localStorage.setItem(KEY, '{"__proto__":{"polluted2":1}}');
  Store.load();
  assert.equal({}.polluted2, undefined);
});

// Bug: a save or companion code with the wrong type in a core field ("tasks": null, "focus": "x", "stats": 5) replaced
// the default and was saved, so Gloo threw on every start (tasks.push / focus.history of null) and could not recover.
test('regression: wrong-typed fields in a save or code fall back to the defaults', () => {
  const d = fresh({ tasks: null, focus: 'x', stats: 5, settings: [], unlocked: { hat: 'bow' }, collection: {} });
  assert.ok(Array.isArray(d.tasks));
  assert.ok(Array.isArray(d.focus.history));
  assert.equal(d.stats.level, 1);
  assert.equal(d.settings.sound, true);
  assert.deepEqual(d.unlocked.hat, ['bow']);
  assert.ok(Array.isArray(d.collection));
  const imported = Store.importCode(code({ character: 'goo', name: 'Pip', tasks: 'nope', focus: { history: null, preset: 50 } }));
  assert.equal(imported.name, 'Pip');
  assert.ok(Array.isArray(imported.tasks));
  assert.ok(Array.isArray(imported.focus.history));
  assert.equal(imported.focus.preset, 50);
  // null still clears an optional field that has no object default
  assert.equal(fresh({ wear: { hat: null } }).wear.hat, null);
  // property: whatever shape a save has, the profile keeps its core structure
  fc.assert(
    fc.property(fc.dictionary(fc.constantFrom('tasks', 'focus', 'stats', 'settings', 'routine', 'unlocked', 'collection', 'room', 'name'), fc.jsonValue()), (saved) => {
      const p = fresh(saved);
      return Array.isArray(p.tasks) && Array.isArray(p.collection) && Array.isArray(p.focus.history) && typeof p.stats === 'object' && typeof p.settings === 'object' && Array.isArray(p.unlocked.hat);
    }),
    { numRuns: RUNS },
  );
});

test('compact link: export → import carries tasks, plan, goals and history, without duplicates', async () => {
  fresh();
  const d = Store.data;
  d.name = 'Pip';
  d.tasks = [{ text: 'Essay', due: 123 }, { text: 'Done one', done: true }];
  d.plan = { goal: 'Essay', kind: 'writing', noun: 'paper', min: 45, steps: [{ t: 'a', done: true }, { t: 'b' }] };
  d.focus.dailyGoal = 90;
  const t0 = Date.UTC(2026, 10, 1, 10);
  d.focus.history = Array.from({ length: 30 }, (_, i) => ({ at: t0 + i * 36e5, min: 25, done: i % 2 === 0, goal: i % 3 ? 'Essay' : '', rating: i % 4 ? 'great' : undefined }));
  const link = await Store.exportCompact();
  assert.match(link, /^SWZ1\.[zr][A-Za-z0-9_-]+$/);
  fresh();
  const r = await Store.importCompact(link);
  assert.deepEqual(r, { name: 'Pip', sessions: 30, tasks: 1 });
  const p = Store.data;
  assert.equal(p.tasks.length, 1);
  assert.equal(p.tasks[0].due, 123);
  assert.equal(p.plan.steps[0].done, true);
  assert.equal(p.focus.dailyGoal, 90);
  assert.equal(p.focus.history.length, 30);
  assert.equal(p.focus.history[1].goal, 'Essay');
  assert.equal(p.focus.history[1].rating, 'great');
  await Store.importCompact(link); // again: nothing doubles
  assert.equal(Store.data.focus.history.length, 30);
  assert.equal(Store.data.tasks.length, 1);
});

test('compact link: maxLen trims history until it fits', async () => {
  fresh();
  const t0 = Date.UTC(2026, 0, 1);
  Store.data.focus.history = Array.from({ length: 60 }, (_, i) => ({ at: t0 + i * 7e6, min: 25 + (i % 7), done: true, goal: 'Goal number ' + i }));
  const full = await Store.exportCompact();
  const small = await Store.exportCompact(Math.floor(full.length / 2));
  assert.ok(small.length < full.length);
  assert.ok(small.length <= Math.floor(full.length / 2) || !(await Store.exportCompact(1)).includes('Goal'));
  await assert.rejects(Store.importCompact('SWC1.abc'), /isn’t from Gloo/);
});

// Bug: importCompact trusted the link's shape. A link without "focus" or "h" (cut off when copied, or hand-made)
// threw half-way, after it had already merged history and tasks into memory, leaving a half-imported profile.
test('regression: a partial compact link imports what it has and does not throw', async () => {
  const b64 = (o) => 'SWZ1.r' + Buffer.from(JSON.stringify(o)).toString('base64url');
  fresh();
  const r = await Store.importCompact(b64({ character: 'goo', name: 'Pip', tasks: [{ text: 'Read' }] }));
  assert.deepEqual(r, { name: 'Pip', sessions: 0, tasks: 1 });
  assert.equal(Store.data.focus.preset, 25);
  fresh();
  await Store.importCompact(b64({ character: 'goo', h: {}, focus: null, tasks: 'x' }));
  assert.equal(Store.data.tasks.length, 0);
  await assert.rejects(Store.importCompact(b64({ character: 'cat' })), /different companion/);
});
