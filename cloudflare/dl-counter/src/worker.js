// Gloo download counter: counts download starts and unique downloaders per day, without cookies.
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

export async function stats(db) {
  const { results } = await db.prepare('SELECT day, p AS platform, hits, uniq FROM daily ORDER BY day, p').all();
  return results;
}

export async function forget(db, now = new Date()) {
  const cutoff = day(new Date(now.getTime() - 86400000)); // keep today and yesterday only
  await db.prepare('DELETE FROM seen WHERE day < ?').bind(cutoff).run();
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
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
    return new Response('Gloo download counter', { status: 404, headers: CORS });
  },
  async scheduled(_ev, env) {
    await forget(env.DB);
  },
};
