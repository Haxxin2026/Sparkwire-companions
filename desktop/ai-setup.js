/* One-click setup for the free AI on this computer (Ollama). Nobody has to touch Terminal:
   1. If Ollama is already running, use it.
   2. If it's installed but not running (Ollama.app, Homebrew, the Windows app, or the copy Gloo set up), start it.
   3. Otherwise download it from Ollama's own GitHub release, check it against the release's sha256 list, and
      install it: on Mac, the command-line version unpacks into Gloo's own folder (no password, no dialogs);
      on Windows, Ollama's installer runs silently for this user (no admin).
   4. Download a model sized for this computer: gemma3:4b (reads the screen too), or gemma3:1b with under 8 GB of memory.
   Progress goes to the page through onProgress({ phase, pct, done, total, text }). */
const { app, net } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const ai = require('./ai.js');

// the download source can only be swapped for tests (never in the installed app)
const REL = (!app.isPackaged && process.env.GLOO_OLLAMA_REL) || 'https://github.com/ollama/ollama/releases/latest/download/';
const GB = 1024 ** 3;
const PLAT = process.env.GLOO_TEST_PLATFORM || process.platform, // tests run the Mac path on Linux
  MAC = PLAT === 'darwin',
  WIN = PLAT === 'win32';
let child = null,
  job = null,
  last = null;
const listeners = new Set();

const home = () => path.join(app.getPath('userData'), 'ollama');
const exists = (p) => {
  try {
    return !!p && fs.existsSync(p);
  } catch (e) {
    return false;
  }
};

// the biggest model this computer runs comfortably: all gemma3, which can also look at pictures (except 1b)
function model() {
  const m = os.totalmem();
  return m < 7.5 * GB ? 'gemma3:1b' : m >= 23 * GB ? 'gemma3:12b' : 'gemma3:4b'; // 12b: much smarter, needs ~9 GB free
}
// rough download sizes, shown before you agree
function plan() {
  const m = model(),
    mGB = m === 'gemma3:1b' ? 0.8 : m === 'gemma3:12b' ? 8.1 : 3.3,
    appGB = MAC ? 0.2 : WIN ? 1.6 : 0;
  return { model: m, gb: Math.round((mGB + appGB) * 10) / 10, supported: MAC || WIN };
}

// a copy Gloo downloaded earlier (searches a couple of levels: the archive layout can change between releases)
function ourBin() {
  const name = WIN ? 'ollama.exe' : 'ollama';
  const walk = (dir, depth) => {
    let list = [];
    try {
      list = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      return '';
    }
    for (const e of list) if (e.isFile() && e.name === name) return path.join(dir, e.name);
    if (depth > 0)
      for (const e of list)
        if (e.isDirectory()) {
          const f = walk(path.join(dir, e.name), depth - 1);
          if (f) return f;
        }
    return '';
  };
  return walk(home(), 2);
}
// an Ollama the person installed themselves
function installed() {
  if (MAC && !process.env.GLOO_TEST_PLATFORM) {
    const apps = ['/Applications/Ollama.app', path.join(os.homedir(), 'Applications/Ollama.app')].find(exists);
    if (apps) return { app: apps };
    const bin = ['/opt/homebrew/bin/ollama', '/usr/local/bin/ollama'].find(exists);
    if (bin) return { bin };
  }
  if (WIN) {
    const dir = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama');
    if (exists(path.join(dir, 'ollama app.exe'))) return { app: path.join(dir, 'ollama app.exe') };
    if (exists(path.join(dir, 'ollama.exe'))) return { bin: path.join(dir, 'ollama.exe') };
  }
  const own = ourBin();
  return own ? { bin: own, own: true } : null;
}

async function up() {
  return (await ai.status('', true)).running;
}
async function waitUp(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await up()) return true;
    await new Promise((r) => setTimeout(r, 700));
  }
  return false;
}

// start Ollama if it's on this computer but not running. Returns true once it answers.
async function start() {
  if (await up()) return true;
  const it = installed();
  if (!it) return false;
  try {
    if (it.app && MAC) spawn('open', ['-gja', it.app], { stdio: 'ignore' }).unref();
    else if (it.app) spawn(it.app, [], { detached: true, stdio: 'ignore' }).unref();
    else if (!child || child.exitCode != null) {
      // runs only while Gloo does; models are kept in the usual place (~/.ollama), shared with any later Ollama install
      child = spawn(it.bin, ['serve'], {
        stdio: 'ignore',
        windowsHide: true,
        env: Object.assign({}, process.env, { OLLAMA_HOST: new URL(ai.BASE).host }),
      });
      child.on('error', () => (child = null));
    }
  } catch (e) {
    return false;
  }
  return waitUp(25000);
}
function stop() {
  if (child && child.exitCode == null) child.kill();
  child = null;
}

function emit(p) {
  last = p;
  listeners.forEach((fn) => {
    try {
      fn(p);
    } catch (e) {}
  });
}

