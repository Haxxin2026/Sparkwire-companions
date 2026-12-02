/* One-click AI setup, end to end, with nothing real: a fake GitHub release serves a fake "ollama" (a small Node
   script that acts like Ollama), and Gloo has to download it, check its sha256, unpack it, start it and pull a model.
   Usage: node tools/test-ai-setup.js */
const http = require('http'),
  fs = require('fs'),
  os = require('os'),
  path = require('path'),
  crypto = require('crypto'),
  { execFileSync } = require('child_process'),
  Module = require('module');
let fail = 0,
  n = 0;
const eq = (name, got, want) => {
  n++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    fail++;
    console.log('FAIL', name, '\n   want', JSON.stringify(want), '\n   got ', JSON.stringify(got));
  }
};
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gloo-ai-')),
    port = 20000 + Math.floor(Math.random() * 20000);
  // the fake Ollama: answers like the real one, and "pulls" a model in a few progress steps
  const pkg = path.join(tmp, 'pkg');
  fs.mkdirSync(pkg);
  fs.writeFileSync(
    path.join(pkg, 'ollama'),
    `#!/usr/bin/env node
if (process.argv[2] !== 'serve') process.exit(1);
const [host, port] = process.env.OLLAMA_HOST.split(':');
let models = [];
require('http').createServer((q, s) => {
  let b = ''; q.on('data', (c) => (b += c)); q.on('end', () => {
    if (q.url === '/api/tags') return s.end(JSON.stringify({ models }));
    if (q.url === '/api/show') return s.end(JSON.stringify({ capabilities: ['completion', 'vision'] }));
    if (q.url === '/api/pull') {
      const m = JSON.parse(b).model; let i = 0;
      const t = setInterval(() => {
        if (i < 4) s.write(JSON.stringify({ status: 'pulling', digest: 'sha256:a', total: 400, completed: ++i * 100 }) + '\\n');
        else { models = [{ name: m }]; s.end(JSON.stringify({ status: 'success' }) + '\\n'); clearInterval(t); }
      }, 20);
      return;
    }
    s.statusCode = 404; s.end('{}');
  });
}).listen(+port, host);
`,
    { mode: 0o755 },
  );
  const tgz = path.join(tmp, 'ollama-darwin.tgz');
  execFileSync('tar', ['-czf', tgz, '-C', pkg, 'ollama']);
  let sha = crypto.createHash('sha256').update(fs.readFileSync(tgz)).digest('hex'),
    tgzHits = 0;
  const rel = http.createServer((q, s) => {
    if (q.url === '/sha256sum.txt') return s.end(`${'0'.repeat(64)}  ./Ollama.dmg\n${sha}  ./ollama-darwin.tgz\n`);
    if (q.url === '/ollama-darwin.tgz') {
      tgzHits++;
      const b = fs.readFileSync(tgz);
      s.writeHead(200, { 'content-length': b.length });
      return s.end(b);
    }
    s.statusCode = 404;
    s.end();
  });
  await new Promise((r) => rel.listen(0, '127.0.0.1', r));

  process.env.GLOO_TEST_PLATFORM = 'darwin';
  process.env.GLOO_OLLAMA = 'http://127.0.0.1:' + port;
  process.env.GLOO_OLLAMA_REL = `http://127.0.0.1:${rel.address().port}/`;
  const load = Module._load;
  Module._load = function (r, ...rest) {
    if (r === 'electron')
      return { net: { fetch: (...a) => fetch(...a) }, app: { getPath: (k) => path.join(tmp, k === 'temp' ? 'tmp' : 'user') } };
    return load.call(this, r, ...rest);
  };
  fs.mkdirSync(path.join(tmp, 'tmp'));
  fs.mkdirSync(path.join(tmp, 'user'));
  const S = require('../desktop/ai-setup.js');

  eq('nothing installed yet', S.installed(), false);
  eq('plan has a size', S.plan().gb > 0 && S.plan().supported, true);
  // a damaged download is refused
  const realSha = sha;
  sha = 'f'.repeat(64);
  const bad = await S.begin();
  eq('damaged download refused', [bad.ok, /damaged/.test(bad.err)], [false, true]);
  eq('nothing left behind', S.installed(), false);
  sha = realSha;

  const seen = [];
  const off = S.onProgress((p) => seen.push(p.phase + ':' + p.pct));
  const [a, b] = await Promise.all([S.begin(), S.begin()]); // asking twice joins the same setup
  off();
  eq('setup ok', a.ok, true);
  eq('same job', a === b, true);
  eq('model pulled', a.model, S._test.model());
  eq('downloaded once', tgzHits, 2); // once for the damaged try, once now
  eq(
    'went through every phase',
    ['app', 'install', 'model', 'done'].every((ph) => seen.some((x) => x.startsWith(ph + ':'))),
    true,
  );
  eq(
    'model progress climbs',
    seen
      .filter((x) => x.startsWith('model:'))
      .map((x) => +x.split(':')[1])
      .some((v) => v >= 75),
    true,
  );
  eq('installed now', S.installed(), true);

  // Gloo restarts: Ollama is installed but stopped. Setup again starts it without downloading anything.
  S.stop();
  await new Promise((r) => setTimeout(r, 300));
  const again = await S.begin();
  eq('restart: ok without a new download', [again.ok, tgzHits], [true, 2]);
  S.stop();
  rel.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fail ? `\n${fail} of ${n} failing` : `All ${n} AI setup checks passed`);
  process.exit(fail ? 1 : 0);
})();
