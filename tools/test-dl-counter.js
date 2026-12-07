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

  // ---- /get/<platform>: count (people and bots apart), then 302 to the newest release file ----
  const GH = 'https://github.com/Haxxin2026/Sparkwire-companions/releases/latest/download/';
  const NAV = { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', 'sec-fetch-user': '?1' };
  const genv = { DB: d1(), SALT: 'x' };
  const get = async (u, h = {}, m = 'GET', e = genv, cf) => {
    const waits = [];
    const rq = new Request('https://c.example' + u, { method: m, headers: { 'user-agent': UA, 'cf-connecting-ip': '1.2.3.4', ...h } });
    if (cf) Object.defineProperty(rq, 'cf', { value: cf });
    const res = await worker.fetch(rq, e, { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    return res;
  };
  const rows = async (e = genv) => (await W.getStats(e.DB)).filter((x) => x.day === W.day());
  const sumOf = (rs, kind, f = 'hits') => rs.filter((x) => x.kind === kind).reduce((a, x) => a + x[f], 0);
  for (const [p, file] of [['mac', 'Gloo-mac-arm64.dmg'], ['mac-intel', 'Gloo-mac-x64.dmg'], ['windows', 'Gloo-win-x64.exe']]) {
    r = await get(`/get/${p}?from=site`, NAV);
    ok(r.status === 302 && r.headers.get('location') === GH + file, `/get/${p} redirects to ${file}`);
    ok(r.headers.get('cache-control') === 'no-store' && /noindex/.test(r.headers.get('x-robots-tag')), `/get/${p} is not cached or indexed`);
  }
  ok(W.target('mac') === GH + 'Gloo-mac-arm64.dmg', 'target()');
  let gs = await rows();
  ok(gs.length === 3 && gs.every((x) => x.kind === 'human' && x.source === 'site' && x.uniq === 1), 'browser navigation counts as a person, per platform, with its source');
  await get('/get/mac?from=site', NAV);
  await get('/get/mac?from=readme', NAV);
  gs = await rows();
  const mac = gs.filter((x) => x.platform === 'mac' && x.kind === 'human');
  ok(sumOf(mac, 'human') === 3 && sumOf(mac, 'human', 'uniq') === 1, 'same person same day: more hits, still one person (credited to the first source)');
  await get('/get/mac?from=site', NAV, 'GET', genv);
  await get('/get/mac?from=site', { ...NAV, 'cf-connecting-ip': '5.6.7.8' });
  ok(sumOf((await rows()).filter((x) => x.platform === 'mac'), 'human', 'uniq') === 2, 'another person counts');

  // classification
  const H = (h) => new Headers({ 'user-agent': UA, ...h });
  const cls = (h, m = 'GET', cf) => W.classify(m, H(h), cf).kind;
  ok(cls(NAV) === 'human', 'navigate + user activation = human');
  ok(cls({ 'sec-fetch-mode': 'navigate' }) === 'human', 'navigate alone (script/auto redirect) = human');
  ok(cls({ 'sec-fetch-user': '?1' }) === 'human', 'Sec-Fetch-User ?1 alone = human');
  ok(cls({}) === 'bot', 'no Sec-Fetch headers (scripts, old crawlers) = bot');
  ok(cls({ 'sec-fetch-mode': 'no-cors' }) === 'bot', 'prefetch/subresource = bot');
  ok(cls(NAV, 'HEAD') === 'bot', 'HEAD = bot');
  ok(cls(NAV, 'GET', { verifiedBotCategory: 'Search Engine Crawler' }) === 'bot', 'Cloudflare verified bot = bot');
  ok(cls(NAV, 'GET', { verifiedBotCategory: '' }) === 'human', 'empty verifiedBotCategory is fine');
  for (const ua of [
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; bingbot/2.0)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.0)',
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
    'Slack-ImgProxy (+https://api.slack.com/robots)',
    'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
    'Twitterbot/1.0',
    'WhatsApp/2.23.20.0 A',
    'TelegramBot (like TwitterBot)',
    'curl/8.4.0',
    'Wget/1.21.4',
    'python-requests/2.31.0',
    'Go-http-client/2.0',
    'node-fetch/1.0',
    'axios/1.6.0',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (compatible; Ahrefs Site Audit; spider)',
    'Mozilla/5.0 (Windows NT 10.0) AppleWebKit (KHTML) Chrome Safari LinkPreview',
    'Mozilla/5.0 (compatible; VirusTotal scanner)',
    'W3C-checklink/4.81 libwww-perl/6.72',
    '',
  ])
    ok(W.classify('GET', new Headers({ ...NAV, 'user-agent': ua }), undefined).kind === 'bot', 'bot UA: ' + (ua || '(empty)'));
  for (const ua of [
    UA,
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  ])
    ok(W.classify('GET', new Headers({ ...NAV, 'user-agent': ua }), undefined).kind === 'human', 'browser UA: ' + ua.slice(0, 50));

  // bots still get the file, and are counted apart (never dropped silently)
  const benv = { DB: d1(), SALT: 'x' };
  r = await get('/get/windows?from=readme', { 'user-agent': 'curl/8.4.0' }, 'GET', benv);
  ok(r.status === 302 && r.headers.get('location') === GH + 'Gloo-win-x64.exe', 'curl gets the redirect too');
  r = await get('/get/windows', { 'user-agent': 'Googlebot/2.1', ...NAV }, 'GET', benv);
  r = await get('/get/windows', { 'user-agent': 'Mozilla/5.0 Chrome/131' }, 'GET', benv, { verifiedBotCategory: 'Monitoring & Analytics' });
  let bs = await rows(benv);
  ok(sumOf(bs, 'human') === 0 && sumOf(bs, 'bot') === 3, 'bots counted as bots, not people');
  ok(bs.some((x) => x.source === 'readme') && bs.some((x) => x.source === 'direct'), 'source kept for bots too; no ?from = direct');

  // HEAD: redirect, but never a real download
  r = await get('/get/mac', NAV, 'HEAD', benv);
  ok(r.status === 302 && r.headers.get('location') === GH + 'Gloo-mac-arm64.dmg', 'HEAD gets the redirect');
  bs = await rows(benv);
  ok(sumOf(bs, 'human') === 0 && bs.some((x) => x.platform === 'mac' && x.kind === 'bot'), 'HEAD never counts as a person');
  r = await get('/get/mac', NAV, 'POST', benv);
  ok(r.status === 405, 'POST refused');
  r = await get('/get/linux', NAV, 'GET', benv);
  ok(r.status === 404 && (await rows(benv)).every((x) => x.platform !== 'linux'), 'unknown platform 404, not counted');

  // sources: a fixed list, everything else is "other"
  ok(W.sourceOf('site') === 'site' && W.sourceOf('README') === 'readme' && W.sourceOf(null) === 'direct' && W.sourceOf('x'.repeat(500)) === 'other' && W.sourceOf('<script>') === 'other', 'source names are limited');

  // the redirect survives the database being down, slow, or not configured
  const broken = { DB: { prepare() { throw new Error('db down'); } }, SALT: 'x' };
  r = await get('/get/mac?from=site', NAV, 'GET', broken);
  ok(r.status === 302 && r.headers.get('location') === GH + 'Gloo-mac-arm64.dmg', 'redirect works when D1 throws');
  const rejecting = { DB: { prepare: () => ({ bind() { return this; }, run: () => Promise.reject(new Error('D1_ERROR')), all: () => Promise.reject(new Error('D1_ERROR')) }) }, SALT: 'x' };
  r = await get('/get/windows', NAV, 'GET', rejecting);
  ok(r.status === 302, 'redirect works when D1 rejects');
  let hang;
  const slow = { DB: { prepare: () => ({ bind() { return this; }, run: () => new Promise((res) => (hang = res)) }) }, SALT: 'x' };
  const pend = [];
  r = await worker.fetch(new Request('https://c.example/get/mac', { headers: { 'user-agent': UA, ...NAV } }), slow, { waitUntil: (p) => pend.push(p) });
  ok(r.status === 302 && pend.length === 1, 'redirect returns before counting finishes (waitUntil)');
  hang && hang({ meta: { changes: 0 } });
  r = await get('/get/mac', NAV, 'GET', { DB: genv.DB });
  ok(r.status === 302, 'redirect works without SALT (no count)');
  r = await worker.fetch(new Request('https://c.example/get/mac', { headers: NAV }), genv);
  ok(r.status === 302, 'redirect works without an execution context');

  // privacy: no IP, user agent or URL stored by /get/
  const gdump = JSON.stringify(genv.DB.raw.prepare('SELECT * FROM get_seen').all()) + JSON.stringify(genv.DB.raw.prepare('SELECT * FROM dl').all()) + JSON.stringify(benv.DB.raw.prepare('SELECT * FROM get_seen').all()) + JSON.stringify(benv.DB.raw.prepare('SELECT * FROM dl').all());
  ok(!/1\.2\.3\.4|5\.6\.7\.8|Mozilla|curl|Googlebot|c\.example/.test(gdump), '/get/ stores no IP, user agent or URL');
  ok(Object.keys(genv.DB.raw.prepare('SELECT * FROM get_seen').get()).sort().join() === 'day,h,kind,p', 'get_seen has only day, p, kind, h');
  ok(r.headers.get('set-cookie') === null, 'no cookies');
  // old codes are forgotten like /hit's
  genv.DB.raw.prepare("INSERT INTO get_seen VALUES ('2020-01-01','mac','human','abc')").run();
  await W.forget(genv.DB);
  ok(!genv.DB.raw.prepare("SELECT * FROM get_seen WHERE day = '2020-01-01'").get(), 'old /get/ codes deleted');

  // /data and robots.txt
  dj = await (await worker.fetch(req('/data', 'GET'), genv)).json();
  ok(Array.isArray(dj.get) && dj.get.some((x) => x.kind === 'human' && x.platform === 'windows') && Array.isArray(dj.daily), '/data has /get/ rows next to the old counter');
  ok(!JSON.stringify(dj).includes('1.2.3.4'), '/data has no IP');
  r = await worker.fetch(req('/robots.txt', 'GET'), genv);
  ok(r.status === 200 && /Disallow: \/get\//.test(await r.text()), 'robots.txt disallows /get/');
  ok(/r-total/.test(html) && /GitHub count \(includes bots and updates\)/.test(html) && /Old counter/.test(html) && js.includes('j.get'), 'dashboard shows real downloads, the GitHub count and the old counter');

  // /hit still works for old cached download pages
  r = await worker.fetch(req('/hit?p=windows'), env);
  ok(r.status === 204, '/hit still answers');

  // download pages: link through /get/, no separate beacon
  const tpl = fs.readFileSync(path.join(__dirname, '..', 'site', 'download', 'page.html'), 'utf8');
  ok(!tpl.includes('sendBeacon') && !tpl.includes('/hit') && /id="dl" rel="nofollow"/.test(tpl), 'download page has no beacon and a nofollow link');
  const bw = fs.readFileSync(path.join(__dirname, 'build-web.js'), 'utf8');
  ok(/\/get\/\$\{slug\}\?from=site/.test(bw), 'build-web links the download pages through /get/');

  console.log(`test-dl-counter: ${n} checks passed`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
