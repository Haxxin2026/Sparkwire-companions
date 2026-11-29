/* Sparkwire Companions — desktop shell (Electron).
   One transparent, frameless window covers the screen's work area. It ignores the mouse (clicks pass through to
   your apps) except while the pointer is over Goo or one of Goo's menus. A tray / menu-bar icon holds the controls. */
const { app, BrowserWindow, Tray, Menu, screen, ipcMain, Notification, nativeImage, shell, powerMonitor } = require('electron');
const path = require('path');
const { execFile } = require('child_process');
const bridge = require('./bridge');

let win = null, tray = null, hideTimer = null;
let state = { sound: true, quiet: false, size: 1.3, onTop: true, startup: false, name: 'Goo' };

if (!app.requestSingleInstanceLock()) app.quit();

function workArea() { return screen.getPrimaryDisplay().workArea; }

function createWindow() {
  const wa = workArea();
  win = new BrowserWindow({
    x: wa.x, y: wa.y, width: wa.width, height: wa.height,
    transparent: true, frame: false, hasShadow: false, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true,
    alwaysOnTop: true, backgroundColor: '#00000000', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win.setAlwaysOnTop(state.onTop, 'floating');
  // macOS: follow the user across Spaces, but stay out of full-screen apps (games, videos, presentations)
  if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, 'overlay.html'));
  win.once('ready-to-show', () => win.showInactive());
  win.on('closed', () => { win = null; });
}

function fit() { if (!win) return; const wa = workArea(); win.setBounds({ x: wa.x, y: wa.y, width: wa.width, height: wa.height }); }

function send(ch, data) { if (win && !win.isDestroyed()) win.webContents.send(ch, data); }

function showGoo() { clearTimeout(hideTimer); if (win) { win.showInactive(); } buildTray(); }
function hideGoo(minutes) { if (!win) return; win.hide(); clearTimeout(hideTimer); if (minutes) hideTimer = setTimeout(showGoo, minutes * 60000); buildTray(); }

function buildTray() {
  if (!tray) {
    const img = nativeImage.createFromPath(path.join(__dirname, 'tray.png'));
    tray = new Tray(img);
    tray.setToolTip('Sparkwire Companions');
    tray.on('click', () => { if (process.platform !== 'darwin') { if (win && win.isVisible()) send('cmd', { a: 'panel', tab: 'care' }); else showGoo(); } });
  }
  const visible = win && win.isVisible();
  const n = state.name || 'Goo';
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: visible ? `Hide ${n}` : `Show ${n}`, click: () => (visible ? hideGoo(0) : showGoo()) },
    { label: `Hide for 30 minutes`, enabled: !!visible, click: () => hideGoo(30) },
    { type: 'separator' },
    { label: `Open ${n}’s menu`, click: () => { showGoo(); send('cmd', { a: 'panel', tab: 'care' }); } },
    { label: 'Give a treat', click: () => { showGoo(); send('cmd', { a: 'treat' }); } },
    { label: 'Start 25-minute focus session', click: () => { showGoo(); send('cmd', { a: 'focus', min: 25 }); } },
    { label: 'Add a task…', click: () => { showGoo(); send('cmd', { a: 'panel', tab: 'tasks' }); } },
    { type: 'separator' },
    { label: 'Size', submenu: [['Small', 1], ['Medium', 1.3], ['Large', 1.7]].map(([l, v]) => ({ label: l, type: 'radio', checked: Math.abs(state.size - v) < 0.01, click: () => send('cmd', { a: 'set', k: 'size', v }) })) },
    { label: 'Sounds', type: 'checkbox', checked: !!state.sound, click: (m) => send('cmd', { a: 'set', k: 'sound', v: m.checked }) },
    { label: 'Quiet mode', type: 'checkbox', checked: !!state.quiet, click: (m) => send('cmd', { a: 'set', k: 'quiet', v: m.checked }) },
    { label: 'Stay on top of other windows', type: 'checkbox', checked: !!state.onTop, click: (m) => send('cmd', { a: 'set', k: 'onTop', v: m.checked }) },
    { label: 'Open when I log in', type: 'checkbox', checked: !!state.startup, click: (m) => send('cmd', { a: 'set', k: 'startup', v: m.checked }) },
    { type: 'separator' },
    { label: 'Quit', role: 'quit' },
  ]));
}

