/* The Tasks list and the reminder / routine checker in core/tasks.js (the parser has its own file). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');
const { load, fakeStore, RUNS } = require('./_env.js');
const SW = load('util', 'tasks');
const T0 = new Date(2026, 11, 3, 14, 0).getTime(); // local 2 PM

const make = (routine = { wake: '', bed: '' }) => new SW.Tasks(fakeStore({ tasks: [], routine }));

test('add, toggle, remove, clearDone keep the list right and emit change', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const L = make(),
    ev = [];
  L.on('change', () => ev.push('change')).on('done', (x) => ev.push('done:' + x.text));
  const a = L.add('x'.repeat(200), T0 + 1000);
  const b = L.add('Read');
  assert.equal(a.text.length, 140);
  assert.equal(b.due, null);
  assert.equal(L.toggle(b.id).done, true);
  assert.equal(L.list[1].doneAt, T0);
  assert.equal(L.toggle('nope'), null);
  L.remove('nope');
  assert.equal(L.list.length, 2);
  L.clearDone();
  assert.deepEqual(L.list.map((x) => x.id), [a.id]);
  L.remove(a.id);
  assert.equal(L.list.length, 0);
  assert.deepEqual(ev, ['change', 'change', 'change', 'done:Read', 'change', 'change', 'change']);
});

test('sorted: open before done, then by due, then by creation; today: open and due by tonight', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  fc.assert(
    fc.property(fc.array(fc.record({ due: fc.option(fc.integer({ min: T0 - 864e5, max: T0 + 3 * 864e5 })), done: fc.boolean() }), { maxLength: 12 }), (rows) => {
      const L = make();
      rows.forEach((r, i) => L.list.push({ id: 'i' + i, text: 't', due: r.due, done: r.done, created: i }));
      const s = L.sorted();
      for (let i = 1; i < s.length; i++) {
        const p = s[i - 1],
          c = s[i];
        if (p.done && !c.done) return false;
        if (p.done === c.done && (p.due || 9e15) > (c.due || 9e15)) return false;
      }
      const end = new Date(T0);
      end.setHours(23, 59, 59, 999);
      const today = L.today();
      return s.length === rows.length && today.every((x) => !x.done && (!x.due || x.due <= end.getTime()));
    }),
    { numRuns: RUNS },
  );
});

test('check fires each reminder once, when it is due', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const L = make(),
    got = [];
  L.on('remind', (x) => got.push(x.text));
  L.add('Later', T0 + 60000);
  L.add('Done', T0 - 1).done = true;
  L.add('No time');
  L.check();
  assert.deepEqual(got, []);
  t.mock.timers.tick(60000);
  L.check();
  L.check();
  assert.deepEqual(got, ['Later']);
});

test('wake and bed routines fire once a day inside their window', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 3, 6, 59).getTime() });
  const L = make({ wake: '07:00', bed: '22:30' }),
    got = [];
  L.on('wake', () => got.push('wake')).on('bed', () => got.push('bed'));
  L.check();
  t.mock.timers.tick(60000);
  L.check();
  L.check();
  assert.deepEqual(got, ['wake']);
  t.mock.timers.tick(15.5 * 36e5); // 22:31
  L.check();
  assert.deepEqual(got, ['wake', 'bed']);
  t.mock.timers.tick(8.5 * 36e5); // next day 07:01
  L.check();
  assert.deepEqual(got, ['wake', 'bed', 'wake']);
});

test('a routine more than its window late does not fire; blank or broken times are ignored', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 3, 11, 0).getTime() });
  const L = make({ wake: '07:00', bed: 'nonsense' }),
    got = [];
  L.on('wake', () => got.push('wake')).on('bed', () => got.push('bed'));
  L.check();
  assert.deepEqual(got, []);
});

// Model test: random add / toggle / remove / clear-done / reload sequences against a plain array.
// "reload" saves through the real Store, reads it back from localStorage and rebuilds Tasks on it.
test('model: the task list matches a simple model through any edits and reloads', () => {
  load('store');
  const { mem } = require('./_env.js');
  const pickId = (real, i) => (real.list.length ? real.list[i % real.list.length].id : 'none');
  class Add {
    constructor(text, due) { Object.assign(this, { text, due }); }
    check() { return true; }
    run(m, r) {
      const t = r.t.add(this.text, this.due);
      m.push({ id: t.id, text: String(this.text).slice(0, 140), done: false, due: this.due || null });
    }
    toString() { return `add(${JSON.stringify(this.text)})`; }
  }
  class Toggle {
    constructor(i) { this.i = i; }
    check() { return true; }
    run(m, r) {
      const id = pickId(r.t, this.i);
      r.t.toggle(id);
      const x = m.find((y) => y.id === id);
      if (x) x.done = !x.done;
    }
    toString() { return `toggle(${this.i})`; }
  }
  class Remove {
    constructor(i) { this.i = i; }
    check() { return true; }
    run(m, r) {
      const id = pickId(r.t, this.i);
      r.t.remove(id);
      const k = m.findIndex((y) => y.id === id);
      if (k >= 0) m.splice(k, 1);
    }
    toString() { return `remove(${this.i})`; }
  }
  class ClearDone {
    check() { return true; }
    run(m, r) {
      r.t.clearDone();
      for (let k = m.length - 1; k >= 0; k--) if (m[k].done) m.splice(k, 1);
    }
    toString() { return 'clearDone'; }
  }
  class Reload {
    check() { return true; }
    run(m, r) {
      SW.Store.save(true);
      SW.Store.data = null;
      SW.Store.load();
      r.t = new SW.Tasks(SW.Store);
    }
    toString() { return 'reload'; }
  }
  const cmds = [
    fc.tuple(fc.string({ maxLength: 200 }), fc.option(fc.integer({ min: 1, max: 4e12 }), { nil: undefined })).map(([t, d]) => new Add(t, d)),
    fc.nat(50).map((i) => new Toggle(i)),
    fc.nat(50).map((i) => new Remove(i)),
    fc.constant(new ClearDone()),
    fc.constant(new Reload()),
  ];
  fc.assert(
    fc.property(fc.commands(cmds, { maxCommands: 40 }), (seq) => {
      mem.clear();
      SW.Store.load();
      SW.Store.save = function (now) {
        if (now) localStorage.setItem('sparkwire-companion-v1', JSON.stringify(this.data));
      };
      const model = [],
        real = { t: new SW.Tasks(SW.Store) };
      fc.modelRun(() => ({ model, real }), seq);
      const got = real.t.list.map((x) => ({ id: x.id, text: x.text, done: x.done, due: x.due }));
      assert.deepEqual(got, model);
    }),
    { numRuns: RUNS },
  );
});
