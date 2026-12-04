/* The "Ask Gloo" language parser in core/tasks.js: parseCommand and extractTime. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');
const { load, at, RUNS } = require('./_env.js');
const SW = load('util', 'tasks');

const TYPES = ['empty', 'focus', 'focusStop', 'today', 'add', 'remind', 'wake', 'bed', 'chat', 'unknown'];
const FRI = new Date(2026, 10, 27, 14, 30); // Friday 2:30 PM
const words = fc.stringMatching(/^[a-z]{3,9}( [a-z]{3,9}){0,3}$/).filter((s) => !/\b(at|in|on|by|to|about|that|for|after|around|today|tonight|tomorrow|tmrw|tmr|this|next|morning|afternoon|evening|night|noon|midday|midnight|sunday|monday|tuesday|wednesday|thursday|friday|saturday|half|hours?|hrs?|minutes?|mins?)\b/.test(s));
const anyNow = fc.date({ min: new Date(2020, 0, 1), max: new Date(2035, 0, 1), noInvalidDate: true });

test('parse never throws and always returns a known type', () => {
  fc.assert(
    fc.property(fc.oneof(fc.string(), fc.string({ unit: 'binary' }), fc.constantFrom(null, undefined, 0, 42, true)), (input) => {
      const r = SW.parseCommand(input, FRI);
      return TYPES.includes(r.type);
    }),
    { numRuns: RUNS * 2 },
  );
});

test('extractTime never throws, trims its text and gives a finite due or null', () => {
  fc.assert(
    fc.property(fc.string(), anyNow, (s, now) => {
      const r = SW.extractTime(s, now);
      return r.text === r.text.trim() && (r.due === null || Number.isFinite(r.due));
    }),
    { numRuns: RUNS * 2 },
  );
});

test('"remind me to X in N minutes" is exactly N minutes from now', () => {
  fc.assert(
    fc.property(words, fc.integer({ min: 1, max: 999 }), anyNow, (task, n, now) => {
      const r = SW.parseCommand(`remind me to ${task} in ${n} minutes`, now);
      return r.type === 'remind' && r.due === now.getTime() + n * 60000 && r.text.toLowerCase() === task && !r.guessed;
    }),
    { numRuns: RUNS },
  );
});

test('"remind me to X at H am/pm" lands at that clock time within the next day', () => {
  fc.assert(
    fc.property(words, fc.integer({ min: 1, max: 12 }), fc.integer({ min: 0, max: 59 }), fc.boolean(), anyNow, (task, h, mm, pm, now) => {
      const r = SW.parseCommand(`remind me to ${task} at ${h}:${String(mm).padStart(2, '0')} ${pm ? 'pm' : 'am'}`, now);
      const d = new Date(r.due);
      const want = (h % 12) + (pm ? 12 : 0);
      const dst = d.getTimezoneOffset() !== now.getTimezoneOffset(); // a clock time inside a DST jump may not exist
      return r.type === 'remind' && (dst || (d.getHours() === want && d.getMinutes() === mm)) && r.due > now.getTime() - 60000 && r.due <= now.getTime() + 864e5 + 36e5;
    }),
    { numRuns: RUNS },
  );
});

test('"on <weekday>" is that weekday, 1 to 7 days ahead, at 9 AM', () => {
  const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 6 }), anyNow, (wd, now) => {
      const r = SW.extractTime(`call mom on ${DAYS[wd]}`, now);
      const d = new Date(r.due);
      const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
      return d.getDay() === wd && days >= 1 && days <= 7 && d.getHours() === 9 && r.text === 'call mom';
    }),
    { numRuns: RUNS },
  );
});

test('a reminder with no time is guessed one hour out', () => {
  const r = SW.parseCommand('remind me to stretch', FRI);
  assert.deepEqual(r, { type: 'remind', text: 'Stretch', due: FRI.getTime() + 36e5, guessed: true });
  assert.deepEqual(SW.parseCommand('remind me to at 5', FRI), { type: 'unknown' });
});

test('focus commands', () => {
  assert.deepEqual(SW.parseCommand('start a 2 hour focus session', FRI), { type: 'focus', min: 120 });
  assert.deepEqual(SW.parseCommand('start half an hour study session', FRI), { type: 'focus', min: 30 });
  assert.deepEqual(SW.parseCommand('pomodoro please', FRI), { type: 'focus', min: 25 });
  assert.deepEqual(SW.parseCommand("let's study", FRI), { type: 'focus', min: null });
  assert.deepEqual(SW.parseCommand('study for an hour', FRI), { type: 'focus', min: 60 });
  assert.deepEqual(SW.parseCommand('stop the timer', FRI), { type: 'focusStop' });
  assert.deepEqual(SW.parseCommand('   ', FRI), { type: 'empty' });
  assert.deepEqual(SW.parseCommand('todo: buy milk', FRI), { type: 'add', text: 'Buy milk', due: null });
  assert.equal(SW.parseCommand('what can you do', FRI).key, 'help');
  assert.equal(SW.parseCommand('I am feeling stressed', FRI).key, 'comfort');
});

test('times: noon, midnight, tonight, half an hour', () => {
  assert.equal(SW.extractTime('lunch at noon', FRI).due, at(2026, 11, 28, 12)); // noon already passed today
  assert.equal(SW.extractTime('sleep by midnight', FRI).due, at(2026, 11, 28, 0));
  assert.equal(SW.extractTime('stretch in half an hour', FRI).due, FRI.getTime() + 30 * 60000);
  assert.equal(SW.extractTime('call tonight', FRI).due, at(2026, 11, 27, 20));
  assert.equal(SW.extractTime('do it tomorrow afternoon', FRI).due, at(2026, 11, 28, 15));
  assert.equal(SW.extractTime('do it today', FRI).due, at(2026, 11, 27, 15));
  assert.equal(SW.extractTime('at 12 am', FRI).due, at(2026, 11, 28, 0));
  assert.equal(SW.extractTime('in 2h', FRI).due, FRI.getTime() + 120 * 60000);
});

// Bug: "tonight at 9", "this evening at 7" and "tomorrow evening at 7" meant 9 AM / 7 AM whenever it was still morning
// (or for any "tomorrow"), because the AM/PM guess ignored the part of day the user had just said.
test('regression: an evening/afternoon word makes a bare hour PM', () => {
  const morning = new Date(2026, 10, 27, 8, 0);
  assert.equal(SW.extractTime('call mom tonight at 9', morning).due, at(2026, 11, 27, 21));
  assert.equal(SW.extractTime('gym this evening at 7', morning).due, at(2026, 11, 27, 19));
  assert.equal(SW.extractTime('study this afternoon at 3', morning).due, at(2026, 11, 27, 15));
  assert.equal(SW.extractTime('dinner tomorrow evening at 7', FRI).due, at(2026, 11, 28, 19));
  assert.equal(SW.parseCommand('remind me to call mom tonight at 9:30', morning).due, at(2026, 11, 27, 21, 30));
  // what already worked keeps working
  assert.equal(SW.extractTime('run tomorrow morning at 7', FRI).due, at(2026, 11, 28, 7));
  assert.equal(SW.extractTime('class tomorrow at 9', FRI).due, at(2026, 11, 28, 9));
  assert.equal(SW.extractTime('tonight at 9 am', morning).due, at(2026, 11, 27, 9));
});

// Bug: "at 25" or "at 7:75" became a real time (25:00 rolled over to 1 AM tomorrow; 7:75 became 8:15).
test('regression: impossible clock times are not read as times', () => {
  const r = SW.parseCommand('remind me to read page 7 at 25', FRI);
  assert.equal(r.guessed, true);
  assert.equal(r.text, 'Read page 7 at 25');
  assert.equal(SW.extractTime('meet at 7:75', FRI).due, null);
  assert.equal(SW.parseCommand('wake me up at 7:75', FRI).type, 'unknown');
  assert.equal(SW.parseCommand('wake me up at 31', FRI).type, 'unknown');
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 99 }), fc.integer({ min: 0, max: 99 }), fc.constantFrom('', ' am', ' pm'), (h, m, ap) => {
      const w = SW.parseCommand(`wake me up at ${h}:${String(m).padStart(2, '0')}${ap}`, FRI);
      return w.type !== 'wake' || /^([01]\d|2[0-3]):[0-5]\d$/.test(w.hhmm);
    }),
    { numRuns: RUNS },
  );
});

// Bug: on the night clocks jump forward, today's "2:00" does not exist and becomes 3:00; rolling to tomorrow then kept
// 3:00, so "remind me at 2 am" rang an hour late. The clock time is now set again after moving to the next day.
test('regression: a time that rolls to tomorrow keeps its clock time across a DST jump', () => {
  const tz = process.env.TZ;
  process.env.TZ = 'Pacific/Auckland';
  try {
    const now = new Date('2025-09-27T14:00:00.000Z'); // Sun 28 Sep 2025, 03:00 NZDT, just after the jump
    const d = new Date(SW.parseCommand('remind me to sleep at 2:00 am', now).due);
    assert.equal(d.getDate(), 29);
    assert.equal(d.getHours(), 2);
  } finally {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  }
});
