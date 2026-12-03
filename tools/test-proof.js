/* Proof: does Gloo tell real work from a quick check-off? Usage: node tools/test-proof.js */
const P = require('../core/proof.js');
let fail = 0,
  n = 0;
const ok = (name, c) => {
  n++;
  if (!c) {
    fail++;
    console.log('FAIL', name);
  }
};
const plan = {
  goal: 'Finish my history essay',
  kind: 'writing',
  min: 50,
  steps: [
    { t: 'Open your notes and sources' },
    { t: 'Write your main point in one sentence' },
    { t: 'Finish my history essay' },
    { t: 'Read it back once and fix one thing' },
  ],
};
const step = plan.steps[2];
const m = (x) => x * 60;
// expected time: plan split over the 3 real steps, then moving toward your own pace
ok('plan guess', Math.round(P.expected(step, plan, {}).min) === 17);
const pace = { writing: [30, 32, 28, 31, 29, 30, 30, 33, 27, 30] };
ok('learns your pace', P.expected(step, plan, pace).min > 26);
ok('setup step is short', P.expected(plan.steps[0], plan, {}).setup);

const real = { el: m(14), work: m(13), away: m(1), distract: 0, active: m(11), kinds: { writing: m(13) }, titles: ['History essay'] };
ok('real work passes', P.judge(real, step, plan, {}, 0.7).verdict === 'ok');
const quick = { el: m(2), work: m(2), away: 0, distract: 0, active: m(1.5), kinds: { writing: m(2) } };
ok('2 minutes on a 17 minute step is asked', P.judge(quick, step, plan, {}, 0.7).verdict === 'ask');
ok(
  '...and a made-up answer does not save it',
  P.judge(quick, step, plan, {}, 0.7, 'finished the whole essay, it is really good').verdict === 'no',
);
const yt = { el: m(15), work: m(3), away: 0, distract: m(12), active: m(3), kinds: { general: m(3) } };
const vy = P.judge(yt, step, plan, {}, 0.7);
ok('mostly YouTube is asked, reason distract', vy.verdict === 'ask' && vy.why === 'distract');
const idle = { el: m(15), work: m(15), away: 0, distract: 0, active: m(0.5), kinds: { writing: m(15) } };
ok('doc open but no typing is asked', P.judge(idle, step, plan, {}, 0.7).verdict === 'ask');
const elsewhere = { el: m(14), work: m(14), away: 0, distract: 0, active: m(12), kinds: { project: m(14) } };
ok('working in the wrong kind of window lowers fit', P.judge(elsewhere, step, plan, {}, 0.7).fit < 0.4);
const close = { el: m(7), work: m(7), away: 0, distract: 0, active: m(5.5), kinds: { writing: m(7) } };
const c0 = P.judge(close, step, plan, {}, 0.7);
ok('close call is asked', c0.verdict === 'ask');
ok(
  '...a specific answer tips it',
  P.judge(close, step, plan, {}, 0.7, 'wrote the body paragraph on the Treaty of Versailles, 220 words').verdict === 'word',
);
ok('...a vague answer does not', P.judge(close, step, plan, {}, 0.7, 'did it').verdict === 'no');
ok('low trust needs more', P.judge(close, step, plan, {}, 0.2, 'wrote some more of the history essay').verdict === 'no');
ok('claim: generic is ~0', P.claimScore('done', step, plan) < 0.1);
ok('claim: specific is high', P.claimScore('wrote the intro of my history essay, 180 words', step, plan) > 0.6);
let t = 0.7;
for (let i = 0; i < 5; i++) t = P.nextTrust(t, 'anyway');
ok('trust drops after counting steps anyway', t < 0.45);
ok(
  'phone (no input data) uses time on work',
  P.judge({ el: m(14), work: m(13), away: m(1), distract: 0 }, step, plan, {}, 0.7).verdict === 'ok',
);
ok('setup step after 20 s is fine', P.judge({ el: 20, work: 20, away: 0, distract: 0 }, plan.steps[0], plan, {}, 0.7).verdict === 'ok');
console.log(fail ? `\n${fail} of ${n} failing` : `All ${n} proof checks passed`);
process.exit(fail ? 1 : 0);
