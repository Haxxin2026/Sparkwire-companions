import { DASH_HTML, DASH_JS } from './dashboard.js';
// Gloo download counter: counts download starts and unique downloaders per day, without cookies.
// Two counters: /get/<platform> (the download links point here; counts, then redirects to GitHub, humans and bots
// kept apart) and the older /hit beacon (kept so cached download pages keep working).
// A visitor is a code = SHA-256(secret salt + day + IP + browser). The salt is secret and the day is part of it,
// so codes can't be turned back into an IP and can't be linked across days. Codes are deleted after 2 days;
// only per-day totals are kept. No IPs, user agents, URLs or referrers are stored.
export const PLATFORMS = ['mac', 'mac-intel', 'windows'];
const BOT = /bot|crawl|spider|slurp|preview|fetch|curl|wget|python|httpclient|headless|lighthouse|monitor/i;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS' };

export const day = (d = new Date()) => d.toISOString().slice(0, 10);

export async function visitorCode(salt, dayStr, ip, ua) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}|${dayStr}|${ip}|${ua}`));
  return [...new Uint8Array(buf)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function count(db, salt, p, ip, ua, now = new Date()) {
  if (!PLATFORMS.includes(p)) return 'bad-platform';
  if (!ua || BOT.test(ua)) return 'bot';
  const d = day(now);
  const h = await visitorCode(salt, d, ip || '', ua);
  const r = await db.prepare('INSERT OR IGNORE INTO seen (day, p, h) VALUES (?, ?, ?)').bind(d, p, h).run();
  const isNew = r.meta && r.meta.changes > 0 ? 1 : 0;
  await db
    .prepare('INSERT INTO daily (day, p, hits, uniq) VALUES (?, ?, 1, ?) ON CONFLICT (day, p) DO UPDATE SET hits = hits + 1, uniq = uniq + excluded.uniq')
    .bind(d, p, isNew)
    .run();
  return isNew ? 'new' : 'repeat';
}

// ---- /get/<platform>: count, then 302 to the newest release's installer ----
// The count runs after the redirect is sent (waitUntil), so a slow or broken database never delays a download.
export const ASSET = { mac: 'Gloo-mac-arm64.dmg', 'mac-intel': 'Gloo-mac-x64.dmg', windows: 'Gloo-win-x64.exe' };
export const target = (p) => `https://github.com/${REPO}/releases/latest/download/${ASSET[p]}`;
// link checkers, crawlers, chat/social previews, scanners, scripts and headless browsers
export const BOT_UA =
  /bot|crawl|spider|slurp|preview|scan|fetch|curl|wget|python|go-http|httpclient|http-client|okhttp|axios|undici|libwww|perl|ruby|php|java\/|headless|phantom|selenium|puppeteer|playwright|lighthouse|monitor|check|validator|archiver|facebookexternalhit|meta-externalagent|slack|discord|twitter|whatsapp|telegram|skype|linkedin|embedly|vkshare|postman|insomnia|scrapy|nutch|apache/i;
