/* Goo's ears: runs desktop/bin/goo-listen (macOS speech recognition, see desktop/native/goo-listen.swift) only while
   you're talking to Goo, and passes what it hears to the page and the agent. One listen at a time; nothing is recorded
   or kept. create({ bin, onEvent }) -> { start(), stop(), cancel(), listening() } */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

// Where the helper lives: unpacked next to the app's asar when installed, desktop/bin when run from source.
function binPath(dir) {
  const unpacked = path.join(dir.replace(/app\.asar(?=[\\/]|$)/, 'app.asar.unpacked'), 'bin', 'goo-listen');
  return [unpacked, path.join(dir, 'bin', 'goo-listen')].find((p) => {
    try {
      return fs.statSync(p).isFile();
    } catch (e) {
      return false;
    }
  });
}

function create(opts) {
  let child = null,
    gotFinal = false;
  const emit = (e) => {
    try {
      opts.onEvent(e);
    } catch (err) {}
  };
  function start(locale) {
    if (child) return true;
    const bin = opts.bin || (process.platform === 'darwin' && binPath(opts.dir || __dirname));
    if (!bin) {
      emit({ t: 'error', code: 'no-ears' });
      return false;
    }
    gotFinal = false;
    const args = locale && /^[a-z]{2}(-[A-Z]{2})?$/.test(locale) ? [locale] : [];
    child = spawn(bin, args, { stdio: ['pipe', 'pipe', 'ignore'] });
    const me = child;
    let buf = '';
    me.stdout.on('data', (d) => {
      buf += d;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let e;
        try {
          e = JSON.parse(line);
        } catch (err) {
          continue;
        }
        if (!e || typeof e.t !== 'string') continue;
        if (e.t === 'final') gotFinal = true;
        if (e.t === 'level') e.v = Math.max(0, Math.min(1, Number(e.v) || 0));
        if (typeof e.text === 'string') e.text = e.text.slice(0, 1000);
        if (e.t !== 'end') emit(e);
      }
    });
    const done = () => {
      if (child === me) child = null;
      if (!gotFinal) emit({ t: 'final', text: '' });
      emit({ t: 'end' });
    };
    me.on('error', () => (emit({ t: 'error', code: 'no-ears' }), done()));
    me.on('exit', done);
    // never listen forever, even if the helper hangs
    setTimeout(() => me.exitCode == null && me.kill('SIGKILL'), 35000).unref();
    return true;
  }
  // "I'm done talking": the helper sends what it heard and exits
  function stop() {
    if (child && child.stdin.writable) child.stdin.write('stop\n');
  }
  // throw it away (Esc): nothing is sent on
  function cancel() {
    if (!child) return;
    gotFinal = true;
    child.kill('SIGTERM');
  }
  return { start, stop, cancel, listening: () => !!child };
}

module.exports = { create, binPath };
