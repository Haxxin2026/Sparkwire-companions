/* Security guards for the desktop shell, kept in one place so they can be tested without Electron.
   - which links may leave the app (shell.openExternal), checked on the parsed URL, never on a raw string prefix
   - which pages may talk to the main process (IPC sender check)
   - which web permissions the pages get (only writing text to the clipboard)
   - small input cleaners for values that arrive over IPC
   See docs/SECURITY.md for the threat model. */
const path = require('path');
const { fileURLToPath } = require('url');

const REPO_PATH = '/Haxxin2026/Sparkwire-companions/';

// Links Gloo may open in the user's browser or in System Settings. Anything else is dropped.
function safeExternal(raw) {
  let u;
  try {
    u = new URL(String(raw || ''));
  } catch (e) {
    return false;
  }
  if (u.username || u.password) return false;
  switch (u.protocol) {
    case 'https:':
      if (u.port) return false;
      if (u.hostname === 'github.com') return u.pathname.startsWith(REPO_PATH);
      if (u.hostname === 'ollama.com') return u.pathname === '/download' || u.pathname === '/download/';
      if (u.hostname === 'claude.ai') return u.pathname === '/new';
      if (u.hostname === 'chatgpt.com') return u.pathname === '/';
      return false;
    case 'claude:':
      return u.host === 'claude.ai' && u.pathname === '/new';
    case 'mailto:':
      return u.pathname.toLowerCase() === 'support@gloostudy.com';
    case 'x-apple.systempreferences:':
      return /^com\.apple\.preference\.security$/.test(u.pathname) && /^\?Privacy_[A-Za-z]+$/.test(u.search);
    default:
      return false;
  }
}
function openExternal(shell, url) {
  if (!safeExternal(url)) return Promise.resolve(false);
  return shell.openExternal(url).then(
    () => true,
    () => false,
  );
}

/* Pages Goo may open for you when you ask it to (the agent's open_url): any public web page over https or http,
   never another scheme (file:, javascript:, custom app links), never a user:password@ address, never this computer
   or a private network address (so a page on screen can't steer Goo at a router or a local service). */
function agentUrl(raw) {
  let u;
  try {
    u = new URL(String(raw || ''));
  } catch (e) {
    return false;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  if (u.username || u.password) return false;
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || !h.includes('.') && !h.includes(':')) return false; // "localhost", bare intranet names
  if (/^(localhost|.*\.local|.*\.internal|.*\.lan|.*\.home\.arpa)$/.test(h)) return false;
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return false;
  if (/^(::1?|f[cd][0-9a-f]{2}:|fe80:)/.test(h)) return false;
  return u.href.length <= 2000;
}
function openAgentUrl(shell, url) {
  if (!agentUrl(url)) return Promise.resolve(false);
  return shell.openExternal(url).then(
    () => true,
    () => false,
  );
}

// The release page and download come from GitHub's API; only accept this repo's own release URLs.
function isReleaseUrl(raw, kind) {
  let u;
  try {
    u = new URL(String(raw || ''));
  } catch (e) {
    return false;
  }
  if (u.protocol !== 'https:' || u.hostname !== 'github.com' || u.port || u.username || u.password) return false;
  const p = u.pathname;
  if (p.includes('..') || p.includes('%2e') || p.includes('%2E')) return false;
  return kind === 'download' ? p.startsWith(REPO_PATH + 'releases/download/') : p.startsWith(REPO_PATH + 'releases');
}

// Only Gloo's own pages (files in desktop/ loaded with loadFile) may use IPC.
function trustedSender(frameUrl, dir, platform = process.platform) {
  let file;
  try {
    const u = new URL(String(frameUrl || ''));
    if (u.protocol !== 'file:' || u.host) return false;
    u.search = '';
    u.hash = '';
    file = fileURLToPath(u);
  } catch (e) {
    return false;
  }
  const norm = (p) => (platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
  return norm(path.dirname(file)) === norm(dir) && /^(overlay|stats)\.html$/.test(path.basename(file));
}
// Wraps ipcMain.on/handle so every listener drops messages from anything but Gloo's own pages
// (a navigated, injected or embedded frame cannot reach the main process). One call at startup.
function guardIpc(ipcMain, dir) {
  const ok = (e) => {
    const f = e && e.senderFrame;
    return trustedSender(f && f.url, dir);
  };
  for (const m of ['on', 'once']) {
    const orig = ipcMain[m].bind(ipcMain);
    ipcMain[m] = (ch, fn) => orig(ch, (e, ...a) => (ok(e) ? fn(e, ...a) : undefined));
  }
  for (const m of ['handle', 'handleOnce']) {
    const orig = ipcMain[m].bind(ipcMain);
    ipcMain[m] = (ch, fn) => orig(ch, (e, ...a) => (ok(e) ? fn(e, ...a) : Promise.reject(new Error('blocked'))));
  }
  return ipcMain;
}

// Web permissions: the pages only ever need to put text on the clipboard ("Copy command", "Copy code").
const ALLOWED_PERMISSIONS = new Set(['clipboard-sanitized-write']);
function allowPermission(permission) {
  return ALLOWED_PERMISSIONS.has(permission);
}

// Every web page Gloo creates: no navigation away, no new windows, no <webview>.
function lockDown(app, shell) {
  app.on('web-contents-created', (_e, wc) => {
    wc.on('will-navigate', (e) => e.preventDefault());
    wc.on('will-redirect', (e) => e.preventDefault());
    wc.on('will-attach-webview', (e) => e.preventDefault());
    wc.setWindowOpenHandler(({ url }) => {
      openExternal(shell, url);
      return { action: 'deny' };
    });
  });
  app.whenReady().then(() => {
    const { session } = require('electron');
    session.defaultSession.setPermissionRequestHandler((_wc, p, cb) => cb(allowPermission(p)));
    session.defaultSession.setPermissionCheckHandler((_wc, p) => allowPermission(p));
  });
}

// Settings the overlay sends with 'state': plain values only, known keys only.
const STATE_KEYS = ['sound', 'quiet', 'size', 'onTop', 'onFull', 'startup', 'name', 'focusing', 'locked', 'updates', 'showDock'];
function cleanState(s) {
  const out = {};
  if (!s || typeof s !== 'object') return out;
  for (const k of STATE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(s, k)) continue;
    const v = s[k];
    if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) out[k] = v;
    else if (typeof v === 'string') out[k] = v.slice(0, 40);
  }
  return out;
}
const text = (v, max) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);

module.exports = {
  safeExternal,
  openExternal,
  agentUrl,
  openAgentUrl,
  isReleaseUrl,
  trustedSender,
  guardIpc,
  allowPermission,
  lockDown,
  cleanState,
  STATE_KEYS,
  text,
};
