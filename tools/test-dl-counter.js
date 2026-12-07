// Tests for the cookie-free download counter (cloudflare/dl-counter). Uses node:sqlite as a stand-in for D1.
// Needs Node 22.5+; skipped (exit 0) on older Node. Usage: node tools/test-dl-counter.js
let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch (e) {
  console.log('test-dl-counter: skipped (node:sqlite needs Node 22.5+)');
  process.exit(0);
}
const fs = require('fs'),
  path = require('path'),
  assert = require('assert');
const dir = path.join(__dirname, '..', 'cloudflare', 'dl-counter');

// minimal D1-compatible wrapper
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(path.join(dir, 'schema.sql'), 'utf8'));
  return {
    raw: db,
    prepare(sql) {
      let args = [];
      const st = db.prepare(sql);
      return {
        bind(...a) {
          args = a;
          return this;
        },
        async run() {
          const r = st.run(...args);
          return { meta: { changes: Number(r.changes) } };
        },
        async all() {
          return { results: st.all(...args).map((r) => ({ ...r })) };
        },
      };
    },
  };
}

(async () => {
  const W = await import(path.join(dir, 'src', 'worker.js'));
  const worker = W.default;
  let n = 0;
  const ok = (c, m) => {
    assert.ok(c, m);
    n++;
  };
  const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
  const t1 = new Date('2026-12-04T10:00:00Z'),
    t2 = new Date('2026-12-05T10:00:00Z');

  // unique per day per platform
  const db = d1();
  ok((await W.count(db, 's', 'mac', '1.2.3.4', UA, t1)) === 'new', 'first visit is new');
  ok((await W.count(db, 's', 'mac', '1.2.3.4', UA, t1)) === 'repeat', 'same visitor same day is a repeat');
  ok((await W.count(db, 's', 'mac', '5.6.7.8', UA, t1)) === 'new', 'other IP is new');
  ok((await W.count(db, 's', 'windows', '1.2.3.4', UA, t1)) === 'new', 'other platform counted separately');
  ok((await W.count(db, 's', 'mac', '1.2.3.4', UA, t2)) === 'new', 'next day counts again');
  let s = await W.stats(db);
  const row = (d, p) => s.find((r) => r.day === d && r.platform === p);
  ok(row('2026-12-04', 'mac').hits === 3 && row('2026-12-04', 'mac').uniq === 2, 'mac day 1: 3 hits, 2 unique');
  ok(row('2026-12-04', 'windows').uniq === 1 && row('2026-12-05', 'mac').uniq === 1, 'other rows');

  // rejects
  ok((await W.count(db, 's', 'linux', '1.1.1.1', UA, t1)) === 'bad-platform', 'unknown platform ignored');
  ok((await W.count(db, 's', 'mac', '1.1.1.1', 'Googlebot/2.1', t1)) === 'bot', 'bots ignored');
  ok((await W.count(db, 's', 'mac', '1.1.1.1', '', t1)) === 'bot', 'empty UA ignored');

  // privacy: nothing but day/platform/code stored; code has no IP or UA in it; codes differ by day and salt
  const seen = db.raw.prepare('SELECT * FROM seen').all();
  const dump = JSON.stringify(seen) + JSON.stringify(db.raw.prepare('SELECT * FROM daily').all());
  ok(!dump.includes('1.2.3.4') && !dump.includes('Mozilla'), 'no IP or user agent stored');
  ok(Object.keys(seen[0]).sort().join() === 'day,h,p', 'seen has only day, p, h');
  const a = await W.visitorCode('s', '2026-12-04', '1.2.3.4', UA),
    b = await W.visitorCode('s', '2026-12-05', '1.2.3.4', UA),
    c = await W.visitorCode('t', '2026-12-04', '1.2.3.4', UA);
  ok(a !== b && a !== c && /^[0-9a-f]{32}$/.test(a), 'code changes with day and salt');

  // forget: only today and yesterday's codes survive, totals stay
  await W.count(db, 's', 'mac', '9.9.9.9', UA, new Date('2026-12-06T10:00:00Z'));
  await W.forget(db, new Date('2026-12-06T12:00:00Z'));
  const days = [...new Set(db.raw.prepare('SELECT day FROM seen').all().map((r) => r.day))].sort();
  ok(days.join() === '2026-12-05,2026-12-06', 'old codes deleted');
  ok((await W.stats(db)).length === 4, 'daily totals kept');

  // HTTP layer
  const env = { DB: d1(), SALT: 'x' };
  const req = (u, m = 'POST', h = {}) => new Request('https://c.example' + u, { method: m, headers: { 'user-agent': UA, 'cf-connecting-ip': '1.2.3.4', ...h } });
  let r = await worker.fetch(req('/hit?p=mac'), env);
  ok(r.status === 204 && r.headers.get('access-control-allow-origin') === '*', '/hit 204 + CORS');
  r = await worker.fetch(req('/stats', 'GET'), env);
  const j = await r.json();
  ok(j.daily.length === 1 && j.daily[0].uniq === 1, '/stats returns totals');
  ok(!JSON.stringify(j).includes('1.2.3.4'), '/stats has no IP');
  r = await worker.fetch(req('/hit?p=mac'), { DB: { prepare() { throw new Error('db down'); } }, SALT: 'x' });
  ok(r.status === 204, 'db failure never breaks the page');
  r = await worker.fetch(req('/hit?p=mac'), { DB: env.DB });
  ok(r.status === 500, 'missing SALT refuses to count');
  r = await worker.fetch(req('/nope', 'GET'), env);
  ok(r.status === 404, 'unknown path 404');

  // live dashboard: GitHub summary, hourly snapshots, /data and the page
  ok(W.platformOf('Gloo-win-x64.exe') === 'Windows' && W.platformOf('Gloo-mac-arm64.dmg') === 'Mac (Apple Silicon)' && W.platformOf('Gloo-mac-universal.dmg') === 'Mac (Universal)' && W.platformOf('Gloo-mac-x64.dmg') === 'Mac (Intel)', 'installer platforms');
  const gh = [
    { tag_name: 'v2', published_at: '2026-12-03T10:00:00Z', assets: [{ name: 'Gloo-mac-arm64.dmg', download_count: 10 }, { name: 'Gloo-win-x64.exe', download_count: 4 }, { name: 'latest-mac.yml', download_count: 99 }] },
    { tag_name: 'notes', published_at: null, assets: [] },
  ];
  const sum = W.summarize(gh);
  ok(sum.length === 1 && sum[0].assets.length === 2, 'only releases with installers, only .dmg/.exe');
  const t = W.totals(sum);
  ok(t.total === 14 && t.mac === 10 && t.win === 4, 'totals split Mac / Windows');
  const ddb = d1();
  await W.saveGithub(ddb, sum, new Date('2026-12-04T17:30:00Z'));
  gh[0].assets[0].download_count = 12;
  await W.saveGithub(ddb, W.summarize(gh), new Date('2026-12-04T17:45:00Z'));
  await W.saveGithub(ddb, W.summarize(gh), new Date('2026-12-04T18:05:00Z'));
  const dd = await W.dashData(ddb);
  ok(dd.hourly.length === 2 && dd.hourly[0].total === 16 && dd.hourly[0].hour === '2026-12-04T17:00Z', 'one snapshot per hour, latest wins');
  ok(dd.github.releases[0].assets[0].count === 12 && dd.github.at === '2026-12-04T18:05:00.000Z', 'latest GitHub copy kept');
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (u) => { calls++; ok(String(u).startsWith('https://api.github.com/repos/'), 'only GitHub is fetched'); return new Response(JSON.stringify(gh), { headers: { 'content-type': 'application/json' } }); };
  const env2 = { DB: d1(), SALT: 'x' };
  r = await worker.fetch(req('/data', 'GET'), env2);
  let dj = await r.json();
  ok(calls === 1 && dj.github.releases.length === 1 && dj.hourly.length === 1, '/data fetches GitHub when it has no copy yet');
  r = await worker.fetch(req('/data', 'GET'), env2);
  ok(calls === 1, '/data does not refetch a fresh copy');
  let waits = [];
  await worker.scheduled({}, env2, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  ok(calls === 2, 'hourly cron refreshes GitHub');
  globalThis.fetch = async () => new Response('rate limited', { status: 403 });
  waits = [];
  await worker.scheduled({}, env2, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  dj = await (await worker.fetch(req('/data', 'GET'), env2)).json();
  ok(dj.github.releases.length === 1, 'a GitHub failure keeps the last good copy');
  globalThis.fetch = realFetch;
  r = await worker.fetch(req('/', 'GET'), env2);
  const html = await r.text();
  ok(r.headers.get('content-type').startsWith('text/html') && html.includes('/dash.js') && /script-src 'self'/.test(r.headers.get('content-security-policy')), 'page served with a strict CSP');
  r = await worker.fetch(req('/dash.js', 'GET'), env2);
  const js = await r.text();
  ok(r.headers.get('content-type').startsWith('text/javascript') && js.includes("fetch('/data'") && !/innerHTML/.test(js), 'page script reads /data, no innerHTML');
  new Function(js); // parses
  ok(true, 'page script parses');

  // download pages: built with the counter ping only when a counter URL is set
  const tpl = fs.readFileSync(path.join(__dirname, '..', 'site', 'download', 'page.html'), 'utf8');
  ok(tpl.includes('{{COUNTER}}') && tpl.includes('sendBeacon'), 'download page has the beacon hook');

  console.log(`test-dl-counter: ${n} checks passed`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