// where a /get/ link was placed (?from=). Fixed list so nobody can fill the database with made-up sources.
export const SOURCES = ['site', 'readme', 'github', 'app', 'social', 'email', 'ad', 'test'];
export const sourceOf = (s) => (!s ? 'direct' : SOURCES.includes(String(s).toLowerCase()) ? String(s).toLowerCase() : 'other');
// human = a real browser navigation (address bar, link click or script navigation) that isn't a known bot. Everything else is a bot.
export function classify(method, headers, cf) {
  const ua = headers.get('user-agent') || '';
  if (method !== 'GET') return { kind: 'bot', why: 'method' };
  if (!ua || BOT_UA.test(ua)) return { kind: 'bot', why: 'ua' };
  if (cf && cf.verifiedBotCategory) return { kind: 'bot', why: 'verified-bot' };
  const nav = (headers.get('sec-fetch-mode') || '').toLowerCase() === 'navigate' || headers.get('sec-fetch-user') === '?1';
  if (!nav) return { kind: 'bot', why: 'not-navigation' };
  return { kind: 'human', why: '' };
}
export async function countGet(db, salt, p, kind, src, ip, ua, now = new Date()) {
  const d = day(now);
  const h = await visitorCode(salt, d, ip || '', ua || '');
  const r = await db.prepare('INSERT OR IGNORE INTO get_seen (day, p, kind, h) VALUES (?, ?, ?, ?)').bind(d, p, kind, h).run();
  const isNew = r.meta && r.meta.changes > 0 ? 1 : 0;
  await db
    .prepare('INSERT INTO dl (day, p, kind, src, hits, uniq) VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT (day, p, kind, src) DO UPDATE SET hits = hits + 1, uniq = uniq + excluded.uniq')
    .bind(d, p, kind, src, isNew)
    .run();
  return isNew ? 'new' : 'repeat';
}
export async function getStats(db) {
  const { results } = await db.prepare('SELECT day, p AS platform, kind, src AS source, hits, uniq FROM dl ORDER BY day, p, kind, src').all();
  return results;
}
const REDIRECT_HEADERS = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow' };
function getRoute(req, env, ctx, p) {
  const res = new Response(null, { status: 302, headers: { location: target(p), ...REDIRECT_HEADERS } });
  try {
    if (env.SALT && env.DB) {
      const { kind } = classify(req.method, req.headers, req.cf);
      const job = countGet(env.DB, env.SALT, p, kind, sourceOf(new URL(req.url).searchParams.get('from')), req.headers.get('cf-connecting-ip'), req.headers.get('user-agent')).catch(() => {});
      if (ctx && ctx.waitUntil) ctx.waitUntil(job);
    }
  } catch (e) {
    /* counting must never break a download */
  }
  return res;
}
const ROBOTS = 'User-agent: *\nDisallow: /get/\nDisallow: /hit\n';

export async function stats(db) {
  const { results } = await db.prepare('SELECT day, p AS platform, hits, uniq FROM daily ORDER BY day, p').all();
  return results;
}

export async function forget(db, now = new Date()) {
  const cutoff = day(new Date(now.getTime() - 86400000)); // keep today and yesterday only
  await db.prepare('DELETE FROM seen WHERE day < ?').bind(cutoff).run();
  await db.prepare('DELETE FROM get_seen WHERE day < ?').bind(cutoff).run();
}

