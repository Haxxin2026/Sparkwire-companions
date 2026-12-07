const test = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');
const { load, RUNS } = require('./_env.js');
const SW = load('util');

const num = fc.double({ min: -1e9, max: 1e9, noNaN: true });

test('clamp keeps any value inside [a, b]', () => {
  fc.assert(
    fc.property(num, num, num, (v, x, y) => {
      const a = Math.min(x, y),
        b = Math.max(x, y),
        r = SW.clamp(v, a, b);
      return r >= a && r <= b && (v < a || v > b || r === v);
    }),
    { numRuns: RUNS },
  );
});

test('lerp hits both ends and ease is a smooth 0..1 curve', () => {
  assert.equal(SW.lerp(3, 9, 0), 3);
  assert.equal(SW.lerp(3, 9, 1), 9);
  assert.equal(SW.ease(0), 0);
  assert.equal(SW.ease(1), 1);
  assert.equal(SW.ease(0.5), 0.5);
  fc.assert(
    fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (s, t) => {
      const [a, b] = s <= t ? [s, t] : [t, s];
      return SW.ease(a) <= SW.ease(b) && SW.ease(a) >= 0 && SW.ease(b) <= 1;
    }),
    { numRuns: RUNS },
  );
});

test('fmtMMSS shows m:ss and rounds partial seconds up', () => {
  assert.equal(SW.fmtMMSS(0), '0:00');
  assert.equal(SW.fmtMMSS(59.2), '1:00');
  assert.equal(SW.fmtMMSS(61), '1:01');
  assert.equal(SW.fmtMMSS(25 * 60), '25:00');
  assert.equal(SW.fmtMMSS(-5), '0:00');
  fc.assert(
    fc.property(fc.double({ min: 0, max: 1e6, noNaN: true }), (s) => {
      const out = SW.fmtMMSS(s);
      const m = /^(\d+):([0-5]\d)$/.exec(out);
      return !!m && +m[1] * 60 + +m[2] === Math.ceil(s);
    }),
    { numRuns: RUNS },
  );
});

test('dayKey is the same for any two times on one local day', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 }), (h, m) => {
      return SW.dayKey(new Date(2026, 11, 3, h, m).getTime()) === '2026-12-3';
    }),
    { numRuns: RUNS },
  );
  assert.notEqual(SW.dayKey(new Date(2026, 11, 3, 23, 59).getTime()), SW.dayKey(new Date(2026, 11, 4, 0, 0).getTime()));
});

test('fmtDay names today, tomorrow and yesterday', () => {
  const now = Date.now();
  assert.equal(SW.fmtDay(now), 'Today');
  assert.equal(SW.fmtDay(now + 864e5), 'Tomorrow');
  assert.equal(SW.fmtDay(now - 864e5), 'Yesterday');
  assert.match(SW.fmtDay(now + 5 * 864e5), /\d/);
});

test('esc leaves no raw HTML characters and decodes back to the input', () => {
  const unesc = (s) =>
    s.replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[e]);
  fc.assert(
    fc.property(fc.string({ unit: 'binary' }), (s) => {
      const e = SW.esc(s);
      return !/[<>"']/.test(e) && !/&(?!(amp|lt|gt|quot|#39);)/.test(e) && unesc(e) === s;
    }),
    { numRuns: RUNS },
  );
  assert.equal(SW.esc('<img src=x onerror="a()">'), '&lt;img src=x onerror=&quot;a()&quot;&gt;');
});

test('pick and rand stay in range', () => {
  fc.assert(
    fc.property(fc.array(fc.anything(), { minLength: 1 }), (arr) => arr.includes(SW.pick(arr))),
    { numRuns: RUNS },
  );
  for (let i = 0; i < 200; i++) {
    const r = SW.rand(2, 5);
    assert.ok(r >= 2 && r < 5);
  }
});

test('weighted only returns keys with weight > 0 when there are any', () => {
  const W = fc.dictionary(fc.constantFrom('a', 'b', 'c', 'd', 'e'), fc.oneof(fc.constant(0), fc.double({ min: 0, max: 10, noNaN: true })), {
    minKeys: 1,
  });
  fc.assert(
    fc.property(W, fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), (w, r) => {
      const real = Math.random;
      Math.random = () => r;
      try {
        const k = SW.weighted(w);
        const anyPos = Object.values(w).some((v) => v > 0);
        return k in w && (!anyPos || w[k] > 0);
      } finally {
        Math.random = real;
      }
    }),
    { numRuns: RUNS },
  );
});

// Bug: when Math.random() returned exactly 0, weighted() picked the first key even with weight 0.
// In Gloo's brain that could start an action its weights had switched off (e.g. sleep at weight 0).
test('regression: weighted never picks a zero-weight key when random() is 0', () => {
  const real = Math.random;
  Math.random = () => 0;
  try {
    assert.equal(SW.weighted({ sleep: 0, trick: 0, idle: 3 }), 'idle');
  } finally {
    Math.random = real;
  }
});

test('Emitter calls every handler even when one throws', () => {
  const e = new SW.Emitter(),
    got = [];
  const real = console.error;
  console.error = () => {};
  try {
    e.on('x', () => {
      throw new Error('boom');
    }).on('x', (a, b) => got.push(a + b));
    e.emit('x', 1, 2);
    e.emit('nobody');
  } finally {
    console.error = real;
  }
  assert.deepEqual(got, [3]);
});

test('uid values are unique and partOfDay is a known name', () => {
  // many ids inside the same millisecond must still differ (this used to flake at 499/500)
  const ids = new Set(Array.from({ length: 20000 }, SW.uid));
  assert.equal(ids.size, 20000);
  assert.ok(['morning', 'afternoon', 'evening', 'night'].includes(SW.partOfDay()));
  assert.ok(SW.chance(1) && !SW.chance(0));
  assert.match(SW.fmtTime(Date.now()), /\d/);
});
