// Goo's cloud brain: the desktop app sends what was said, the steps so far and the screen as text; this worker asks
// Claude for Goo's next steps and returns the reply text. The API key lives only here (a Worker secret).
// The app can't choose the model, the system prompt or the token budget, so this can't be used as a free Claude proxy.
// Limits per computer, per network and overall are counted per day with codes that can't be turned back into ids or IPs.
import Agent from '../../../core/agent.js';

const ROLES = new Set(['user', 'screen', 'goo', 'result']);
const MAX_ITEMS = 60,
  MAX_ITEM = 12000,
  MAX_TOTAL = 48000;
export const day = (d = new Date()) => d.toISOString().slice(0, 10);
const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function code(salt, dayStr, kind, value) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}|${dayStr}|${kind}|${value}`));
  return [...new Uint8Array(buf)]
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// What the app may send. Anything else is refused before it costs a cent.
export function check(body) {
  if (!body || typeof body !== 'object') return 'bad body';
  if (typeof body.device !== 'string' || !/^[a-f0-9]{32}$/.test(body.device)) return 'bad device';
  const h = body.history;
  if (!Array.isArray(h) || !h.length || h.length > MAX_ITEMS) return 'bad history';
  let total = 0;
  for (const it of h) {
    if (!it || !ROLES.has(it.role) || typeof it.text !== 'string' || it.text.length > MAX_ITEM) return 'bad item';
    total += it.text.length;
  }
  if (total > MAX_TOTAL) return 'too long';
  if (h[0].role !== 'user') return 'must start with the request';
  const m = body.memory;
  if (m != null && (!Array.isArray(m) || m.length > 20 || m.some((x) => typeof x !== 'string' || x.length > 200))) return 'bad memory';
  return '';
}

// Count one turn for this code today; returns the new count. Atomic in D1 (one statement).
async function bump(db, d, who) {
  const r = await db
    .prepare(
      'INSERT INTO usage (day, who, turns) VALUES (?1, ?2, 1) ON CONFLICT (day, who) DO UPDATE SET turns = turns + 1 RETURNING turns',
    )
    .bind(d, who)
    .first();
  return (r && r.turns) || 1;
}

export async function limits(env, body, ip, d = day()) {
  const salt = env.SALT || 'dev-salt';
  const [dev, net] = await Promise.all([code(salt, d, 'device', body.device), code(salt, d, 'ip', ip || 'unknown')]);
  const [a, b, c] = await Promise.all([bump(env.DB, d, dev), bump(env.DB, d, net), bump(env.DB, d, 'all')]);
  if (c > Number(env.GLOBAL_DAILY || 20000)) return 'global';
  if (a > Number(env.DEVICE_DAILY || 150)) return 'device';
  if (b > Number(env.IP_DAILY || 600)) return 'network';
  return '';
}

export function buildRequest(env, body) {
  const msgs = Agent.localMessages(body.history, body.memory || []);
  const system = msgs.shift().content;
  return {
    model: env.MODEL || 'claude-haiku-5-5',
    max_tokens: Math.min(1200, Number(env.MAX_TOKENS || 700)),
    temperature: 0.2,
    system,
    messages: msgs.map((m) => ({ role: m.role, content: m.content })),
  };
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'GET' && url.pathname === '/') return json({ ok: true, name: 'goo-agent' });
    if (req.method !== 'POST' || url.pathname !== '/v1/turn') return json({ error: 'not found' }, 404);
    if (!env.ANTHROPIC_API_KEY) return json({ error: 'not set up' }, 503);
    const len = Number(req.headers.get('content-length') || 0);
    if (len > 80000) return json({ error: 'too big' }, 413);
    let body;
    try {
      body = JSON.parse(await req.text());
    } catch (e) {
      return json({ error: 'bad json' }, 400);
    }
    const bad = check(body);
    if (bad) return json({ error: bad }, 400);
    const over = await limits(env, body, req.headers.get('cf-connecting-ip'));
    if (over) return json({ error: 'limit', which: over }, 429);
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(buildRequest(env, body)),
    });
    if (!res.ok) return json({ error: 'brain ' + res.status }, 502);
    const out = await res.json();
    const text = (out.content || [])
      .filter((c) => c.type === 'text')
      .map((c) => c.text)
      .join('');
    return json({ text });
  },
  async scheduled(_ev, env) {
    const keep = day(new Date(Date.now() - 86400000));
    await env.DB.prepare('DELETE FROM usage WHERE day < ?1').bind(keep).run();
  },
};
