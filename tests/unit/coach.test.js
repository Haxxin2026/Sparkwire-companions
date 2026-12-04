const test = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');
const { RUNS } = require('./_env.js');
const Coach = require('../../core/coach.js');

const situation = fc.record({
  stepMin: fc.double({ min: 0, max: 300, noNaN: true }),
  idleSec: fc.double({ min: 0, max: 3600, noNaN: true }),
  hops: fc.nat(40),
  planMin: fc.integer({ min: 5, max: 180 }),
  steps: fc.integer({ min: 0, max: 6 }),
  sinceAskMin: fc.double({ min: 0, max: 600, noNaN: true }),
  asks: fc.nat(6),
});
const sens = fc.record({ quiet: fc.double({ min: 0.6, max: 3, noNaN: true }), search: fc.double({ min: 0.6, max: 3, noNaN: true }), long: fc.double({ min: 0.6, max: 3, noNaN: true }) });

test('decide returns a known reason or null, and respects the gap and the ask limit', () => {
  fc.assert(
    fc.property(situation, sens, (s, k) => {
      const why = Coach.decide(s, k);
      if (why !== null && !Coach.REASONS.includes(why)) return false;
      if (s.asks >= Coach.BASE.maxAsks || s.sinceAskMin < Coach.BASE.gapMin) return why === null;
      return true;
    }),
    { numRuns: RUNS },
  );
});

test('decide: a less eager coach (higher k) never asks when a more eager one would not', () => {
  fc.assert(
    fc.property(situation, sens, fc.double({ min: 1, max: 3, noNaN: true }), (s, k, f) => {
      const lazy = { quiet: Math.min(3, k.quiet * f), search: Math.min(3, k.search * f), long: Math.min(3, k.long * f) };
      return Coach.decide(s, k) !== null || Coach.decide(s, lazy) === null;
    }),
    { numRuns: RUNS },
  );
});

test('decide: each reason', () => {
  const base = { stepMin: 4, idleSec: 0, hops: 0, planMin: 25, steps: 3, sinceAskMin: 60, asks: 0 };
  assert.equal(Coach.decide({ ...base, idleSec: 151 }), 'quiet');
  assert.equal(Coach.decide({ ...base, hops: 4 }), 'search');
  assert.equal(Coach.decide({ ...base, stepMin: 16 }), 'long');
  assert.equal(Coach.decide(base), null);
  assert.equal(Coach.decide({ ...base, hops: 4 }, { search: 2 }), null);
});

test('learn keeps every sensitivity within 0.6..3 and the log at 300', () => {
  fc.assert(
    fc.property(
      fc.array(fc.tuple(fc.constantFrom('quiet', 'search', 'long', 'bogus'), fc.constantFrom('fine', 'closed', 'split', 'hint', 'other')), { maxLength: 400 }),
      (events) => {
        const d = {};
        for (const [why, out] of events) Coach.learn(d, why, out);
        const c = Coach.state(d);
        const sum = Coach.summary(d);
        return (
          Object.values(c.k).every((v) => v >= 0.6 && v <= 3) &&
          c.log.length <= 300 &&
          sum.total === c.log.length &&
          sum.helped + sum.fine === sum.total &&
          Object.values(sum.byWhy).every((b) => b.helped <= b.total)
        );
      },
    ),
    { numRuns: RUNS },
  );
});

test('learn: "fine" makes a reason less eager, "hint" more eager', () => {
  const d = {};
  Coach.learn(d, 'quiet', 'fine');
  assert.equal(d.coach.k.quiet, 1.35);
  Coach.learn(d, 'search', 'hint');
  assert.equal(d.coach.k.search, 0.9);
  assert.deepEqual(Coach.summary(d), { total: 2, helped: 1, fine: 1, byWhy: { quiet: { total: 1, helped: 0 }, search: { total: 1, helped: 1 } } });
});

// Bug: coach data that arrives from a phone link (importCompact copies coach.k as-is) or an old save could hold
// null, strings or NaN. null made the "quiet" check 150 * null = 0 s, so Gloo asked "are you stuck?" the moment a step
// passed 3 minutes; NaN stuck forever because Math.max/min keep NaN.
test('regression: bad saved sensitivities fall back to the default', () => {
  const base = { stepMin: 4, idleSec: 1, hops: 0, planMin: 25, steps: 3, sinceAskMin: 60, asks: 0 };
  assert.equal(Coach.decide(base, { quiet: null, search: 'x', long: undefined }), null);
  const d = { coach: { k: { quiet: null, search: 'abc', long: Infinity }, log: 'nope' } };
  const c = Coach.state(d);
  assert.deepEqual(c.k, { quiet: 1, search: 1, long: 1 });
  assert.deepEqual(c.log, []);
  Coach.learn(d, 'search', 'fine');
  assert.equal(d.coach.k.search, 1.35);
  fc.assert(
    fc.property(fc.record({ quiet: fc.anything(), search: fc.anything(), long: fc.anything() }), (k) => {
      const c2 = Coach.state({ coach: { k } });
      return Object.values(c2.k).every((v) => Number.isFinite(v) && v >= 0.6 && v <= 3);
    }),
    { numRuns: RUNS },
  );
});
