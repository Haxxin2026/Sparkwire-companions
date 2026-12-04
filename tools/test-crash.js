/* Crash-proofing checks: the local error log (scrubbing, rotation, rate limit), atomic file writes, the crash-safe
   state copy in core/store.js, overlay recovery in desktop/resilience.js, the page's crashguard and the bridge file.
   Usage: node tools/test-crash.js */
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  vm = require('vm'),
  http = require('http'),
  { EventEmitter } = require('events');

let fail = 0,
  n = 0;
const ok = (name, cond, extra) => {
  n++;
  if (!cond) {
    fail++;
    console.log('FAIL', name, extra !== undefined ? '\n   got ' + JSON.stringify(extra) : '');
  }
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gloo-crash-test-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  /* ---------- log.js: no personal data, bounded size ---------- */
  const Log = require('../desktop/log.js');
  const s1 = Log.scrub('Plan “Write my history essay” failed for "Home - YouTube" at https://www.youtube.com/watch?v=abc');
  ok('scrub drops goal', !s1.includes('history essay'), s1);
  ok('scrub drops window title', !s1.includes('YouTube'), s1);
  ok('scrub drops url', !s1.includes('watch?v') && s1.includes('<url>'), s1);
  ok('scrub drops email', !Log.scrub('mail me at sam.lee@school.edu').includes('sam.lee'));
  ok('scrub drops home dir', !Log.scrub('ENOENT ' + path.join(os.homedir(), 'Documents', 'Diary.txt')).includes(os.homedir()));
  ok('scrub keeps property name', Log.scrub("Cannot read properties of undefined (reading 'steps')").includes("(reading 'steps')"));
  ok('scrub keeps code location', Log.scrub('at frame (file://' + path.resolve(__dirname, '..', 'desktop', 'overlay.js') + ':12:3)').includes('<app>/desktop/overlay.js:12:3'));
  ok("scrub single quotes", !Log.scrub("Unexpected token 'M', \"My goal\" is not valid JSON").includes('My goal'));
  ok('scrub one line, capped', Log.scrub('a\nb\n' + 'x'.repeat(1000), 100).length <= 101 && !Log.scrub('a\nb').includes('\n'));

  const dir = tmp();
  const log = Log.create(dir, { maxBytes: 2000, perMinute: 1000 });
  const err = new Error('Could not plan "Finish chemistry lab report"');
  log.error('overlay', err);
  const text = fs.readFileSync(log.file, 'utf8');
  ok('log written', text.includes('error overlay: Error: Could not plan "…"'), text.split('\n')[0]);
  ok('log has stack', /\n {4}at /.test(text));
  ok('log has no goal', !text.includes('chemistry'));
  for (let i = 0; i < 200; i++) log.warn('main', 'line ' + i);
  ok('log rotated', fs.existsSync(log.old));
  ok('log bounded', fs.statSync(log.file).size < 2400 && fs.statSync(log.old).size < 2400, [fs.statSync(log.file).size]);
  const limited = Log.create(tmp(), { perMinute: 5 });
  for (let i = 0; i < 50; i++) limited.error('storm', 'again');
  ok('log rate limited', fs.readFileSync(limited.file, 'utf8').trim().split('\n').length === 5);

  /* ---------- safefs.js: temp file, then rename ---------- */
  const { writeAtomic, readJSON } = require('../desktop/safefs.js');
  const d2 = tmp(),
    f = path.join(d2, 'state.json');
  writeAtomic(f, JSON.stringify({ a: 1 }));
  writeAtomic(f, JSON.stringify({ a: 2 }), { mode: 0o600 });
  ok('atomic overwrite', readJSON(f).a === 2);
  ok('atomic leaves no temp files', fs.readdirSync(d2).length === 1, fs.readdirSync(d2));
  let threw = false;
  try {
    writeAtomic(path.join(d2, 'missing', 'x.json'), '{}');
  } catch (e) {
    threw = true;
  }
  ok('atomic failure throws', threw);
  ok('atomic failure leaves nothing', fs.readdirSync(d2).length === 1);
  // a crash mid-write leaves only a stray temp file; the real file is still whole
  fs.writeFileSync(path.join(d2, '.state.json.123.1.tmp'), '{"a":');
  ok('crash mid-write keeps old file', readJSON(f).a === 2);
  ok('damaged file gives fallback', readJSON(path.join(d2, '.state.json.123.1.tmp'), 'fb') === 'fb');

  /* ---------- core/store.js: crash-safe copy, flush on close, no pointless writes ---------- */
  function loadStore(local, file) {
    const ls = new Map(local == null ? [] : [['sparkwire-companion-v1', local]]);
    const sent = [];
    const win = new EventEmitter();
    const ctx = {
      SW: {},
      localStorage: {
        getItem: (k) => (ls.has(k) ? ls.get(k) : null),
        setItem: (k, v) => ls.set(k, String(v)),
        removeItem: (k) => ls.delete(k),
      },
      setTimeout,
      clearTimeout,
      addEventListener: (ev, fn) => win.on(ev, fn),
      desk: { stateBackup: { load: () => file || '', save: (json, now) => sent.push({ json, now }) } },
    };
    ctx.window = ctx;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'core', 'store.js'), 'utf8'), ctx);
    return { Store: ctx.SW.Store, ls, sent, win };
  }
  let t = loadStore(JSON.stringify({ name: 'Local', savedAt: 100 }), JSON.stringify({ name: 'File', savedAt: 200 }));
  ok('newer file copy wins', t.Store.load().name === 'File');
  t = loadStore(JSON.stringify({ name: 'Local', savedAt: 300 }), JSON.stringify({ name: 'File', savedAt: 200 }));
  ok('newer localStorage wins', t.Store.load().name === 'Local');
  t = loadStore('{"name":"Lo', JSON.stringify({ name: 'File', savedAt: 1 }));
  ok('damaged localStorage falls back to file', t.Store.load().name === 'File');
  t = loadStore(JSON.stringify({ name: 'Local' }), '{broken');
  ok('damaged file is ignored', t.Store.load().name === 'Local');
  t = loadStore(null, '');
  ok('nothing saved gives defaults', t.Store.load().name === 'Gloo');
  t.Store.save(true);
  ok('save(true) writes now', t.ls.has('sparkwire-companion-v1') && t.sent.length === 1 && t.sent[0].now === true);
  t.Store.data.lastSeen = Date.now() + 5;
  t.Store.save();
  await sleep(350);
  ok('lastSeen-only save skipped', t.sent.length === 1, t.sent.length);
  t.Store.data.name = 'Blob';
  t.Store.save();
  await sleep(350);
  ok('real change saved', t.sent.length === 2 && JSON.parse(t.sent[1].json).name === 'Blob');
  t.Store.data.name = 'Quitter';
  t.Store.save();
  t.win.emit('pagehide');
  ok('pending save flushed on close', JSON.parse(t.ls.get('sparkwire-companion-v1')).name === 'Quitter' && t.sent.length === 3);

  /* ---------- crashguard.js: errors logged, screen let go, restart after a storm ---------- */
  {
    const logged = [],
      recovers = [];
    let released = 0;
    const w = new EventTarget();
    w.desk = { logError: (o) => logged.push(o), recover: (why) => recovers.push(why) };
    w.SW = { release: () => released++ };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'desktop', 'crashguard.js'), 'utf8'), { window: w, Date });
    const fire = (e) => {
      const ev = new Event('error');
      ev.error = e;
      w.dispatchEvent(ev);
    };
    fire(new TypeError('boom'));
    ok('page error logged', logged.length === 1 && logged[0].name === 'TypeError' && logged[0].stack.includes('test-crash'));
    ok('page error lets go of the screen', released === 1);
    const rej = new Event('unhandledrejection');
    rej.reason = 'nope';
    w.dispatchEvent(rej);
    ok('rejection logged', logged.length === 2 && logged[1].name === 'Rejection');
    for (let i = 0; i < 30; i++) fire(new Error('again'));
    ok('error storm asks for one restart', recovers.length === 1, recovers);
  }

  /* ---------- resilience.js: recovery from a crashed or hung overlay page ---------- */
  {
    const ud = tmp();
    const app = new EventEmitter();
    app.getPath = () => ud;
    const ipc = new EventEmitter();
    const R = require('../desktop/resilience.js').init(app, ipc, { hangMs: 300 });
    const wc = new EventEmitter();
    let reloads = 0,
      hidden = 0,
      resets = 0,
      ignore = [];
    wc.reload = () => reloads++;
    let crashed = 0;
    wc.forcefullyCrashRenderer = () => crashed++;
    const win = new EventEmitter();
    Object.assign(win, {
      webContents: wc,
      isDestroyed: () => false,
      setIgnoreMouseEvents: (v, o) => ignore.push([v, !!(o && o.forward)]),
      hide: () => hidden++,
    });
    const guard = R.watchOverlay(win, { reset: () => resets++, hidden: () => {} });
    wc.emit('unresponsive');
    ok('hung page lets clicks through', ignore.length === 1 && ignore[0][0] === true && ignore[0][1] === true);
    wc.emit('responsive');
    await sleep(400);
    ok('page that recovers is left alone', crashed === 0);
    wc.emit('unresponsive');
    await sleep(400);
    ok('page hung 5 s is restarted', crashed === 1);
    wc.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 11 });
    ok('crash resets input and wall at once', resets === 1 && ignore.length === 3);
    await sleep(500);
    ok('crashed page reloads', reloads === 1);
    wc.emit('render-process-gone', {}, { reason: 'killed', exitCode: 9 });
    await sleep(450);
    wc.emit('render-process-gone', {}, { reason: 'oom', exitCode: 1 });
    await sleep(450);
    ok('reloads up to 3 times a minute', reloads === 3);
    wc.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 11 });
    await sleep(450);
    ok('then gives up and hides', reloads === 3 && hidden === 1 && guard.gaveUp);
    guard.revive();
    ok('showing Gloo again gives it a fresh start', reloads === 4 && !guard.gaveUp);
    ipc.emit('overlay-recover', { sender: {} }, 'errors');
    await sleep(450);
    ok('restart requests from other windows are ignored', reloads === 4);
    ipc.emit('overlay-recover', { sender: wc }, 'errors');
    await sleep(450);
    ok('page can ask for a restart', reloads === 5);
    const logText = fs.readFileSync(path.join(ud, 'logs', 'gloo.log'), 'utf8');
    ok('crashes are logged', logText.includes('render-process-gone: crashed (exit 11)'));
    ipc.emit('log-error', {}, { where: 'overlay', name: 'Error', message: 'bad step "Read chapter 4 of Gatsby"', stack: '' });
    ok('page errors are logged without the goal', !fs.readFileSync(path.join(ud, 'logs', 'gloo.log'), 'utf8').includes('Gatsby'));
    const json = JSON.stringify({ name: 'Gloo', savedAt: 5 });
    ipc.emit('state-save', { sender: wc }, json, true);
    const ev = { sender: wc };
    ipc.emit('state-load', ev);
    ok('state copy saved and read back', ev.returnValue === json);
    ok('state copy is private', (fs.statSync(R.stateFile).mode & 0o777) === 0o600);
    ipc.emit('state-save', { sender: wc }, 'not json', true);
    ipc.emit('state-load', ev);
    ok('junk is not saved', ev.returnValue === json);
    ipc.emit('state-save', { sender: {} }, JSON.stringify({ name: 'Intruder' }), true);
    ipc.emit('state-load', ev);
    ok('other windows cannot write the state copy', ev.returnValue === json);
    const other = { sender: {} };
    ipc.emit('state-load', other);
    ok('other windows cannot read the state copy', other.returnValue === '');
    ipc.emit('state-save', { sender: wc }, JSON.stringify({ name: 'Later' }));
    R.flushState();
    ipc.emit('state-load', ev);
    ok('flush on quit writes the pending copy', JSON.parse(ev.returnValue).name === 'Later');
  }

  /* ---------- bridge.js: private file, answers on close, never deletes another copy's file ---------- */
  {
    const bd = tmp();
    process.env.GLOO_HOME = bd;
    const bridge = require('../desktop/bridge.js');
    bridge.start(() => {});
    await sleep(200);
    const info = JSON.parse(fs.readFileSync(bridge.FILE, 'utf8'));
    ok('bridge file private', (fs.statSync(bridge.FILE).mode & 0o777) === 0o600);
    const answer = new Promise((res) => {
      const req = http.request(
        { host: '127.0.0.1', port: info.port, path: '/rpc', method: 'POST', headers: { authorization: 'Bearer ' + info.token } },
        (r) => {
          let b = '';
          r.on('data', (c) => (b += c));
          r.on('end', () => res(b));
        },
      );
      req.on('error', () => res(''));
      req.end(JSON.stringify({ method: 'status' }));
    });
    await sleep(150);
    ok('request waits for the page', bridge._pending.size === 1);
    fs.writeFileSync(bridge.FILE, JSON.stringify({ port: 1, token: 'someone-else', pid: 1 }));
    bridge.stop();
    ok('waiting request answered on close', (await answer).includes('closing'));
    ok('no timers left', bridge._pending.size === 0);
    ok("another copy's bridge file is kept", fs.existsSync(bridge.FILE));
  }

  console.log(fail ? `${fail} of ${n} crash checks FAILED` : `All ${n} crash checks passed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
