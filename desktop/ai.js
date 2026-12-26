/* Help from an AI that runs on this computer (Ollama, https://ollama.com). Nothing goes to the internet:
   Gloo talks to Ollama at localhost, and the screenshot (only taken when you ask for help) stays in memory.
   status() -> { running, models: [{ name, vision }], model }
   ask({ system, prompt, image, model }, onText) -> streams the answer, returns the full text */
const { net } = require('electron');
const Helper = require('../core/helper.js');

// Ollama on this computer only: an override (tests, a non-default port) must still be a loopback address,
// so the prompt and the screen text can never be sent to another machine.
const DEFAULT_BASE = 'http://127.0.0.1:11434';
function loopbackBase(raw) {
  try {
    const u = new URL(String(raw || ''));
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
    return u.protocol === 'http:' && local && !u.username && !u.password && (u.pathname === '/' || u.pathname === '') ? u.origin : DEFAULT_BASE;
  } catch (e) {
    return DEFAULT_BASE;
  }
}
const BASE = loopbackBase(process.env.GLOO_OLLAMA || DEFAULT_BASE);
let cache = { at: 0, value: null };

async function call(path, body, timeout = 4000) {
  const ctl = new AbortController(),
    t = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await net.fetch(BASE + path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
    });
    if (!res.ok) throw new Error('Ollama answered ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function status(wanted, fresh) {
  if (!fresh && cache.value && Date.now() - cache.at < 30000) return withPick(cache.value, wanted);
  let value;
  try {
    const tags = await call('/api/tags');
    const models = [];
    for (const m of (tags.models || []).slice(0, 30)) {
      let vision = false;
      try {
        const info = await call('/api/show', { model: m.name }, 3000);
        vision = Array.isArray(info.capabilities)
          ? info.capabilities.includes('vision')
          : !!(info.projector_info || /clip|mllama/i.test(JSON.stringify(info.details || {})));
      } catch (e) {}
      models.push({ name: m.name, vision, size: m.size || 0 });
    }
    value = { running: true, models };
  } catch (e) {
    value = { running: false, models: [] };
  }
  cache = { at: Date.now(), value };
  return withPick(value, wanted);
}
function withPick(v, wanted) {
  const m = Helper.pickModel(v.models, wanted);
  return Object.assign({}, v, { model: m ? m.name : '', vision: !!(m && m.vision) });
}

async function ask(opts, onText) {
  const st = await status(opts.model);
  if (!st.running) throw Object.assign(new Error('Ollama isn’t running'), { code: 'no-ollama' });
  if (!st.model) throw Object.assign(new Error('No model installed yet'), { code: 'no-model' });
  const user = { role: 'user', content: opts.prompt };
  if (opts.image && st.vision) user.images = [opts.image];
  const ctl = new AbortController(),
    t = setTimeout(() => ctl.abort(), 120000);
  let full = '';
  try {
    const res = await net.fetch(BASE + '/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: st.model,
        stream: true,
        think: false,
        keep_alive: '10m',
        options: { temperature: 0.4, num_predict: 520, num_ctx: 8192, repeat_penalty: 1.1 }, // room for the text read off the screen
        messages: [{ role: 'system', content: opts.system || Helper.SYSTEM }, ...(opts.history || []), user],
      }),
      signal: ctl.signal,
    });
    if (!res.ok || !res.body) throw new Error('Ollama answered ' + res.status);
    const reader = res.body.getReader(),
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
        if (j.message && j.message.content) {
          full += j.message.content;
          onText && onText(Helper.clean(full));
        }
      }
    }
  } finally {
    clearTimeout(t);
  }
  return { text: Helper.clean(full), model: st.model, sawScreen: !!(opts.image && st.vision) };
}

/* A short, quick answer with no streaming (the next line): messages in, text out. Gives up after 10 s so a slow
   computer never shows a suggestion long after you've moved on. */
async function complete(messages, opts) {
  opts = opts || {};
  const st = await status(opts.model);
  if (!st.running || !st.model) return '';
  const r = await call(
    '/api/chat',
    {
      model: st.model,
      stream: false,
      think: false,
      keep_alive: '20m',
      options: { temperature: opts.temperature || 0.35, num_predict: opts.max || 70, num_ctx: 4096, stop: ['\n\n'] },
      messages,
    },
    opts.timeout || 10000,
  );
  return Helper.clean((r && r.message && r.message.content) || '');
}

/* One JSON reply from the local model (Goo's agent steps and guides). Ollama's JSON mode keeps small models on format.
   Returns the raw text ('' if Ollama or a model isn't there). */
async function json(messages, opts) {
  opts = opts || {};
  const st = await status(opts.model);
  if (!st.running || !st.model) throw Object.assign(new Error('No local AI yet'), { code: 'no-brain' });
  const r = await call(
    '/api/chat',
    {
      model: st.model,
      stream: false,
      think: false,
      format: 'json',
      keep_alive: '20m',
      options: { temperature: 0.2, num_predict: opts.max || 400, num_ctx: 8192 },
      messages,
    },
    opts.timeout || 45000,
  );
  return (r && r.message && r.message.content) || '';
}

module.exports = { status, ask, complete, json, BASE };
