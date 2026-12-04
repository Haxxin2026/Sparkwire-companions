const test = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');
const { load, RUNS } = require('./_env.js');
const SW = load('util', 'tasks');
const Plans = require('../../core/plans.js');

const KINDS = Object.keys(Plans.KINDS);
const goalText = fc.oneof(
  fc.string(),
  fc
    .tuple(
      fc.constantFrom('Write', 'Finish', 'Study for', 'Read', 'Fix', 'Do', 'Review', ''),
      fc.constantFrom('my essay', 'the physics pset', 'chapter 4', 'the bug in my app', 'flashcards', 'inbox', 'lab, then the intro'),
      fc.constantFrom('', ' for 45 min', ' for 10 minutes', ' for an hour', ' for 2 hours', ' by 11', ' tomorrow at 9', ' for 999 min'),
    )
    .map(([a, b, c]) => `${a} ${b}${c}`),
);

test('planFrom always gives a usable plan', () => {
  fc.assert(
    fc.property(goalText, fc.option(fc.integer({ min: -10, max: 500 })), fc.boolean(), (text, preset, withTime) => {
      const p = Plans.planFrom(text, preset, withTime ? SW.extractTime : undefined);
      return (
        KINDS.includes(p.kind) &&
        p.goal.length > 0 &&
        p.steps.length >= 1 &&
        p.steps.length <= 6 &&
        p.steps.every((s) => typeof s.t === 'string' && s.t.length > 0 && s.done === false) &&
        p.min >= 5 &&
        p.min <= 180 &&
        p.noun === Plans.KINDS[p.kind].noun &&
        (p.due === null || p.due === undefined || Number.isFinite(p.due))
      );
    }),
    { numRuns: RUNS },
  );
});

test('planFrom: minutes, hours, deadlines and the first step', () => {
  assert.equal(Plans.planFrom('Read chapter 4 for 2 hours', 25).min, 120);
  assert.equal(Plans.planFrom('Read chapter 4 for an hour', 25).min, 60);
  assert.equal(Plans.planFrom('Read chapter 4', 40).min, 40);
  assert.equal(Plans.planFrom('Read chapter 4 for 999 min', 25).min, 180);
  assert.equal(Plans.planFrom('', 25).goal, 'Focus time');
  const p = Plans.planFrom('Finish my essay by 11', 25, (s) => SW.extractTime(s, new Date(2026, 11, 3, 9)));
  assert.equal(p.goal, 'Finish my essay');
  assert.equal(new Date(p.due).getHours(), 11);
  for (const k of KINDS) {
    const plan = Plans.planFrom({ writing: 'essay', problems: 'pset', study: 'quiz', reading: 'read', project: 'app', general: 'inbox' }[k], 25);
    assert.equal(plan.kind, k);
    assert.equal(plan.steps[0].t, Plans.KINDS[k].prep);
  }
});

test('objOf strips the verb and article, or returns null', () => {
  assert.equal(Plans.objOf('Finish the introduction'), 'introduction');
  assert.equal(Plans.objOf('Working on my slides'), 'slides');
  assert.equal(Plans.objOf('introduction'), null);
  assert.equal(Plans.objOf(''), null);
  assert.equal(Plans.cap('  hello world!! '), 'Hello world');
  assert.equal(Plans.cap(null), '');
});

test('split always gives three small steps for every kind', () => {
  fc.assert(
    fc.property(fc.string(), fc.constantFrom(...KINDS, 'unknown'), (step, kind) => {
      const out = Plans.split(step, kind);
      return out.length === 3 && out.every((s) => typeof s === 'string' && s.length > 0 && !s.includes('undefined'));
    }),
    { numRuns: RUNS },
  );
  assert.equal(Plans.split('Fix the login bug', 'project')[0], 'Reread the login bug');
});

test('hintFor returns a hint for every kind, reason and "Another" count, and cycles', () => {
  fc.assert(
    fc.property(fc.constantFrom(...KINDS, 'nope'), fc.constantFrom('quiet', 'search', 'long', 'other'), fc.nat(1000), (kind, why, n) => {
      const h = Plans.hintFor(kind, why, n);
      return typeof h === 'string' && h.length > 10;
    }),
    { numRuns: RUNS },
  );
  const seen = new Set([0, 1, 2, 3, 4].map((n) => Plans.hintFor('writing', 'search', n)));
  assert.equal(seen.size, 4); // two search hints + two writing hints, then it wraps
  assert.equal(Plans.hintFor('writing', 'quiet'), Plans.hintFor('writing', 'quiet', 2));
});

test('leftover reports the steps still to do', () => {
  assert.equal(Plans.leftover(null), null);
  assert.equal(Plans.leftover({ steps: 'x' }), null);
  assert.equal(Plans.leftover({ goal: 'g', steps: [{ t: 'a', done: true }] }), null);
  assert.deepEqual(Plans.leftover({ goal: 'g', steps: [{ t: 'a', done: true }, { t: 'b' }, { t: 'c' }] }), {
    goal: 'g',
    left: 2,
    total: 3,
    next: 'b',
  });
  fc.assert(
    fc.property(fc.array(fc.record({ t: fc.string(), done: fc.boolean() })), (steps) => {
      const l = Plans.leftover({ goal: 'g', steps });
      const left = steps.filter((s) => !s.done);
      return left.length ? l.left === left.length && l.next === left[0].t && l.total === steps.length : l === null;
    }),
    { numRuns: RUNS },
  );
});
