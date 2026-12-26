/* Goo's hands on a Mac: read the whole screen, click things by their text, type, press keys, open apps and pages.
   Everything goes through macOS's own tools (screen capture, Vision text recognition, System Events, CoreGraphics),
   with argument arrays only, never a shell string. Needs the Screen Recording and Accessibility permissions Gloo
   already asks for. Nothing here decides *whether* to act: core/agent.js does that, including asking first. */
const { execFile } = require('child_process');

const run = (args, timeout) =>
  new Promise((res) =>
    execFile('osascript', args, { timeout: timeout || 6000, maxBuffer: 1 << 20 }, (err, out) =>
      res(err ? { ok: false, note: String(err.message || err).slice(0, 140) } : { ok: true, out: String(out || '').trim() }),
    ),
  );

// Key names the agent may use -> macOS virtual key codes. Letters, digits and punctuation go through keystroke instead.
const CODES = {
  enter: 36,
  return: 36,
  tab: 48,
  space: 49,
  delete: 51,
  backspace: 51,
  esc: 53,
  escape: 53,
  forwarddelete: 117,
  left: 123,
  right: 124,
  down: 125,
  up: 126,
  home: 115,
  end: 119,
  pageup: 116,
  pagedown: 121,
  f1: 122,
  f2: 120,
  f3: 99,
  f4: 118,
  f5: 96,
  f6: 97,
  f7: 98,
  f8: 100,
  f9: 101,
  f10: 109,
  f11: 103,
  f12: 111,
};
const MODS = { cmd: 'command down', ctrl: 'control down', option: 'option down', shift: 'shift down', fn: '' };

/* "cmd+shift+t" -> an AppleScript line for System Events, or null if it isn't a key combo we know.
   The key goes into the script as a quoted literal, and only single printable characters are allowed. */
