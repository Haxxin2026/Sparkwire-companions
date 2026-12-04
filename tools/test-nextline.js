/* Checks "knows what to say next": finding the line you were typing, where the faded text goes, the prompt and
   clean-up, and the whole loop (pause, suggest, Tab, typing over it) with a fake screen and a fake AI.
   Usage: node tools/test-nextline.js */
const H = require('../core/helper.js');
const N = require('../desktop/nextline.js');
let fail = 0,
  n = 0;
const eq = (name, got, want) => {
  n++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    fail++;
    console.log('FAIL', name, '\n   want', JSON.stringify(want), '\n   got ', JSON.stringify(got));
  }
};

// a Google Doc, read off the screen: menus at the top, the essay in a column
const R = (text, x, top, w, h = 0.016) => ({ text, x, top, w, h });
const before = [
  R('File   Edit   View   Insert   Format   Tools', 0.02, 0.03, 0.4, 0.012),
  R('Why breaks matter', 0.25, 0.2, 0.2, 0.022),
  R('Most students think studying longer means learning more. But', 0.25, 0.25, 0.5),
  R('the research says the opposite.', 0.25, 0.28, 0.25),
  R('Conclusion', 0.25, 0.4, 0.1, 0.02),
  R('So next time you', 0.25, 0.45, 0.14),
];
const after = before.slice(0, 5).concat([R('So next time you plan your week', 0.25, 0.45, 0.24)]);

// ---- which line ----
let sp = N.findSpot(after, before);
eq('changed line found', sp && sp.row.text, 'So next time you plan your week');
eq(
  'text before includes the paragraph above',
  sp.before.includes('Conclusion') && sp.before.endsWith('So next time you plan your week'),
  true,
);
eq('menus left out', sp.before.includes('File'), false);
eq('heading on its own line', /Conclusion\nSo next time/.test(sp.before), true);
sp = N.findSpot(after, null);
eq('no earlier look: last line of text', sp.row.text, 'So next time you plan your week');
eq('nothing on screen', N.findSpot([], null), null);
// typing that wrapped onto a new line: the new line is where the cursor is
const wrapped = before
  .slice(0, 5)
  .concat([R('So next time you plan your week, leave room for', 0.25, 0.45, 0.5), R('breaks', 0.25, 0.48, 0.06)]);
eq('wrapped line', N.findSpot(wrapped, before).row.text, 'breaks');

// ---- where to draw ----
const area = { x: 100, y: 50, width: 1000, height: 800 },
  ov = { x: 0, y: 25, width: 1440, height: 875 };
const pl = N.placeGhost(N.findSpot(after, before), area, ov);
eq('starts in the column', Math.round(pl.colX), 350);
eq('indent reaches the end of the line', pl.indent > 240 && pl.indent < 250, true);
eq('font from the line height', Math.round(pl.font), 14);
eq('sits on the line', Math.abs(pl.top - (50 + 0.45 * 800 - 25 - (pl.lineH - 12.8) / 2)) < 0.01, true);
eq('bad area', N.placeGhost(sp, { x: 0, y: 0, width: 0, height: 0 }, ov), null);

// ---- prompt and clean-up ----
const msgs = H.nextMessages({ doc: 'Why breaks matter', kind: 'writing', before: 'So next time you plan your week' });
eq('system first', msgs[0].role, 'system');
eq('has examples', msgs.filter((m) => m.role === 'assistant').length, 2);
eq('ends with their text', msgs[msgs.length - 1].content.includes('So next time you plan your week'), true);
eq(
  'drops repeated words',
  H.cleanNext('plan your week, leave room for breaks.', 'So next time you plan your week'),
  ', leave room for breaks.',
);
eq('drops quotes and labels', H.cleanNext('Next: "and it helps you remember."', 'x'), 'and it helps you remember.');
eq('too short is nothing', H.cleanNext('Okay.', 'x'), '');
eq('long gets cut', H.cleanNext(Array(40).fill('word').join(' ') + '.', 'x').split(' ').length <= 31, true);
eq('space added', H.joinNext('So next time you plan', 'your week.'), ' your week.');
eq('no space before a comma', H.joinNext('your week', ', leave room.'), ', leave room.');
eq('screen clean-up', H.cleanScreen('File   Edit   View\nB I U\nReal text here\nReal text here'), 'Real text here');
eq('help prompt knows the kind', H.buildPrompt('', { work: { label: 'Pset 4', kind: 'problems' } }).includes('problem set'), true);
eq('help prompt knows where you were', H.buildPrompt('', { here: 'So next time you' }).includes('So next time you'), true);

// ---- the whole loop, with a fake screen, a fake AI and a fake clock ----
(async () => {
  let idle = 0,
    shots = 0,
    screen = before,
    sent = [],
    pasted = [],
    keys = {};
  const realNow = Date.now;
  let clock = 1e12;
  Date.now = () => clock;
  const eng = N.create({
    idle: () => idle,
    front: () => ({ app: 'Google Chrome', title: 'Why breaks matter - Google Docs' }),
    capture: async () => (shots++, { ok: true, file: 'f', area }),
    rows: async () => screen,
    rm: () => {},
    complete: async () => 'leave room for breaks.',
    paste: (t) => pasted.push(t),
    overlay: () => ov,
    send: (ch, d) => sent.push(d),
    shortcuts: { register: (k, fn) => ((keys[k] = fn), true), unregister: (k) => delete keys[k] },
  });
  eng.arm(true, { doc: 'Why breaks matter', kind: 'writing' });
  clearInterval(eng._state.timer); // drive it by hand
  const step = async (ms, id) => {
    clock += ms;
    idle = id;
    eng._tick();
    await new Promise((r) => setTimeout(r, 5));
  };
  for (let i = 0; i < 5; i++) await step(400, 0); // typing
  screen = after;
  await step(400, 1);
  await step(1200, 2); // a pause
  await new Promise((r) => setTimeout(r, 20));
  const shown = sent.find((m) => m.show);
  eq('suggestion shown', shown && shown.text, 'leave room for breaks.');
  eq('drawn inline', !!(shown && shown.place), true);
  eq('Tab taken while showing', !!keys.Tab && !!keys.Escape, true);
  keys.Tab();
  eq('Tab types it with a space', pasted, [' leave room for breaks.']);
  eq('keys given back', Object.keys(keys).length, 0);
  eq('hid after keeping', sent[sent.length - 1], { show: false, why: 'accept' });
  // type more, pause again, then type over the suggestion: it goes away and Tab is yours again
  clock += 6000;
  for (let i = 0; i < 4; i++) await step(400, 0);
  screen = after.slice(0, 5).concat([R('So next time you plan your week leave room for breaks. Then', 0.25, 0.45, 0.55)]);
  await step(1500, 2);
  await new Promise((r) => setTimeout(r, 20));
  eq('second suggestion', sent.filter((m) => m.show).length, 2);
  await step(900, 0);
  await new Promise((r) => setTimeout(r, 230));
  eq('typing hides it', sent[sent.length - 1], { show: false, why: 'typed' });
  eq('Tab free again', !!keys.Tab, false);
  // no new typing: no new suggestion
  const count = sent.length;
  await step(3000, 3);
  await new Promise((r) => setTimeout(r, 20));
  eq('no repeat without new typing', sent.length, count);
  eng.arm(false);
  Date.now = realNow;
  console.log(fail ? `${fail} of ${n} checks failed` : `next line: all ${n} checks passed`);
  process.exit(fail ? 1 : 0);
})();
