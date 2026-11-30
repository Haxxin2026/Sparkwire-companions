/* Checks plans, the stuck coach and other pure logic. Usage: node tools/test-core.js */
const Plans = require('../core/plans.js'),
  Coach = require('../core/coach.js');
let fail = 0,
  n = 0;
const eq = (name, got, want) => {
  n++;
  const g = JSON.stringify(got),
    w = JSON.stringify(want);
  if (g !== w) {
    fail++;
    console.log('FAIL', name, '\n   want', w, '\n   got ', g);
  }
};
const steps = (p) => p.steps.map((s) => s.t);

// ---- plans ----
eq('kind writing', Plans.kindOf('Write my history essay'), 'writing');
eq('kind problems', Plans.kindOf('Physics homework'), 'problems');
eq('kind study beats subject', Plans.kindOf('Study for my physics midterm'), 'study');
eq('kind reading', Plans.kindOf('Read chapter 4'), 'reading');
eq('kind project', Plans.kindOf('Fix the bug in my app'), 'project');
eq('kind general', Plans.kindOf('Clean my inbox'), 'general');
let p = Plans.planFrom('Write my history essay', 25);
eq('essay steps', steps(p), ['Open your notes and sources', 'Write your main point in one sentence', 'Write my history essay']);
eq('essay noun', p.noun, 'paper');
p = Plans.planFrom('Write my history essay for 45 minutes', 25);
eq('45 min adds wrap-up', steps(p), [
  'Open your notes and sources',
  'Write your main point in one sentence',
  'Write my history essay',
  'Read it back once and fix one thing',
]);
eq('minutes parsed', p.min, 45);
p = Plans.planFrom('Physics problems 1-3, then the lab writeup', 25);
eq('multi-part keeps parts', steps(p), ['Gather your notes and formulas', 'Physics problems 1-3', 'The lab writeup']);
p = Plans.planFrom('Calc review for 10 min', 25);
eq('short session stays short', steps(p), ['Clear your desk and open your notes', 'Calc review']);
eq('min clamp low', Plans.planFrom('x for 2 min', 25).min, 5);
eq('split writing', Plans.split('Finish the introduction', 'writing')[0], 'List three points for the introduction');
eq('split problems len', Plans.split('Problem 3', 'problems').length, 3);
eq('hint search', Plans.hintFor('writing', 'search', 0).startsWith('Close the search tabs'), true);
eq('hint rotates', Plans.hintFor('problems', 'quiet', 0) !== Plans.hintFor('problems', 'quiet', 1), true);
eq(
  'hint never empty',
  ['writing', 'problems', 'study', 'reading', 'project', 'general'].every((k) =>
    ['quiet', 'search', 'long'].every((w) => !!Plans.hintFor(k, w, 3)),
  ),
  true,
);
eq(
  'leftover',
  Plans.leftover({
    goal: 'Essay',
    steps: [
      { t: 'a', done: true },
      { t: 'b', done: false },
    ],
  }),
  { goal: 'Essay', left: 1, total: 2, next: 'b' },
);
eq('leftover none', Plans.leftover({ goal: 'Essay', steps: [{ t: 'a', done: true }] }), null);

// ---- coach ----
const base = { stepMin: 2, idleSec: 0, hops: 0, planMin: 25, steps: 3, sinceAskMin: 99, asks: 0 };
eq('calm = no ask', Coach.decide(base), null);
eq('quiet', Coach.decide({ ...base, idleSec: 160, stepMin: 4 }), 'quiet');
eq('quiet needs step time', Coach.decide({ ...base, idleSec: 160, stepMin: 2 }), null);
eq('search', Coach.decide({ ...base, hops: 4 }), 'search');
eq('long', Coach.decide({ ...base, stepMin: 16 }), 'long');
eq('gap between asks', Coach.decide({ ...base, hops: 9, sinceAskMin: 3 }), null);
eq('max asks', Coach.decide({ ...base, hops: 9, asks: 3 }), null);
const d = {};
Coach.learn(d, 'search', 'fine');
Coach.learn(d, 'search', 'fine');
eq('fine twice raises k', Coach.state(d).k.search, 1.82);
eq('less eager after fine', Coach.decide({ ...base, hops: 5 }, Coach.state(d).k), null);
eq('still asks when much worse', Coach.decide({ ...base, hops: 7 }, Coach.state(d).k), 'search');
for (let i = 0; i < 20; i++) Coach.learn(d, 'long', 'fine');
eq('k capped', Coach.state(d).k.long, 3);
for (let i = 0; i < 20; i++) Coach.learn(d, 'quiet', 'hint');
eq('k floored', Coach.state(d).k.quiet, 0.6);
eq(
  'summary',
  Coach.summary({
    coach: {
      log: [
        { why: 'long', outcome: 'split' },
        { why: 'long', outcome: 'fine' },
      ],
    },
  }).helped,
  1,
);
eq('unknown reason ignored', (Coach.learn(d, 'nope', 'fine'), Coach.state(d).k.nope), undefined);

module.exports = { eq }; // other test files may reuse
if (require.main === module) {
  console.log(fail ? `\n${fail} of ${n} failing` : `All ${n} core checks passed`);
  process.exit(fail ? 1 : 0);
}