async function download(url, dest, onBytes) {
  const res = await net.fetch(url);
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0,
    hash = crypto.createHash('sha256'),
    out = fs.createWriteStream(dest),
    reader = res.body.getReader();
  let done = 0;
  try {
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      hash.update(value);
      done += value.length;
      if (!out.write(Buffer.from(value))) await new Promise((r) => out.once('drain', r));
      onBytes(done, total);
    }
  } finally {
    await new Promise((r) => out.end(r));
  }
  return hash.digest('hex');
}
async function expectedSha(file) {
  const res = await net.fetch(REL + 'sha256sum.txt');
  if (!res.ok) throw new Error('Could not check the download');
  const line = (await res.text()).split('\n').find((l) => l.trim().endsWith(file));
  if (!line) throw new Error('Could not check the download');
  return line.trim().split(/\s+/)[0].toLowerCase();
}
function freeGB(dir) {
  try {
    const s = fs.statfsSync(dir);
    return (s.bavail * s.bsize) / GB;
  } catch (e) {
    return Infinity;
  }
}
const run = (cmd, args, timeout) =>
  new Promise((res, rej) => execFile(cmd, args, { timeout, windowsHide: true }, (err) => (err ? rej(err) : res())));

async function installOllama() {
  const file = MAC ? 'ollama-darwin.tgz' : 'OllamaSetup.exe',
    tmp = path.join(app.getPath('temp'), 'gloo-' + file);
  const want = await expectedSha(file);
  emit({ phase: 'app', pct: 0, text: 'Downloading the AI app…' });
  const got = await download(REL + file, tmp, (done, total) =>
    emit({ phase: 'app', pct: total ? Math.round((done / total) * 100) : 0, done, total, text: 'Downloading the AI app…' }),
  );
  if (got !== want) {
    fs.rmSync(tmp, { force: true });
    throw new Error('The download was damaged. Try again.');
  }
  emit({ phase: 'install', pct: 100, text: 'Installing…' });
  if (MAC) {
    fs.rmSync(home(), { recursive: true, force: true });
    fs.mkdirSync(home(), { recursive: true });
    await run('tar', ['-xzf', tmp, '-C', home()], 120000);
  } else {
    // Ollama's own installer, for this user only: no admin prompt, no windows
    await run(tmp, ['/VERYSILENT', '/NORESTART', '/SUPPRESSMSGBOXES', '/SP-'], 15 * 60000);
  }
  fs.rmSync(tmp, { force: true });
}

async function pull(name) {
  emit({ phase: 'model', pct: 0, text: 'Downloading the AI model…' });
  const res = await net.fetch(ai.BASE + '/api/pull', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: name, stream: true }),
  });
  if (!res.ok || !res.body) throw new Error('The AI app didn’t answer');
  const parts = {},
    reader = res.body.getReader(),
    dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const j = JSON.parse(line);
      if (j.error) throw new Error(j.error);
      if (j.digest && j.total) parts[j.digest] = { total: j.total, completed: j.completed || 0 };
      const total = Object.values(parts).reduce((a, p) => a + p.total, 0),
        got = Object.values(parts).reduce((a, p) => a + p.completed, 0);
      if (total)
        emit({ phase: 'model', pct: Math.min(99, Math.round((got / total) * 100)), done: got, total, text: 'Downloading the AI model…' });
      if (j.status === 'success') return;
    }
  }
}

async function setup() {
  if (!(MAC || WIN)) throw new Error('Automatic setup works on Mac and Windows');
  emit({ phase: 'start', pct: 0, text: 'Getting ready…' });
  if (!(await start())) {
    const need = plan().gb + 1;
    if (freeGB(app.getPath('userData')) < need) throw new Error(`Not enough free space. The AI needs about ${Math.ceil(need)} GB.`);
    await installOllama();
    emit({ phase: 'install', pct: 100, text: 'Starting the AI…' });
    if (!(await start())) throw new Error('The AI app was installed but didn’t start. Restart your computer and try again.');
  }
  const st = await ai.status('', true);
  // nothing yet, or only a model that can't look at your work (like a small text-only one): get the right one
  if (!st.model || (!st.vision && model() !== 'gemma3:1b')) await pull(model());
  const fin = await ai.status('', true);
  if (!fin.model) throw new Error('The AI model didn’t finish downloading. Try again.');
  emit({ phase: 'done', pct: 100, text: 'Ready', model: fin.model });
  return { ok: true, model: fin.model, vision: fin.vision };
}

// one setup at a time; asking again while it runs joins the same one
function begin() {
  if (!job)
    job = setup()
      .catch((e) => {
        emit({ phase: 'error', pct: 0, text: e.message || String(e) });
        return { ok: false, err: e.message || String(e) };
      })
      .finally(() => (job = null));
  return job;
}

module.exports = {
  begin,
  start,
  stop,
  plan,
  running: () => !!job,
  last: () => last,
  onProgress: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
  installed: () => !!installed(),
  _test: { model, plan },
};
