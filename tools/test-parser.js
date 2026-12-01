/* Checks the "Ask Gloo" language rules. Usage: npm test */
global.window = global;
require('../core/util.js');
require('../core/tasks.js');
const now = new Date(2026, 10, 27, 14, 30); // Friday 2:30 PM
const at = (d, h, m = 0) => new Date(2026, 10, d, h, m).getTime();
const cases = [
  ['Remind me to submit my assignment at 8 PM', { type: 'remind', text: 'Submit my assignment', due: at(27, 20) }],
  ['Start a 45-minute study session', { type: 'focus', min: 45 }],
  ['Remind me to drink water in an hour', { type: 'remind', text: 'Drink water', due: at(27, 15, 30) }],
  ['Add my physics problem set to my task list', { type: 'add', text: 'Physics problem set' }],
  ['Show me what I need to do today', { type: 'today' }],
  ['Remind me about my meeting tomorrow', { type: 'remind', text: 'My meeting', due: at(28, 9) }],
  ['remind me to call mom at 5', { type: 'remind', text: 'Call mom', due: at(27, 17) }],
  ['remind me to email prof on monday at 10am', { type: 'remind', text: 'Email prof', due: at(30, 10) }],
  ['remind me to stretch in 20 minutes', { type: 'remind', text: 'Stretch', due: at(27, 14, 50) }],
  ['focus for 30 minutes', { type: 'focus', min: 30 }],
  ['wake me up at 7:30', { type: 'wake', hhmm: '07:30' }],
  ['set bedtime 11:30 pm', { type: 'bed', hhmm: '23:30' }],
  ['add task buy milk tomorrow at noon', { type: 'add', text: 'Buy milk', due: at(28, 12) }],
  ['tell me a joke', { type: 'chat', key: 'joke' }],
];
let fail = 0;
for (const [q, want] of cases) {
  const got = SW.parseCommand(q, now);
  const bad = Object.keys(want).filter((k) => got[k] !== want[k]);
  if (bad.length) {
    fail++;
    console.log('FAIL', q, '\n   want', want, '\n   got ', got);
  } else console.log('ok  ', q);
}
console.log(fail ? `\n${fail} failing` : `\nAll ${cases.length} passed`);
process.exit(fail ? 1 : 0);