function keyScript(combo) {
  const parts = String(combo || '')
    .toLowerCase()
    .split('+')
    .filter(Boolean);
  if (!parts.length || parts.length > 4) return null;
  const key = parts.pop();
  const mods = [];
  for (const m of parts) {
    if (!(m in MODS)) return null;
    if (MODS[m]) mods.push(MODS[m]);
  }
  const using = mods.length ? ` using {${mods.join(', ')}}` : '';
  if (key in CODES) return `tell application "System Events" to key code ${CODES[key]}${using}`;
  if (key.length === 1 && /[a-z0-9`\-=[\];',./\\]/.test(key))
    return `tell application "System Events" to keystroke ${JSON.stringify(key)}${using}`;
  return null;
}

// A left click at a point on screen (global display points), with CoreGraphics so it works in any app.
const CLICK_JXA = `ObjC.import('CoreGraphics');
function run(argv) {
  var p = $.CGPointMake(Number(argv[0]), Number(argv[1]));
  var mv = $.CGEventCreateMouseEvent($(), $.kCGEventMouseMoved, p, $.kCGMouseButtonLeft);
  $.CGEventPost($.kCGHIDEventTap, mv);
  delay(0.05);
  var d = $.CGEventCreateMouseEvent($(), $.kCGEventLeftMouseDown, p, $.kCGMouseButtonLeft);
  var u = $.CGEventCreateMouseEvent($(), $.kCGEventLeftMouseUp, p, $.kCGMouseButtonLeft);
  $.CGEventPost($.kCGHIDEventTap, d);
  delay(0.04);
  $.CGEventPost($.kCGHIDEventTap, u);
  return 'ok';
}`;

// Is the thing with keyboard focus a password field? (AXSecureTextField). Unknown counts as no.
const SECURE_JXA = `function run() {
  try {
    var se = Application('System Events');
    var p = se.processes.whose({ frontmost: true })[0];
    var el = p.attributes.byName('AXFocusedUIElement').value();
    var sub = ''; try { sub = el.subrole(); } catch (e) {}
    var role = ''; try { role = el.role(); } catch (e) {}
    return (sub === 'AXSecureTextField' || role === 'AXSecureTextField') ? 'secure' : 'no';
  } catch (e) { return 'no'; }
}`;

/* deps (from main.js): {
     captureScreen() -> {ok, file, area:{x,y,width,height}}   a full-size picture of the main display (temp file, 0600)
     ocrItems(file) -> [{s, x, y, w, h}]                       Vision boxes, 0-1, y = top edge measured from the bottom
     front() -> {app, title, url}                              the window in front (from the focus guard's sampler)
     paste(text)                                               types text through the clipboard, then restores it
     openExternal(url)                                         opens an https page (checked by security.agentUrl)
     rm(file)
   } */
function create(deps) {
  let area = null;
  async function observe() {
    const f = (await deps.front()) || {};
    const obs = { app: f.app || '', title: f.title || '', url: f.url || '', items: [], secureField: false };
    const shot = await deps.captureScreen();
    if (shot && shot.ok && shot.file) {
      area = shot.area;
      try {
        obs.items = (await deps.ocrItems(shot.file))
          .filter((i) => i && i.s && i.s.trim())
          .map((i) => ({ s: i.s.trim(), x: i.x, y: 1 - i.y, w: i.w || 0, h: i.h || 0 })) // top-left origin from here on
          .sort((a, b) => a.y - b.y || a.x - b.x);
      } finally {
        deps.rm(shot.file);
      }
    } else obs.need = (shot && shot.need) || 'screen';
    const sec = await run(['-l', 'JavaScript', '-e', SECURE_JXA], 2500);
    obs.secureField = sec.ok && sec.out === 'secure';
    return obs;
  }
  // Just the window in front and whether a password field has focus: cheap, no screenshot (checked before each step).
  async function front() {
    const f = (await deps.front()) || {};
    const sec = await run(['-l', 'JavaScript', '-e', SECURE_JXA], 2500);
    return { app: f.app || '', title: f.title || '', url: f.url || '', secureField: sec.ok && sec.out === 'secure' };
  }
  // 0-1 screen units (top-left origin) -> global display points
  const toScreen = (p) => (area ? { x: Math.round(area.x + p.x * area.width), y: Math.round(area.y + p.y * area.height) } : null);

  async function act(step, obs, Agent) {
    const a = step.args;
    switch (step.tool) {
      case 'open_app': {
        return new Promise((res) =>
          execFile('open', ['-a', a.name], { timeout: 8000 }, (err) =>
            res(err ? { ok: false, note: `no app called ${a.name}` } : { ok: true }),
          ),
        );
      }
      case 'open_url':
        return (await deps.openExternal(a.url)) ? { ok: true } : { ok: false, note: 'that address isn’t allowed' };
      case 'click': {
        const hit = Agent.locate(obs.items, a.target, a.nth);
        if (!hit) return { ok: false, note: `couldn’t see “${a.target}” on screen` };
        const p = toScreen(hit);
        if (!p) return { ok: false, note: 'no screen picture yet' };
        const r = await run(['-l', 'JavaScript', '-e', CLICK_JXA, String(p.x), String(p.y)]);
        return r.ok ? { ok: true, at: p } : { ok: false, note: 'click blocked: Gloo needs Accessibility permission' };
      }
      case 'type':
        if (obs.secureField) return { ok: false, note: 'password field' };
        deps.paste(a.text);
        await new Promise((r) => setTimeout(r, 250));
        return { ok: true };
      case 'key': {
        const line = keyScript(a.combo);
        if (!line) return { ok: false, note: `unknown key ${a.combo}` };
        const r = await run(['-e', line]);
        return r.ok ? { ok: true } : { ok: false, note: 'keys blocked: Gloo needs Accessibility permission' };
      }
      case 'scroll': {
        const line = keyScript(a.dir === 'up' ? 'pageup' : 'pagedown');
        for (let i = 0; i < Math.ceil(a.amount / 3); i++) await run(['-e', line]);
        return { ok: true };
      }
      default:
        return { ok: false, note: 'not a hands tool' };
    }
  }
  return { observe, front, act, toScreen, area: () => area };
}

module.exports = { create, keyScript, CODES };