ipcMain.on('interactive', (_e, on) => { if (!win) return; win.setIgnoreMouseEvents(!on, { forward: true }); });
ipcMain.on('focus', () => { if (win) { win.setIgnoreMouseEvents(false); win.focus(); } });
ipcMain.on('blur', () => { if (win) win.blur(); });
ipcMain.on('notify', (_e, { title, body }) => {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: path.join(__dirname, 'icon.png'), silent: false });
  n.on('click', () => { showGoo(); send('cmd', { a: 'panel', tab: 'tasks' }); });
  n.show();
});
ipcMain.on('state', (_e, s) => {
  state = Object.assign(state, s);
  if (win) win.setAlwaysOnTop(!!state.onTop, 'floating');
  try { app.setLoginItemSettings({ openAtLogin: !!state.startup }); } catch (e) {}
  buildTray();
});
ipcMain.on('hide-for', (_e, min) => hideGoo(min));

/* ---------- AI hand-off: opens the user's own Claude or ChatGPT with the question prefilled ---------- */
ipcMain.on('open-ai', (_e, { provider, prompt }) => {
  const q = encodeURIComponent(String(prompt || '').slice(0, 6000));
  let url;
  if (provider === 'claude') url = app.getApplicationNameForProtocol('claude://') ? `claude://claude.ai/new?q=${q}` : `https://claude.ai/new?q=${q}`;
  else url = `https://chatgpt.com/?q=${q}`;
  shell.openExternal(url).catch(() => {});
});

/* ---------- optional focus guard: which app/site is in front (only while a focus session runs, only if the user turned it on) ---------- */
let guardTimer = null, getWin = null, lastSample = null, lastWork = null;
async function loadGetWindows() { if (getWin !== null) return getWin; try { const m = await import('get-windows'); getWin = m.activeWindow; } catch (e) { getWin = false; } return getWin; }
const OSA = `tell application "System Events"
  set p to first application process whose frontmost is true
  set appName to name of p
  set bid to ""
  try
    set bid to bundle identifier of p
  end try
  set t to ""
  set pos to {0, 0}
  set sz to {0, 0}
  try
    set w to front window of p
    set t to name of w
    set pos to position of w
    set sz to size of w
  end try
end tell
return appName & "|" & bid & "|" & t & "|" & "" & "|" & (item 1 of pos) & "," & (item 2 of pos) & "," & (item 1 of sz) & "," & (item 2 of sz)`;
// asked only for the browser that is actually in front, so macOS never prompts about apps you don't have
function browserUrl(appName) {
  const chromium = ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Arc', 'Chromium'].includes(appName);
  if (!chromium && appName !== 'Safari') return Promise.resolve('');
  const s = chromium ? `tell application "${appName}" to return URL of active tab of front window` : 'tell application "Safari" to return URL of front document';
  return new Promise((res) => execFile('osascript', ['-e', s], { timeout: 1200 }, (err, out) => res(err ? '' : String(out).trim())));
}
function osaSample() {
  return new Promise((res) => execFile('osascript', ['-e', OSA], { timeout: 1500 }, (err, out) => {
    if (err || !out) return res(null);
    const [appName, bid, title, , b] = out.trim().split('|'); const [x, y, w, h] = (b || '').split(',').map(Number);
    browserUrl(appName).then((url) => res({ app: appName, id: bid, title: title || '', url: url || '', b: w ? { x, y, width: w, height: h } : null }));
  }));
}
async function sampleWindow() {
  const gw = await loadGetWindows();
  if (gw) { const w = await gw(); if (!w) return null; return { app: w.owner.name, id: w.owner.bundleId || w.owner.path, title: w.title || '', url: w.url || '', b: w.bounds }; }
  if (process.platform === 'darwin') return osaSample();
  return null;
}
ipcMain.on('guard', (_e, on) => {
  clearInterval(guardTimer); guardTimer = null;
  if (!on) return;
  guardTimer = setInterval(async () => {
    try {
      const w = await sampleWindow(); if (!w || !win) { send('guard-status', { ok: false }); return; }
      if (/electron|sparkwire/i.test(w.app || '')) return;
      lastSample = w; const ob = win.getBounds();
      send('active-window', { app: w.app || '', title: w.title || '', url: w.url || '', bounds: w.b ? { x: w.b.x - ob.x, y: w.b.y - ob.y, w: w.b.width, h: w.b.height } : null });
    } catch (e) { send('guard-status', { ok: false }); }
  }, 2000);
});
ipcMain.on('mark-work', () => { if (lastSample) lastWork = lastSample; });

