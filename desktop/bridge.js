/* Local bridge between the Gloo app and the "Gloo for Claude" desktop extension.
   Listens on 127.0.0.1 only, on a random port, and every request needs a secret token that is written to a file
   only your user account can read (~/.sparkwire-companions/bridge.json). Browser pages can't use it (requests with an
   Origin header are refused). Claude's requests are passed to the overlay page, which does the work and answers. */
const http = require('http'),
  crypto = require('crypto'),
  fs = require('fs'),
  os = require('os'),
  path = require('path');
const { writeAtomic } = require('./safefs');
// GLOO_HOME moves the token file (tests), so a test run never replaces the real app's token
const DIR = path.join(process.env.GLOO_HOME || os.homedir(), '.sparkwire-companions'),
  FILE = path.join(DIR, 'bridge.json');
let server = null,
  token = null,
  forward = null,
  enabled = true;
const pending = new Map();

function json(res, code, obj) {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

// constant-time compare, so the token can't be guessed byte by byte from response timing
function sameToken(got, want) {
  const a = Buffer.from(String(got || '')),
    b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function start(fwd) {
  forward = fwd;
  token = crypto.randomBytes(24).toString('hex');
  server = http.createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/rpc') return json(res, 404, { error: 'not found' });
    if (req.headers.origin) return json(res, 403, { error: 'forbidden' });
    if (!sameToken(req.headers.authorization, 'Bearer ' + token)) return json(res, 401, { error: 'unauthorized' });
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > 100000) req.destroy(); /* requests are small; screenshot answers go the other way */
    });
    req.on('end', () => {
      let msg;
      try {
        msg = JSON.parse(body);
      } catch (e) {
        return json(res, 400, { error: 'bad json' });
      }
      if (!enabled) return json(res, 200, { error: 'The Claude connection is turned off in Gloo’s settings (Settings → AI helpers).' });
      const id = crypto.randomUUID();
      const t = setTimeout(() => {
        pending.delete(id);
        json(res, 200, { error: 'Gloo didn’t answer in time. Is the app still open?' });
      }, 8000);
      pending.set(id, { res, t });
      forward({ id, method: String(msg.method || ''), params: msg.params && typeof msg.params === 'object' ? msg.params : {} });
    });
  });
  server.listen(0, '127.0.0.1', () => {
    try {
      fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
      fs.chmodSync(DIR, 0o700); // mode only applies when a file is created: tighten an older folder/file too
      writeAtomic(FILE, JSON.stringify({ port: server.address().port, token, pid: process.pid }), { mode: 0o600 });
      fs.chmodSync(FILE, 0o600);
    } catch (e) {
      /* extension will report that Gloo isn't reachable */
    }
  });
}
function resolve(msg) {
  const p = pending.get(msg && msg.id);
  if (!p) return;
  clearTimeout(p.t);
  pending.delete(msg.id);
  json(p.res, 200, msg.error ? { error: String(msg.error) } : { result: msg.result });
}
function stop() {
  // answer whatever is still waiting, and free its timer
  for (const [id, p] of pending) {
    clearTimeout(p.t);
    try {
      json(p.res, 200, { error: 'Gloo is closing.' });
    } catch (e) {}
    pending.delete(id);
  }
  try {
    if (server) server.close();
  } catch (e) {}
  server = null;
  // only our own file: a newer Gloo (or a second copy) may have written its port and token there since
  try {
    const cur = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (cur && cur.token === token) fs.unlinkSync(FILE);
  } catch (e) {}
}
function setEnabled(v) {
  enabled = !!v;
}
module.exports = { start, resolve, stop, setEnabled, _pending: pending, FILE };