// ---- GitHub installer counts, refreshed every hour by the cron (public numbers, no token needed) ----
export const REPO = 'Haxxin2026/Sparkwire-companions';
export function platformOf(name) {
  const n = name.toLowerCase();
  if (n.endsWith('.exe')) return 'Windows';
  if (n.includes('universal')) return 'Mac (Universal)';
  if (n.includes('arm64')) return 'Mac (Apple Silicon)';
  if (n.includes('x64') || n.includes('intel')) return 'Mac (Intel)';
  return 'Mac (other)';
}
// GitHub's releases JSON -> [{release, published, assets:[{name, platform, count}]}] (installers only)
export function summarize(releases) {
  return releases
    .map((r) => ({
      release: r.tag_name,
      published: (r.published_at || '').slice(0, 10),
      assets: (r.assets || []).filter((a) => /\.(dmg|exe)$/i.test(a.name)).map((a) => ({ name: a.name, platform: platformOf(a.name), count: a.download_count | 0 })),
    }))
    .filter((r) => r.assets.length);
}
export function totals(sum) {
  let total = 0, mac = 0, win = 0;
  for (const r of sum) for (const a of r.assets) { total += a.count; if (a.platform === 'Windows') win += a.count; else mac += a.count; }
  return { total, mac, win };
}
export async function saveGithub(db, sum, now = new Date()) {
  const at = now.toISOString(), t = totals(sum);
  await db.prepare('INSERT INTO gh (k, v, at) VALUES (?, ?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v, at = excluded.at').bind('releases', JSON.stringify(sum), at).run();
  await db
    .prepare('INSERT INTO gh_hourly (hour, total, mac, win) VALUES (?, ?, ?, ?) ON CONFLICT (hour) DO UPDATE SET total = excluded.total, mac = excluded.mac, win = excluded.win')
    .bind(at.slice(0, 13) + ':00Z', t.total, t.mac, t.win)
    .run();
}
let lastPull = 0;
async function pullGithub(env) {
  const all = [];
  for (let page = 1; page <= 5; page++) {
    const h = { 'user-agent': 'gloo-dl-counter', accept: 'application/vnd.github+json' };
    if (env.GH_TOKEN) h.authorization = 'Bearer ' + env.GH_TOKEN; // optional, only if GitHub ever rate-limits us
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100&page=${page}`, { headers: h });
    if (!r.ok) throw new Error('github ' + r.status);
    const rel = await r.json();
    all.push(...rel);
    if (rel.length < 100) break;
  }
  await saveGithub(env.DB, summarize(all));
}
export async function dashData(db) {
  const g = await db.prepare('SELECT v, at FROM gh WHERE k = ?').bind('releases').all();
  const hourly = (await db.prepare('SELECT hour, total, mac, win FROM gh_hourly ORDER BY hour').all()).results;
  const row = g.results[0];
  return { updated: new Date().toISOString(), github: row ? { at: row.at, releases: JSON.parse(row.v) } : null, hourly, daily: await stats(db), get: await getStats(db) };
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const g = url.pathname.match(/^\/get\/([a-z-]+)\/?$/);
    if (g) {
      if (!PLATFORMS.includes(g[1])) return new Response('unknown platform', { status: 404 });
      if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
      return getRoute(req, env, ctx, g[1]);
    }
    if (url.pathname === '/robots.txt') return new Response(ROBOTS, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'max-age=3600' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === '/hit' && (req.method === 'POST' || req.method === 'GET')) {
      if (!env.SALT) return new Response('not configured', { status: 500, headers: CORS });
      try {
        await count(env.DB, env.SALT, url.searchParams.get('p') || '', req.headers.get('cf-connecting-ip'), req.headers.get('user-agent') || '');
      } catch (e) {
        /* counting must never break a download */
      }
      return new Response(null, { status: 204, headers: CORS });
    }
    if (url.pathname === '/stats' && req.method === 'GET') {
      return Response.json({ updated: new Date().toISOString(), daily: await stats(env.DB) }, { headers: { ...CORS, 'cache-control': 'max-age=300' } });
    }
    if (url.pathname === '/data' && req.method === 'GET') {
      // self-heal: if the hourly copy is missing or over 2 h old (cron missed), fetch it now, at most once per 5 min
      try {
        const g = await env.DB.prepare('SELECT at FROM gh WHERE k = ?').bind('releases').all();
        const at = g.results[0] && Date.parse(g.results[0].at);
        if ((!at || Date.now() - at > 7200000) && Date.now() - lastPull > 300000) {
          lastPull = Date.now();
          await pullGithub(env);
        }
      } catch (e) {
        /* show what we have */
      }
      return Response.json(await dashData(env.DB), { headers: { ...CORS, 'cache-control': 'max-age=60' } });
    }
    if ((url.pathname === '/' || url.pathname === '/dashboard') && (req.method === 'GET' || req.method === 'HEAD')) return page(DASH_HTML, 'text/html');
    if (url.pathname === '/dash.js' && req.method === 'GET') return page(DASH_JS, 'text/javascript');
    return new Response('Gloo download counter', { status: 404, headers: CORS });
  },
  async scheduled(_ev, env, ctx) {
    // every hour: refresh GitHub's counts, and drop visitor codes older than yesterday
    ctx.waitUntil(Promise.allSettled([pullGithub(env), forget(env.DB)]));
  },
};

const CSP = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function page(body, type) {
  return new Response(body, { headers: { 'content-type': type + '; charset=utf-8', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'max-age=300' } });
}