/* "Back to work": bring back the exact browser tab you were working in (Chrome, Edge, Brave, Arc, Safari on macOS),
   otherwise the last work app. Uses AppleScript, so macOS asks once for permission to control that browser. */
const CHROMIUM = { 'Google Chrome': 1, 'Microsoft Edge': 1, 'Brave Browser': 1, 'Arc': 1, 'Chromium': 1 };
function tabScript(appName, safari) {
  return `on run argv
  set target to item 1 of argv
  tell application "${appName}"
    repeat with w in windows
      set i to 0
      repeat with t in tabs of w
        set i to i + 1
        if (URL of t) starts with target then
          ${safari ? 'set current tab of w to t' : 'set active tab index of w to i'}
          set index of w to 1
          activate
          return "ok"
        end if
      end repeat
    end repeat
  end tell
  return "none"
end run`;
}
function openApp(w) { if (process.platform === 'darwin') execFile('open', w.id && !w.id.startsWith('/') ? ['-b', w.id] : ['-a', w.id || w.app], () => {}); else if (w.id && w.id.toLowerCase().endsWith('.exe')) shell.openPath(w.id).catch(() => {}); }
ipcMain.on('back-to-work', () => {
  const w = lastWork; if (!w) return;
  if (process.platform === 'darwin' && w.url && (CHROMIUM[w.app] || w.app === 'Safari')) {
    let target = w.url; try { const u = new URL(w.url); target = u.origin + u.pathname; } catch (e) {}
    execFile('osascript', ['-e', tabScript(w.app, w.app === 'Safari'), target], { timeout: 3000 }, (err, out) => { if (err || String(out).trim() !== 'ok') openApp(w); });
  } else openApp(w);
});

/* Activity for the honesty check: only "seconds since the last key press or mouse move" (no keystrokes, no content),
   sent every 2 s while a focus session is running. */
let actTimer = null;
ipcMain.on('activity', (_e, on) => {
  clearInterval(actTimer); actTimer = null;
  if (on) actTimer = setInterval(() => { try { send('activity', { idle: powerMonitor.getSystemIdleTime() }); } catch (e) {} }, 2000);
});

/* ---------- local bridge for the Claude Desktop extension (localhost only, token-protected) ---------- */
ipcMain.on('rpc-result', (_e, msg) => bridge.resolve(msg));
ipcMain.on('bridge-allow', (_e, on) => bridge.setEnabled(!!on));
ipcMain.on('reveal-extension', () => {
  try {
    const fs = require('fs'), dest = path.join(app.getPath('userData'), 'goo-for-claude.mcpb');
    fs.copyFileSync(path.join(__dirname, 'goo-for-claude.mcpb'), dest);
    shell.showItemInFolder(dest);
  } catch (e) {}
});

app.on('second-instance', () => { showGoo(); send('cmd', { a: 'panel', tab: 'care' }); });
app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  createWindow(); buildTray();
  bridge.start((req) => send('rpc', req));
  screen.on('display-metrics-changed', fit); screen.on('display-added', fit); screen.on('display-removed', fit);
  // Goo watches the mouse even while clicks pass through the overlay
  setInterval(() => {
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    const p = screen.getCursorScreenPoint(), b = win.getBounds();
    send('cursor', { x: p.x - b.x, y: p.y - b.y });
  }, 50);
});
app.on('window-all-closed', (e) => { /* keep running in the tray */ });
app.on('will-quit', () => bridge.stop());
