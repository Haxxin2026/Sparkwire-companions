/* Gloo — desktop shell (Electron).
   One transparent, frameless window covers the screen's work area. It ignores the mouse (clicks pass through to
   your apps) except while the pointer is over Gloo or one of Gloo's menus. A tray / menu-bar icon holds the controls. */
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  screen,
  ipcMain,
  Notification,
  nativeImage,
  shell,
  powerMonitor,
  desktopCapturer,
  clipboard,
  systemPreferences,
  dialog,
  globalShortcut,
} = require('electron');
const path = require('path');
let { execFile } = require('child_process');
const bridge = require('./bridge');
const lazy = require('./lazy');
const updater = lazy(() => require('./updater')); // first used 20 s after launch
// security guards (docs/SECURITY.md): only Gloo's own pages reach these IPC handlers; no navigation, popups or webviews
const sec = require('./security');
sec.guardIpc(ipcMain, __dirname);
sec.lockDown(app, shell);
// the app was called "Sparkwire Companions" before it became Gloo: keep using that data folder so nobody loses their tasks and history
app.setPath('userData', path.join(app.getPath('appData'), 'Sparkwire Companions'));
/* ---------- test hooks: inert unless the env vars are set, and never in the installed app ----------
   GLOO_FAKE_WINDOW (tools/perf-cpu.js, tools/test-crash-e2e.js) and GLOO_TEST (tests/e2e) only work when Gloo runs
   from source (`electron .`): a packaged Gloo ignores them, so nobody can switch its blocking off with an env var.
   (The packaged app also has Node's --inspect and ELECTRON_RUN_AS_NODE fused off, see tools/after-pack.js.) */
const DEV = !app.isPackaged;
// a separate data folder (tests, or a second profile); set before the single-instance lock, which lives in it
if (process.env.GLOO_USER_DATA) app.setPath('userData', path.resolve(process.env.GLOO_USER_DATA));
// a fixed "window in front" instead of asking macOS, so tests never trigger permission prompts; counts the looks
const FAKE_WINDOW = DEV && process.env.GLOO_FAKE_WINDOW === '1';
/* End-to-end hooks (GLOO_TEST=1, set only by tests/e2e/fixtures.js). A test run gets its own data folder, never
   touches other apps (see TEST_SAFE below), and lets the test set the window in front, the other visible windows,
   the cursor, the idle time and the clock. Playwright reaches it as global.__glooTest. */
const E2E = DEV && process.env.GLOO_TEST === '1';
const e2e = E2E
  ? {
      front: null, // the window in front, as macSample() would report it: { app, id, title, url, b: {x,y,width,height} }
      visible: [], // other visible windows, as visibleWindows() would report them
      cursor: { x: -1000, y: -1000 }, // the real mouse never reaches a test run
      idle: 0, // seconds since the last key press or mouse move
      offset: 0, // added to Date.now() in the main process and the pages
      calls: [], // what Gloo would have done outside itself: [kind, ...args]
      state: () => state,
      guardOn: () => guardOn,
      win: () => win,
      statsWin: () => statsWin,
      // what Gloo last asked of the overlay (the real window always lets clicks through and stays below your apps)
      get clickThrough() {
        const m = global.__glooPerf.mouse || [];
        return m.length ? m[m.length - 1] : true;
      },
      get onTop() {
        return global.__glooPerf.onTop;
      },
      looks: () => global.__glooPerf.samples, // how many times the guard has looked at the window in front
      setClock(ms) {
        e2e.offset = ms;
        for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) e2e.clockInto(w.webContents);
      },
      realNow: Date.now,
      setNow: (t) => e2e.setClock(t - e2e.realNow()), // pretend it is time t (ms) from now on
      // the pages' clock: Date.now() and new Date() move with the offset; timers and animation run in real time.
      // The preloads install the same clock from the --gloo-e2e-clock argument (no IPC: nothing waits on main).
      clockScript: () =>
        `(window.__glooClock || (() => { const R = Date, c = (window.__glooClock = { offset: 0 }); class D extends R { constructor(...a) { a.length ? super(...a) : super(R.now() + c.offset); } static now() { return R.now() + c.offset; } } window.Date = D; })(), window.__glooClock.offset = ${Number(e2e.offset) || 0})`,
      clockInto: (wc) => wc.executeJavaScript(e2e.clockScript()).catch(() => {}),
      clockArgs: () => ['--gloo-e2e-clock=' + (Number(e2e.offset) || 0)],
    }
  : null;
if (E2E) {
  global.__glooTest = e2e;
  if (!process.env.GLOO_USER_DATA) app.setPath('userData', path.join(app.getPath('temp'), 'gloo-e2e-' + process.pid));
  Date.now = () => e2e.realNow() + e2e.offset;
  app.commandLine.appendSwitch('mute-audio');
}
/* A test run can never block or touch the person's real apps: no AppleScript or `open` (so no tab is ever closed and
   no app brought forward), no links, no notifications, no login item; and the overlay is invisible, never on top,
   never takes the keyboard and lets every click through (what Gloo asked for is recorded in __glooPerf.mouse). */
const TEST_SAFE = FAKE_WINDOW || E2E;
const record = (...a) => void (e2e && e2e.calls.push(a));
if (TEST_SAFE) {
  execFile = (cmd, args, opts, cb) => {
    record('exec', cmd, ...(Array.isArray(args) ? args.slice(-1) : []));
    const done = typeof opts === 'function' ? opts : cb;
    if (done) setImmediate(() => done(new Error('disabled in tests'), '', ''));
  };
  shell.openExternal = async (url) => record('openExternal', url);
  shell.openPath = async () => '';
  shell.showItemInFolder = (p) => record('showItemInFolder', p);
  Notification.isSupported = () => false;
  app.setLoginItemSettings = () => {};
}
function testSafeWindow(w) {
  if (!TEST_SAFE) return;
  const ignore = w.setIgnoreMouseEvents.bind(w);
  global.__glooPerf.mouse = [];
  w.setIgnoreMouseEvents = (v) => (global.__glooPerf.mouse.push(!!v), ignore(true, { forward: true }));
  w.setAlwaysOnTop(false);
  w.setAlwaysOnTop = (v) => void (global.__glooPerf.onTop = !!v);
  w.setFocusable(false);
  w.focus = () => {};
  w.setOpacity(0);
  ignore(true, { forward: true });
}
global.__glooPerf = { samples: 0, visible: 0, fake: null };
Object.defineProperty(global.__glooPerf, 'blocking', { get: () => !!state.blocking });
/* ---------- crash-proofing: local error log, overlay recovery, crash-safe state copy (see resilience.js) ---------- */
const rz = require('./resilience').init(app, ipcMain, { crashReporter: require('electron').crashReporter });
const { writeAtomic } = require('./safefs');
const clickAway = require('./clickaway');
let overlayGuard = null;

// wantMouse: what the page last asked for, catch the mouse (over Gloo's own things) or let it through
let wantMouse = false;
let win = null,
  tray = null,
  hideTimer = null;
let state = { sound: true, quiet: false, size: 1, onTop: true, startup: false, name: 'Gloo' };

if (!app.requestSingleInstanceLock()) app.quit();

function workArea() {
  return screen.getPrimaryDisplay().workArea;
}

/* Where Gloo sits among other windows. Over full-screen apps by default (a full-screen Google Doc, and a full-screen
   YouTube video in strict mode, which has to get slimed too); "Show over full-screen apps" off keeps it out of them.
   On macOS a normal window only joins another app's full-screen Space when Gloo runs as a menu bar app (no Dock
   icon). So (desktop/overlaykind.js):
   - "Show Gloo in the Dock" off (the default): Electron makes Gloo a menu bar app (it hides the Dock icon).
   - "Show Gloo in the Dock" on: the overlay is a non-activating panel (`type: 'panel'`), which joins full-screen
     Spaces while Gloo keeps its Dock icon. A panel is always on every Space, full-screen ones too, so with
     "Show over full-screen apps" off the overlay stays a normal window.
   The window type is set when the window is made: when those settings change, rebuildOverlay makes it again. */
let levelKey = '';
const DOCK_ICON = path.join(__dirname, 'icon-1024.png');
const overlayKind = require('./overlaykind');
let winIsPanel = false;
function applyLevel() {
  if (!win) return;
  const plan = overlayKind.levelPlan({
    platform: process.platform,
    onTop: state.onTop,
    onFull: state.onFull,
    showDock: state.showDock,
    panel: winIsPanel,
    test: TEST_SAFE,
  });
  if (plan.rebuild) scheduleRebuild();
  if (plan.key === levelKey) return;
  levelKey = plan.key;
  win.setAlwaysOnTop(plan.top, plan.level);
  if (plan.spaces) {
    win.setVisibleOnAllWorkspaces(true, plan.spaces);
    if (plan.dock && app.dock)
      Promise.resolve(app.dock.show())
        .then(() => app.dock.setIcon(DOCK_ICON))
        .catch(() => {});
  }
}
/* The overlay is the wrong kind of window for the settings (the Dock or full-screen toggle just changed): make it
   again. The page reloads from its saved state, the same as after a crash. Never during a focus session (the slime
   wall, the guard and a strict lock stay exactly as they are); the next state after the session ends does it. */
let rebuildTimer = null;
function scheduleRebuild() {
  if (rebuildTimer || state.focusing || state.locked) return;
  // a moment for the page to save the setting it just changed
  rebuildTimer = setTimeout(() => {
    rebuildTimer = null;
    rebuildOverlay();
  }, 1500);
}
function rebuildOverlay() {
  if (!win || win.isDestroyed() || quitting || state.focusing || state.locked) return;
  const want = overlayKind.wantPanel({ platform: process.platform, showDock: state.showDock, onFull: state.onFull, test: TEST_SAFE });
  if (want === winIsPanel) return;
  const old = win,
    hidden = !old.isVisible();
  rz.log.info('overlay', want ? 'making the overlay a panel (Dock icon on, over full-screen apps)' : 'making the overlay a normal window');
  resetOverlayInput();
  win = null;
  levelKey = '';
  old.destroy(); // first: the page saved its settings a moment ago, and two pages never write the state at once
  createWindow({ panel: want, hidden });
}
// at launch: the kind the saved settings ask for, so the overlay isn't made twice
function panelAtLaunch() {
  let text = '';
  try {
    text = require('fs').readFileSync(rz.stateFile, 'utf8');
  } catch (e) {}
  const s = overlayKind.savedSettings(text);
  state.showDock = s.showDock;
  state.onFull = s.onFull;
  return overlayKind.wantPanel({ platform: process.platform, showDock: s.showDock, onFull: s.onFull, test: TEST_SAFE });
}
function createWindow(opts) {
  opts = opts || {};
  const wa = workArea();
  winIsPanel = !!opts.panel;
  const w = new BrowserWindow(
    overlayKind.windowOptions(
      {
        x: wa.x,
        y: wa.y,
        width: wa.width,
        height: wa.height,
        transparent: true,
        frame: false,
        hasShadow: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        backgroundColor: '#00000000',
        show: false,
        webPreferences: {
          preload: path.join(__dirname, 'preload.js'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          backgroundThrottling: false,
          additionalArguments: E2E ? e2e.clockArgs() : [],
        },
      },
      winIsPanel,
    ),
  );
  win = w;
  testSafeWindow(win);
  applyLevel();
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, 'overlay.html'));
  overlayGuard = rz.watchOverlay(win, {
    reset: resetOverlayInput,
    hidden: () => {
      setHidden(true);
      buildTray();
    },
  });
  // links (like "Send feedback") open in the real browser, never inside the overlay
  win.webContents.setWindowOpenHandler(({ url }) => {
    sec.openExternal(shell, url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  // another app, the desktop or another Space took the keyboard: the page closes its menu and panel
  win.on('blur', () => send('cmd', { a: 'away' }));
  win.webContents.on('did-start-loading', () => (wantMouse = false));
  // made again while hidden (rebuildOverlay): it stays hidden
  if (opts.hidden) setHidden(true);
  else w.once('ready-to-show', () => !w.isDestroyed() && w.showInactive());
  // a test run: the page's clock follows the test clock (testSafeWindow has already made the window inert)
  if (E2E) w.webContents.on('dom-ready', () => e2e.clockInto(w.webContents));
  w.on('closed', () => {
    if (win === w) win = null;
  });
}

function fit() {
  if (!win) return;
  const wa = workArea();
  win.setBounds({ x: wa.x, y: wa.y, width: wa.width, height: wa.height });
}

function send(ch, data) {
  if (win && !win.isDestroyed() && !win.webContents.isCrashed()) win.webContents.send(ch, data);
}

function showGoo() {
  clearTimeout(hideTimer);
  if (win) {
    if (overlayGuard) overlayGuard.revive();
    setHidden(false);
    win.showInactive();
  }
  buildTray();
}
function hideGoo(minutes) {
  if (!win) return;
  win.hide();
  setHidden(true);
  clearTimeout(hideTimer);
  if (minutes) hideTimer = setTimeout(showGoo, minutes * 60000);
  buildTray();
}
/* ---------- CPU and battery ----------
   The overlay runs with backgroundThrottling off, because macOS can report a transparent always-on-top window as
   covered, and Chromium would then freeze Gloo while it's on screen. While Gloo is hidden there is nothing to draw,
   so throttling goes on (no animation frames, slow timers) and a 1 s tick from here keeps the session timer and
   task reminders on time. The pointer is only watched while Gloo is on screen and the Mac is awake. */
let hiddenTick = null,
  cursorTimer = null,
  lastCursor = null,
  lastCursorAt = 0,
  cursorMovedAt = 0,
  sysAsleep = false;
function setHidden(hidden) {
  if (!win || win.isDestroyed()) return;
  try {
    win.webContents.setBackgroundThrottling(!!hidden);
  } catch (e) {}
  clearInterval(hiddenTick);
  hiddenTick = hidden ? setInterval(() => send('cmd', { a: 'tick' }), 1000) : null;
  if (hidden) stopCursorPoll();
  else startCursorPoll();
}
// Gloo watches the mouse even while clicks pass through the overlay
function startCursorPoll() {
  if (cursorTimer || sysAsleep) return;
  cursorTimer = setInterval(pollCursor, 50);
}
function stopCursorPoll() {
  clearInterval(cursorTimer);
  cursorTimer = null;
}
function pollCursor() {
  if (!win || win.isDestroyed() || !win.isVisible()) return;
  // a test run: the test's cursor, in the page's own coordinates
  const p = E2E ? e2e.cursor : screen.getCursorScreenPoint(),
    b = E2E ? { x: 0, y: 0 } : win.getBounds(),
    x = p.x - b.x,
    y = p.y - b.y,
    now = Date.now();
  // sent when the pointer moves, plus a slow refresh for a still pointer (Gloo may walk under it)
  const same = lastCursor && lastCursor.x === x && lastCursor.y === y;
  if (!same) cursorMovedAt = now;
  if (same && now - lastCursorAt < (now - cursorMovedAt > 5000 ? 1000 : 250)) return;
  lastCursor = { x, y };
  lastCursorAt = now;
  send('cursor', { x, y });
}
/* The page crashed, hung or broke: nothing of Gloo's may keep catching the mouse, keep the slime wall up or keep
   polling. The page sets everything up again when it reloads. */
function resetOverlayInput() {
  try {
    wantMouse = false;
    if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(true, { forward: true });
    stopBlockWatch();
    state.blocking = false;
    guardOn = false;
    clearTimeout(guardTimer);
    guardTimer = null;
    lastNeed = null;
    clearInterval(actTimer);
    actTimer = null;
    nextLine.arm(false);
  } catch (e) {
    rz.log.warn('reset', e);
  }
}

// the app window: study time, streaks and past sessions
let statsWin = null;
function openStats() {
  if (statsWin && !statsWin.isDestroyed()) {
    if (E2E) return statsWin.showInactive();
    statsWin.show();
    statsWin.focus();
    return;
  }
  statsWin = new BrowserWindow({
    width: 960,
    height: 720,
    minWidth: 560,
    minHeight: 480,
    title: state.name || 'Gloo',
    backgroundColor: '#f7f6f3',
    show: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload-stats.js'),
      contextIsolation: true,
      sandbox: true,
      additionalArguments: E2E ? e2e.clockArgs() : [],
    },
  });
  statsWin.loadFile(path.join(__dirname, 'stats.html'));
  // the only link in the window is "Send feedback"; it opens in the real browser
  statsWin.webContents.setWindowOpenHandler(({ url }) => {
    sec.openExternal(shell, url);
    return { action: 'deny' };
  });
  statsWin.webContents.on('will-navigate', (e) => e.preventDefault());
  statsWin.once('ready-to-show', () => (E2E ? statsWin.showInactive() : statsWin.show()));
  if (E2E) {
    statsWin.setOpacity(0);
    statsWin.setFocusable(false);
    statsWin.webContents.on('dom-ready', () => e2e.clockInto(statsWin.webContents));
  }
  statsWin.on('closed', () => {
    statsWin = null;
  });
}
ipcMain.on('start-session', () => {
  showGoo();
  send('cmd', { a: 'plan' });
});
ipcMain.on('open-stats', openStats);
function buildTray() {
  if (!tray) {
    const img = nativeImage.createFromPath(path.join(__dirname, 'tray.png'));
    tray = new Tray(img);
    tray.setToolTip('Gloo');
    tray.on('click', () => {
      if (process.platform !== 'darwin') {
        if (win && win.isVisible()) send('cmd', { a: 'panel', tab: 'focus' });
        else showGoo();
      }
    });
  }
  const visible = win && win.isVisible();
  const n = state.name || 'Gloo';
  tray.setContextMenu(
    Menu.buildFromTemplate([
      ...(update ? [{ label: `Update Gloo to ${update.version}…`, click: openUpdate }, { type: 'separator' }] : []),
      ...(process.platform === 'darwin' && !TEST_SAFE
        ? [
            {
              label: `Talk to ${n}`,
              accelerator: 'Alt+Space',
              click: listenToggle,
            },
          ]
        : []),
      {
        label: `Type to ${n}…`,
        click: () => {
          showGoo();
          send('cmd', { a: 'type-to-goo' });
        },
      },
      {
        label: `${n}’s menu…`,
        click: () => {
          showGoo();
          send('cmd', { a: 'menu' });
        },
      },
      { type: 'separator' },
      { label: 'Open Study Stats', click: openStats },
      {
        label: 'Start a focus session…',
        click: () => {
          showGoo();
          send('cmd', { a: 'plan' });
        },
      },
      { type: 'separator' },
      { label: visible ? `Hide ${n}` : `Show ${n}`, enabled: !(visible && state.locked), click: () => (visible ? hideGoo(0) : showGoo()) },
      { label: `Hide for 30 minutes`, enabled: !!visible && !state.locked, click: () => hideGoo(30) },
      {
        label: 'How Gloo works…',
        click: () => {
          showGoo();
          send('cmd', { a: 'guide' });
        },
      },
      { type: 'separator' },
      {
        label: 'Tasks…',
        click: () => {
          showGoo();
          send('cmd', { a: 'panel', tab: 'tasks' });
        },
      },
      {
        label: 'Settings…',
        click: () => {
          showGoo();
          send('cmd', { a: 'panel', tab: 'settings' });
        },
      },
      { type: 'separator' },
      {
        label: 'Size',
        submenu: [
          ['Small', 0.8],
          ['Medium', 1],
          ['Large', 1.25],
        ].map(([l, v]) => ({
          label: l,
          type: 'radio',
          checked: Math.abs(state.size - v) < 0.01,
          click: () => send('cmd', { a: 'set', k: 'size', v }),
        })),
      },
      { label: 'Sounds', type: 'checkbox', checked: !!state.sound, click: (m) => send('cmd', { a: 'set', k: 'sound', v: m.checked }) },
      { label: 'Quiet mode', type: 'checkbox', checked: !!state.quiet, click: (m) => send('cmd', { a: 'set', k: 'quiet', v: m.checked }) },
      {
        label: 'Stay on top of other windows',
        type: 'checkbox',
        checked: !!state.onTop,
        click: (m) => send('cmd', { a: 'set', k: 'onTop', v: m.checked }),
      },
      {
        label: 'Open when I log in',
        type: 'checkbox',
        checked: !!state.startup,
        click: (m) => send('cmd', { a: 'set', k: 'startup', v: m.checked }),
      },
      { type: 'separator' },
      { label: 'Quit', click: askQuit },
    ]),
  );
}

// quitting in the middle of a focus session ends it early, so ask first
let quitting = false;
async function askQuit() {
  if (!state.focusing || !win) {
    quitting = true;
    return app.quit();
  }
  const r = await dialog.showMessageBox({
    type: 'question',
    buttons: ['Keep focusing', 'Quit anyway'],
    defaultId: 0,
    cancelId: 0,
    message: `You're in a focus session`,
    detail: `Quitting ${state.name || 'Gloo'} ends the session early. It will show in your stats as ended early.`,
  });
  if (r.response !== 1) return;
  quitting = true;
  send('cmd', { a: 'quitting' });
  setTimeout(() => app.quit(), 1500); // in case the page doesn't answer
}
/* ---------- updates (see updater.js) ---------- */
let update = null,
  updating = false;
async function checkUpdates(manual) {
  if (E2E) return; // a test run never goes online
  if (!app.isPackaged && !process.env.GOO_UPDATE_TEST) return manual && send('update-status', { none: true, dev: true });
  if (state.updates === false && !manual) return;
  try {
    update = await updater.check();
  } catch (e) {
    if (manual) send('update-status', { err: 'Couldn’t reach GitHub. Check your connection.', check: true });
    return;
  }
  if (update) {
    send('update', { version: update.version, notes: update.notes, manual: !!manual });
    if (!manual) pingUpdate();
  } else if (manual) send('update-status', { none: true });
  buildTray();
}
/* A new version: tell the person even if Gloo is hidden. A system notification (at most once a day, never during
   a focus session; it waits for the session to end), plus a dot in the menu bar and an "Update" item at the top
   of the menu until it's installed. Clicking either shows the update card with the steps. */
let pinged = 0;
function pingUpdate() {
  if (!update || updating || updateFlow.busy()) return;
  if (tray && process.platform === 'darwin') tray.setTitle(' •');
  if (tray) tray.setToolTip(`Gloo: update ${update.version} is ready`);
  if (state.focusing || Date.now() - pinged < 22 * 3600e3 || !Notification.isSupported()) return;
  pinged = Date.now();
  const n = new Notification({
    title: `Gloo ${update.version} is ready`,
    body: 'Click to update. It takes about a minute, and your plans, streak and settings stay.',
    icon: path.join(__dirname, 'icon.png'),
  });
  n.on('click', openUpdate);
  n.show();
}
function openUpdate() {
  showGoo();
  if (update) send('update', { version: update.version, notes: update.notes, open: true });
}
ipcMain.on('check-updates', () => checkUpdates(true));
ipcMain.on('open-release', () =>
  sec.openExternal(shell, update && sec.isReleaseUrl(update.page) ? update.page : updater.RELEASES),
);
/* After the download: Gloo closes itself at the right moment so the new version can take its place (updateflow.js):
   saves first, never in the middle of a focus session, and only ever after the person tapped "Update now". */
const UPDATE_MARK = () => path.join(app.getPath('userData'), 'update-pending.json');
const updateFlow = require('./updateflow').create({
  send,
  isFocusing: () => !!state.focusing,
  isLocked: () => !!state.locked,
  setQuitting: () => (quitting = true),
  flushState: () => rz.flushState(),
  quitAndInstall: () => updater.quitAndInstall(), // Squirrel.Mac closes the windows, quits, swaps the app and reopens it
  relaunch: (execPath) => app.relaunch(execPath && require('fs').existsSync(execPath) ? { execPath } : undefined),
  launchInstaller: (exe) => updater.runInstallerAfterExit(exe),
  quit: () => app.quit(),
  exit: () => app.exit(0), // only if something kept Gloo from quitting for 10 s
  // a manual Mac update: if the old copy is opened again before the new one is in place, it shows the disk image again
  markPending: (r) => {
    try {
      writeAtomic(UPDATE_MARK(), JSON.stringify({ version: update && update.version, dmg: r.dmg || '', at: Date.now() }), { mode: 0o600 });
    } catch (e) {}
  },
});
ipcMain.on('update-saved', () => updateFlow.saved());
ipcMain.on('update-now', async () => {
  if (updateFlow.busy()) return updateFlow.retry(); // already downloaded, waiting for a session to end: try again now
  if (!update || updating) return;
  updating = true;
  try {
    const r = await updater.install(update, (pct) => send('update-progress', { pct }));
    if (updater.squirrelError()) rz.log.warn('update', 'Squirrel.Mac fell back: ' + updater.squirrelError());
    updateFlow.finish(r);
  } catch (e) {
    send('update-status', { err: String((e && e.message) || e).slice(0, 160) });
  } finally {
    updating = false;
  }
});
// Windows: how the last update's installer went (written by the helper in updater.js), into Gloo's own log once
function noteWindowsInstall() {
  const fs = require('fs'),
    f = path.join(app.getPath('userData'), 'updates', 'install.log');
  try {
    const lines = fs.readFileSync(f, 'utf8').trim().split(/\r?\n/).slice(-4).join(' | ');
    fs.rmSync(f, { force: true });
    const failed = !/installer exit 0\b/.test(lines);
    rz.log[failed ? 'warn' : 'info']('update', `Windows installer (now ${app.getVersion()}): ${lines.slice(0, 300)}`);
  } catch (e) {}
}
// a manual Mac update under way and this is the old copy opened again (Dock, Spotlight, login): show the disk image
// again and close, so the new version can still be dragged in. Returns true when Gloo shouldn't start.
function finishPendingUpdate() {
  const fs = require('fs');
  let mark = null;
  try {
    mark = JSON.parse(fs.readFileSync(UPDATE_MARK(), 'utf8'));
  } catch (e) {
    return false;
  }
  const what = require('./updateflow').pendingAtStart(mark, app.getVersion(), Date.now(), updater.newer);
  const dmg = mark && typeof mark.dmg === 'string' ? path.resolve(mark.dmg) : '',
    ours = dmg && path.dirname(dmg) === path.join(app.getPath('userData'), 'updates') && /\.dmg$/.test(dmg);
  const forget = (alsoDmg) => {
    try {
      fs.rmSync(UPDATE_MARK(), { force: true });
      if (alsoDmg && ours) fs.rmSync(dmg, { force: true });
    } catch (e) {}
  };
  if (what !== 'finish' || !ours || !fs.existsSync(dmg)) {
    forget(what === 'clean');
    return false;
  }
  shell.openPath(dmg);
  const r = dialog.showMessageBoxSync({
    type: 'info',
    message: `Finish updating Gloo to ${mark.version}`,
    detail:
      'In the Gloo window that opened, drag Gloo into Applications and choose Replace, then open Gloo from Applications. Your plans and streak are kept.',
    buttons: ['OK', 'Use this version for now'],
    defaultId: 0,
    cancelId: 0,
  });
  if (r === 1) {
    forget(false);
    return false;
  }
  return true;
}
ipcMain.on('quit-now', () => {
  quitting = true;
  app.quit();
});
// Cmd+Q or Quit from the Dock asks too; shutting down or logging out never waits on Gloo
app.on('before-quit', (e) => {
  if (E2E || quitting || !state.focusing || !win) return;
  e.preventDefault();
  askQuit();
});
ipcMain.on('interactive', (_e, on) => {
  wantMouse = !!on;
  if (!win) return;
  win.setIgnoreMouseEvents(!on, { forward: true });
});
// the page opened its menu, its panel or a card with a text box: take the keyboard, so a click anywhere else closes them (see clickaway.js)
// (pop: the menu or the panel, which the person just opened; a card with a text box may appear on its own, so it never steals)
ipcMain.on('focus', (_e, pop) => {
  clickAway.makeKey(win, { wantMouse: () => wantMouse, app, platform: process.platform, test: TEST_SAFE || !pop });
});
ipcMain.on('blur', () => {
  if (win) win.blur();
});
ipcMain.on('notify', (_e, o) => {
  if (!o) return;
  const title = sec.text(o.title, 120),
    body = sec.text(o.body, 400);
  if (E2E) return void e2e.calls.push(['notify', title, body]);
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: path.join(__dirname, 'icon.png'), silent: false });
  n.on('click', () => {
    showGoo();
    send('cmd', { a: 'panel', tab: 'tasks' });
  });
  n.show();
});
let loginItem = null;
ipcMain.on('state', (_e, s) => {
  const wasFocusing = state.focusing;
  state = Object.assign(state, sec.cleanState(s));
  if (wasFocusing && !state.focusing && update) setTimeout(pingUpdate, 5000);
  if (wasFocusing && !state.focusing) setTimeout(() => updateFlow.sessionChanged(), 1500); // an update waiting for the session to end
  applyLevel();
  // a system call each time: only when the setting actually changes
  if (loginItem !== !!state.startup) {
    loginItem = !!state.startup;
    try {
      app.setLoginItemSettings({ openAtLogin: loginItem });
    } catch (e) {}
  }
  buildTray();
});
ipcMain.on('hide-for', (_e, min) => {
  if (state.locked) return send('cmd', { a: 'locked' }); // a strict session keeps Gloo on screen
  hideGoo(min);
});

/* ---------- AI hand-off: opens the user's own Claude or ChatGPT with the question prefilled ---------- */
ipcMain.on('open-ai', (_e, o) => {
  const provider = o && o.provider,
    q = encodeURIComponent(sec.text(o && o.prompt, 6000));
  let url;
  if (provider === 'claude')
    url = app.getApplicationNameForProtocol('claude://') ? `claude://claude.ai/new?q=${q}` : `https://claude.ai/new?q=${q}`;
  else url = `https://chatgpt.com/?q=${q}`;
  sec.openExternal(shell, url);
});

/* ---------- optional focus guard: which app/site is in front (only while a focus session runs, only if the user turned it on) ---------- */
let guardTimer = null,
  getWin = null,
  lastSample = null,
  lastWork = null;
async function loadGetWindows() {
  if (getWin !== null) return getWin;
  try {
    const m = await import('get-windows');
    getWin = m.activeWindow;
  } catch (e) {
    getWin = false;
  }
  return getWin;
}
// macOS: everything comes from AppleScript, so the permissions are the normal macOS prompts
// ("control Google Chrome", "Accessibility") and nothing reads the screen.
const OSA_FRONT = `tell application "System Events"
  set p to first application process whose frontmost is true
  set appName to name of p
  set bid to ""
  try
    set bid to bundle identifier of p
  end try
end tell
set t to ""
set geo to ""
set ax to "1"
try
  tell application "System Events" to tell p
    set w to front window
    set t to name of w
    set pos to position of w
    set sz to size of w
    set geo to ((item 1 of pos) as text) & "," & ((item 2 of pos) as text) & "," & ((item 1 of sz) as text) & "," & ((item 2 of sz) as text)
  end tell
on error errMsg
  if errMsg contains "assistive" or errMsg contains "not allowed" then set ax to "0"
end try
return appName & "|" & bid & "|" & ax & "|" & geo & "|" & t`;
const CHROMIUM = ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Arc', 'Chromium', 'Vivaldi', 'Opera'];
function osa(script, timeout) {
  return new Promise((res) =>
    execFile('osascript', ['-e', script], { timeout }, (err, out, errOut) =>
      res({ out: err ? '' : String(out).replace(/\n$/, ''), err: err ? String(errOut || err.message || '') : '' }),
    ),
  );
}
// asked only for the browser that is actually in front, so macOS never prompts about apps you don't use
async function browserTab(appName) {
  const chromium = CHROMIUM.includes(appName);
  if (!chromium && appName !== 'Safari') return null;
  const s = chromium
    ? `tell application "${appName}"\n set tb to active tab of front window\n return (URL of tb) & linefeed & (title of tb)\nend tell`
    : 'tell application "Safari"\n return (URL of front document) & linefeed & (name of front document)\nend tell';
  const r = await osa(s, 4000);
  if (r.err) {
    const denied = /-1743|not authori[sz]ed|not allowed/i.test(r.err);
    if (denied) {
      deniedBrowsers.add(appName);
      forgetAllowed(appName);
    } else rememberAllowed(appName); // it answered (just no window open): permission is there
    return { denied, url: '', title: '' };
  }
  rememberAllowed(appName); // this browser said yes, so it's fine to ask it about its other windows too
  const [url, ...t] = r.out.split('\n');
  return { denied: false, url: url || '', title: t.join(' ') };
}
async function macSample() {
  const r = await osa(OSA_FRONT, 2500);
  if (r.err || !r.out) return { fail: /-1743|not authori[sz]ed|not allowed/i.test(r.err) ? 'automation' : 'unknown' };
  const parts = r.out.split('|'),
    [appName, bid, ax, geo] = parts,
    title = parts.slice(4).join('|');
  const [x, y, w, h] = (geo || '').split(',').map(Number),
    tab = await browserTab(appName);
  return {
    app: appName,
    id: bid,
    title: (tab && tab.title) || title || '',
    url: (tab && tab.url) || '',
    b: w ? { x, y, width: w, height: h } : null,
    ax: ax === '1',
    tabDenied: !!(tab && tab.denied),
    browser: tab ? appName : '',
  };
}
async function sampleWindow() {
  global.__glooPerf.samples++;
  // a test run: nothing set in front means Gloo itself is (a null answer would mean "no permission" on a Mac)
  if (E2E) return Object.assign({ id: '', title: '', url: '', b: null, ax: true }, e2e.front || { app: 'Gloo' });
  if (FAKE_WINDOW)
    return (
      global.__glooPerf.fake || {
        app: 'Google Chrome',
        id: 'com.google.Chrome',
        title: 'Doc',
        url: 'https://docs.google.com/document/d/x',
        b: { x: 0, y: 0, width: 1200, height: 800 },
        ax: true,
        browser: 'Google Chrome',
      }
    );
  if (process.platform === 'darwin') return macSample();
  const gw = await loadGetWindows();
  if (!gw) return null;
  const w = await gw();
  if (!w) return null;
  return { app: w.owner.name, id: w.owner.bundleId || w.owner.path, title: w.title || '', url: w.url || '', b: w.bounds, ax: true };
}
/* Other windows that are visible next to the one in front (split screen, a second monitor-sized window).
   macOS: asks browsers you've already allowed (never a new permission prompt) for each window's tab and position,
   and System Events for the names and positions of other visible apps' windows (no titles, no contents).
   Windows: the list of open windows, front to back. Only runs during focus, every few seconds. */
const allowedBrowsers = new Set();
// remembered across restarts, so the checklist doesn't forget a browser you already allowed
const ALLOWED_FILE = () => path.join(app.getPath('userData'), 'allowed-browsers.json');
try {
  JSON.parse(require('fs').readFileSync(ALLOWED_FILE(), 'utf8')).forEach((n) => allowedBrowsers.add(n));
} catch (e) {}
function saveAllowed() {
  try {
    writeAtomic(ALLOWED_FILE(), JSON.stringify([...allowedBrowsers]));
  } catch (e) {}
}
function rememberAllowed(n) {
  deniedBrowsers.delete(n);
  if (!allowedBrowsers.has(n)) (allowedBrowsers.add(n), saveAllowed());
}
function forgetAllowed(n) {
  if (allowedBrowsers.delete(n)) saveAllowed();
}
const JXA_BROWSERS = (names) => `
const out = [];
for (const n of ${JSON.stringify(names)}) {
  try {
    const a = Application(n);
    if (!a.running()) continue;
    const safari = n === 'Safari';
    for (const w of a.windows()) {
      try {
        if (safari ? w.miniaturized() : w.minimized()) continue;
        if (!w.visible()) continue;
        const t = safari ? w.currentTab() : w.activeTab();
        const b = w.bounds();
        out.push({ app: n, url: t.url() || '', title: safari ? t.name() || '' : t.title() || '', b: { x: b.x, y: b.y, width: b.width, height: b.height } });
      } catch (e) {}
    }
  } catch (e) {}
}
JSON.stringify(out);`;
const JXA_APPS = `
const se = Application('System Events'), out = [];
const ps = se.processes.whose({ visible: true, backgroundOnly: false })();
for (const p of ps) {
  try {
    const name = p.name();
    if (${JSON.stringify(CHROMIUM.concat(['Safari', 'Electron', 'Gloo', 'Gloo']))}.includes(name)) continue;
    const ws = p.windows();
    for (let i = 0; i < Math.min(ws.length, 4); i++) {
      try {
        const w = ws[i];
        let mini = false;
        try { mini = w.attributes.byName('AXMinimized').value(); } catch (e) {}
        if (mini) continue;
        const pos = w.position(), sz = w.size();
        let bid = '';
        try { bid = p.bundleIdentifier() || ''; } catch (e) {}
        out.push({ app: name, bid, url: '', title: '', b: { x: pos[0], y: pos[1], width: sz[0], height: sz[1] } });
      } catch (e) {}
    }
  } catch (e) {}
}
JSON.stringify(out);`;
function jxa(script, timeout) {
  return new Promise((res) =>
    execFile('osascript', ['-l', 'JavaScript', '-e', script], { timeout }, (err, out) => {
      if (err) return res([]);
      try {
        res(JSON.parse(String(out)));
      } catch (e) {
        res([]);
      }
    }),
  );
}
let gwOpen = null;
async function loadOpenWindows() {
  if (gwOpen !== null) return gwOpen;
  try {
    const m = await import('get-windows');
    gwOpen = m.openWindows;
  } catch (e) {
    gwOpen = false;
  }
  return gwOpen;
}
async function visibleWindows() {
  global.__glooPerf.visible++;
  if (E2E) return { z: true, list: e2e.visible.slice() };
  if (FAKE_WINDOW) return { z: false, list: [] };
  if (process.platform === 'darwin') {
    const [br, apps] = await Promise.all([allowedBrowsers.size ? jxa(JXA_BROWSERS([...allowedBrowsers]), 3000) : [], jxa(JXA_APPS, 3000)]);
    return { z: false, list: br.concat(apps) };
  }
  const ow = await loadOpenWindows();
  if (!ow) return { z: true, list: [] };
  const ws = (await ow()) || [];
  return {
    z: true,
    list: ws
      .filter((w) => w.bounds && w.bounds.x > -30000 && !/sparkwire|gloo|electron/i.test((w.owner && w.owner.name) || ''))
      .map((w) => ({
        app: (w.owner && w.owner.name) || '',
        bid: (w.owner && (w.owner.bundleId || w.owner.path)) || '',
        url: w.url || '',
        title: w.title || '',
        b: w.bounds,
      })),
  };
}
let visTick = 0;
let guardBusy = false,
  lastNeed = null;
function guardStatus(s) {
  const key = JSON.stringify(s);
  if (key !== lastNeed) {
    lastNeed = key;
    send('guard-status', s);
  }
}
let guardOn = false;
ipcMain.on('guard', (_e, on) => {
  clearTimeout(guardTimer);
  guardTimer = null;
  lastNeed = null;
  guardOn = !!on;
  if (on) guardTick();
});
ipcMain.on('blocking', (_e, on) => {
  state.blocking = !!on;
  stopBlockWatch();
  if (on) {
    lastGoodSample = Math.max(lastGoodSample, Date.now());
    blockWatch = setInterval(checkWall, 5000);
  }
  if (on || !guardOn) return;
  if (!guardBusy) guardTick(); // look again right away once the block is up or down
});
/* The slime wall never outlives the guard: if no look at the window in front has worked for 15 s (permission
   pulled, osascript stuck) or the guard is off, the page is told to clear the wall; if it doesn't within a few
   seconds, the page is restarted (which clears it for sure). */
let blockWatch = null,
  unblockSentAt = 0,
  lastGoodSample = 0;
function stopBlockWatch() {
  clearInterval(blockWatch);
  blockWatch = null;
  unblockSentAt = 0;
}
function checkWall() {
  if (!state.blocking) return stopBlockWatch();
  const now = Date.now();
  if (unblockSentAt) {
    if (now - unblockSentAt >= 4000) {
      rz.log.warn('wall', 'the page did not clear the slime wall');
      stopBlockWatch();
      if (overlayGuard) overlayGuard.recover('stuck wall');
    }
    return;
  }
  if (!guardOn || now - lastGoodSample > 15000) {
    rz.log.warn('wall', guardOn ? 'no look at the front window for 15 s: clearing the wall' : 'guard off: clearing the wall');
    unblockSentAt = now;
    send('cmd', { a: 'unblock' });
  }
}
/* How often the guard looks at the window in front: fast while a wall is up (closing the distraction clears it right
   away), normal while you're using the computer, slower when nobody has touched it for 30 s. */
function guardDelay() {
  if (state.blocking) return 450;
  let idle = 0;
  try {
    idle = E2E ? e2e.idle : powerMonitor.getSystemIdleTime(); // a CI runner has no keyboard: its idle time only grows
  } catch (e) {}
  return idle >= 30 ? 3000 : 1200;
}
// one look at the window in front, then the next one: quicker while a strict block is up, so closing the
// distraction clears the slime right away. Each payload carries the time the look started, so the page can
// ignore a look that began before you closed the tab.
let frontAtVis = '',
  lastVisTick = 0;
async function guardTick() {
  clearTimeout(guardTimer);
  guardTimer = null;
  if (!guardOn || sysAsleep) return; // asleep or locked: starts again on wake
  if (!guardBusy && win) {
    guardBusy = true;
    const at = Date.now();
    try {
      const w = await sampleWindow();
      if (w && !w.fail) lastGoodSample = Date.now(); // any answer means the guard works (Gloo itself in front too)
      if (!w || w.fail) {
        guardStatus({
          ok: false,
          need: process.platform !== 'darwin' ? 'unknown' : w && w.fail === 'automation' ? 'automation' : 'accessibility',
          app: 'System Events',
        });
      } else if (!/electron|sparkwire|gloo/i.test(w.app || '')) {
        guardStatus(
          w.tabDenied
            ? { ok: false, need: 'automation', app: w.browser }
            : !w.ax && !w.url
              ? { ok: true, need: 'accessibility' }
              : { ok: true },
        );
        lastSample = w;
        const ob = win.getBounds();
        const rel = (b) => (b ? { x: b.x - ob.x, y: b.y - ob.y, w: b.width, h: b.height } : null);
        // sent first, so the slower look at the other windows never makes this one late
        send('active-window', { at, app: w.app || '', bid: w.id || '', title: w.title || '', url: w.url || '', bounds: rel(w.b) });
        /* also check the other visible windows (split screen): every third look while a wall is up or after the window
           in front changed, otherwise every sixth (it's a heavier osascript call) */
        const front = [w.app, w.url, w.title, w.b && [w.b.x, w.b.y, w.b.width, w.b.height].join(',')].join('|');
        if (++visTick - lastVisTick >= (state.blocking || front !== frontAtVis ? 3 : 6)) {
          lastVisTick = visTick;
          frontAtVis = front;
          const vAt = Date.now(),
            v = await visibleWindows();
          const same = (o) =>
            o.app === w.app &&
            o.b &&
            w.b &&
            Math.abs(o.b.x - w.b.x) < 4 &&
            Math.abs(o.b.y - w.b.y) < 4 &&
            Math.abs(o.b.width - w.b.width) < 4;
          send('visible-windows', {
            at: vAt,
            z: v.z,
            list: v.list
              .filter((o) => !same(o))
              .map((o) => ({ app: o.app, bid: o.bid || '', title: o.title, url: o.url, bounds: rel(o.b) })),
          });
        }
      }
    } catch (e) {
      guardStatus({ ok: false, need: 'unknown' });
    } finally {
      guardBusy = false;
    }
  }
  if (guardOn && !sysAsleep && !guardTimer) guardTimer = setTimeout(guardTick, guardDelay());
}
// Screenshot of the window you're working in, only when you ask for help (or when you let Claude look).
// Never runs in the background and never saves anything to disk.
ipcMain.handle('capture-work', (_e, opts) => captureWork(opts));
async function captureWork(opts) {
  const need = process.platform === 'darwin' ? 'screen' : '';
  if (E2E) return { ok: false, need }; // a test run never reads the screen
  try {
    if (process.platform === 'darwin' && systemPreferences.getMediaAccessStatus('screen') !== 'granted') {
      await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).catch(() => {});
      if (systemPreferences.getMediaAccessStatus('screen') !== 'granted') return { ok: false, need };
    }
    const title = (lastSample && lastSample.title) || '';
    const big = opts && opts.read,
      size = big ? { width: 2400, height: 1600 } : { width: 1600, height: 1000 };
    const wins = (await desktopCapturer.getSources({ types: ['window'], thumbnailSize: size })).filter(
      (s) => !/sparkwire|gloo|electron/i.test(s.name || '') && !s.thumbnail.isEmpty(),
    );
    let pick = title && wins.find((s) => s.name && (s.name.includes(title) || title.includes(s.name)));
    // the part of the screen the picture shows (for drawing the next line in the right place)
    let area = pick && lastSample && lastSample.b ? lastSample.b : null;
    if (!pick) {
      pick = (await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1920, height: 1200 } }))[0];
      area = screen.getPrimaryDisplay().bounds;
    }
    if (!pick || pick.thumbnail.isEmpty()) return { ok: false, need };
    if (big) {
      // full size for reading the text; a smaller copy for an AI that looks at pictures. Both stay on this computer.
      const file = path.join(app.getPath('temp'), 'gloo-read-' + process.pid + '-' + Date.now() + '.png');
      fsx.writeFileSync(file, pick.thumbnail.toPNG(), { mode: 0o600 }); // readable by this user only; deleted after reading
      if (opts.noImage) return { ok: true, file, area, title: pick.name || title };
      const small = pick.thumbnail.resize({ width: Math.min(1400, pick.thumbnail.getSize().width) });
      return { ok: true, file, area, data: small.toJPEG(78).toString('base64'), title: pick.name || title };
    }
    if (opts && opts.data)
      return { ok: true, data: pick.thumbnail.toJPEG(78).toString('base64'), mime: 'image/jpeg', title: pick.name || title };
    clipboard.writeImage(pick.thumbnail);
    return { ok: true };
  } catch (e) {
    return { ok: false, need };
  }
}
/* ---------- help from a local AI (Ollama) ---------- */
const ai = lazy(() => require('./ai'));
const aiSetup = lazy(() => require('./ai-setup'), (m) => m.onProgress((p) => send('ai-setup', p))); // progress goes to the page as 'ai-setup'
ipcMain.handle('ai-status', async (_e, wanted, fresh) => {
  if (E2E) return { running: false, models: [], setup: { busy: false } };
  let st = await ai.status(wanted || '', !!fresh);
  // installed (by Gloo or by you) but not running: start it quietly instead of asking you to
  if (!st.running && !aiSetup.running() && aiSetup.installed() && (await aiSetup.start())) st = await ai.status(wanted || '', true);
  return Object.assign(st, { setup: Object.assign(aiSetup.plan(), { busy: aiSetup.running(), last: aiSetup.last() }) });
});
// "Set it up": installs Ollama and a model with no Terminal; progress goes to the page as 'ai-setup'
ipcMain.handle('ai-setup', () => (E2E ? { ok: false } : aiSetup.begin()));
/* What the AI gets to know about your screen when you ask: the app, window and address in front, and the text in
   that window (read on this computer with macOS text recognition), plus the picture itself for a model that can see.
   This is why it can answer "what's this doc about?" instead of asking you. Nothing is saved. */
const ocrMod = lazy(() => require('./ocr')),
  ocr = (...a) => ocrMod.ocr(...a),
  ocrRows = (...a) => ocrMod.ocrRows(...a);
function workInfo() {
  const w = lastWork || lastSample;
  if (!w) return null;
  let url = w.url || '';
  try {
    const u = new URL(url);
    url = u.host + u.pathname;
  } catch (e) {}
  return { app: w.app || '', title: w.title || '', url };
}
async function lookAtWork(want) {
  const info = workInfo(),
    out = { info, text: '', image: null };
  if (!want) return out;
  const shot = await captureWork({ read: true });
  if (!shot || !shot.ok) return Object.assign(out, { need: shot && shot.need });
  out.image = shot.data;
  try {
    out.text = (await ocr(shot.file)).slice(0, 6000);
  } catch (e) {}
  fsx.rm(shot.file, () => {});
  return out;
}
function screenBlock(look) {
  const lines = [];
  const i = look.info;
  if (i && (i.app || i.title)) {
    lines.push('What is in front of them right now:');
    if (i.app) lines.push(`- App: ${i.app}`);
    if (i.title) lines.push(`- Window or tab: “${i.title}”`);
    if (i.url) lines.push(`- Address: ${i.url}`);
  }
  if (look.text) lines.push('', 'Text visible in that window (read from the screen, may have small errors):', '<<<', look.text, '>>>');
  else if (look.need) lines.push('(You can’t see the contents of the window this time, only its name.)');
  return lines.length ? '\n\n' + lines.join('\n') : '';
}
ipcMain.handle('ai-ask', async (e, req) => {
  req = req || {};
  const look = await lookAtWork(!!req.screen);
  if (look.text) look.text = Helper.cleanScreen(look.text, 6000);
  const here = nextLine.here();
  const prompt =
    String(req.prompt || '').slice(0, 4000) +
    (here ? '\n\nWhere they were just working (the lines they typed most recently):\n<<<\n' + here.slice(-800) + '\n>>>' : '') +
    screenBlock(look);
  try {
    const r = await ai.ask(
      { prompt, system: req.system, model: req.model, history: req.history, image: req.vision ? look.image : null },
      (text) => {
        if (!e.sender.isDestroyed()) e.sender.send('ai-text', { id: req.id, text });
      },
    );
    return Object.assign({ ok: true, sawScreen: !!(look.text || (req.vision && look.image)), needScreen: look.need === 'screen' }, r);
  } catch (err) {
    return { ok: false, code: err.code || 'error', err: String((err && err.message) || err).slice(0, 200) };
  }
});
ipcMain.on('open-ollama', () => shell.openExternal('https://ollama.com/download').catch(() => {}));

/* ---------- Goo the agent: talk to Goo, it guides you or does it (desktop/goo-agent.js, core/agent.js) ---------- */
const GooAgent = require('./goo-agent');
const Hands = require('./hands');
const Ears = require('./ears');
const { items: ocrItems } = require('./ocr');
// A picture of the whole display Goo is on, full resolution, for reading its text. Owner-only temp file, deleted after reading.
async function captureScreen() {
  if (E2E) return { ok: false, need: 'screen' };
  if (process.platform === 'darwin' && systemPreferences.getMediaAccessStatus('screen') !== 'granted') {
    await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).catch(() => {});
    if (systemPreferences.getMediaAccessStatus('screen') !== 'granted') return { ok: false, need: 'screen' };
  }
  try {
    const d = win ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();
    const sf = d.scaleFactor || 1;
    const srcs = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(d.bounds.width * sf), height: Math.round(d.bounds.height * sf) } });
    const pick = srcs.find((x) => String(x.display_id) === String(d.id)) || srcs[0];
    if (!pick || pick.thumbnail.isEmpty()) return { ok: false, need: 'screen' };
    const file = path.join(app.getPath('temp'), 'gloo-look-' + process.pid + '-' + Date.now() + '.png');
    fsx.writeFileSync(file, pick.thumbnail.toPNG(), { mode: 0o600 });
    return { ok: true, file, area: d.bounds };
  } catch (e) {
    return { ok: false, need: 'screen' };
  }
}
// A test run never touches the real computer: the hands only record what they would have done.
const hands = TEST_SAFE
  ? {
      observe: async () => Object.assign({ items: [], secureField: false }, e2e && e2e.front ? e2e.front : { app: 'Gloo' }),
      act: async (step) => (record('agent', step.tool, JSON.stringify(step.args)), { ok: true }),
      toScreen: (p) => ({ x: Math.round(p.x * 1000), y: Math.round(p.y * 1000) }),
      area: () => ({ x: 0, y: 0, width: 1000, height: 1000 }),
    }
  : Hands.create({
      captureScreen,
      ocrItems: (file) => ocrItems(file, 12000),
      front: async () => {
        const w = await sampleWindow().catch(() => null);
        return w && !/electron|sparkwire|gloo/i.test(w.app || '') ? w : lastSample;
      },
      paste: (text) => pasteText(text),
      openExternal: (url) => sec.openAgentUrl(shell, url),
      rm: (file) => fsx.rm(file, () => {}),
    });
const agentUrl = (() => {
  const u = (require('../package.json').gloo || {}).agentUrl || (DEV && process.env.GLOO_AGENT_URL) || '';
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && !x.username && !x.password ? x.href : '';
  } catch (e) {
    return '';
  }
})();
const goo = GooAgent.create({
  ai: { json: (m, o) => ai.json(m, o), ask: (o) => ai.ask(o) },
  hands,
  send: (ch, data) => send(ch, data),
  cursor: () => (E2E ? e2e.cursor : screen.getCursorScreenPoint()),
  overlayOrigin: () => (win ? win.getBounds() : { x: 0, y: 0 }),
  cloud: agentUrl && !TEST_SAFE ? { url: agentUrl, fetch: (u, init) => require('electron').net.fetch(u, init) } : null,
  userData: app.getPath('userData'),
  shortcuts: {
    register: (k, fn) => {
      try {
        return !TEST_SAFE && globalShortcut.register(k, fn);
      } catch (e) {
        return false;
      }
    },
    unregister: (k) => {
      try {
        globalShortcut.unregister(k);
      } catch (e) {}
    },
  },
});
// Ears: hold Option+Space (or press and hold Goo) and talk; Goo hears it when you stop.
const ears = Ears.create({
  dir: __dirname,
  onEvent: (e) => {
    send('agent-hearing', e);
    if (e.t === 'final' && e.text && e.text.trim()) goo.hear(e.text);
    if (e.t === 'end') listenKeyDown = false;
  },
});
let listenKeyDown = false;
function listenToggle() {
  if (TEST_SAFE) return;
  if (ears.listening()) return ears.stop();
  if (process.platform !== 'darwin') return send('agent-hearing', { t: 'error', code: 'mac-only' });
  showGoo();
  listenKeyDown = true;
  ears.start();
}
app.whenReady().then(() => {
  if (TEST_SAFE || process.platform !== 'darwin') return;
  try {
    globalShortcut.register('Alt+Space', listenToggle);
  } catch (e) {}
});
ipcMain.on('listen-start', () => !TEST_SAFE && process.platform === 'darwin' && ears.start());
ipcMain.on('listen-stop', () => ears.stop());
ipcMain.on('listen-cancel', () => ears.cancel());
// typed instead of said (the "type to Goo" box), or a test
ipcMain.on('agent-hear', (_e, text, kind) => goo.hear(sec.text(text, 1000), { kind: ['plan', 'gloo', 'guide', 'ask', 'task'].includes(kind) ? kind : '' }));
ipcMain.on('agent-confirm-reply', (_e, id, yes) => goo.answer(Number(id) || 0, yes === true));
ipcMain.on('agent-stop', () => goo.stop());
ipcMain.handle('agent-memory', () => goo.memory());
ipcMain.on('agent-forget', (_e, fact) => goo.forget(sec.text(fact, 200)));
// ears: only where Goo can really listen (a Mac with the helper built in). A test run never listens.
ipcMain.handle('agent-info', () => ({ cloud: goo.cloudOn(), ears: !TEST_SAFE && process.platform === 'darwin' && !!Ears.binPath(__dirname), hotkey: 'Option+Space' }));

/* ---------- the next line (see desktop/nextline.js) ---------- */
const Helper = require('../core/helper.js');
const NextLine = require('./nextline');
// types the words where your cursor is: put them on the clipboard, press Paste, then put your clipboard back
function pasteText(text, refocus) {
  if (E2E) return void e2e.calls.push(['paste', text]); // nor the clipboard or the keyboard
  const keep = { text: clipboard.readText(), html: clipboard.readHTML(), image: clipboard.readImage() };
  clipboard.writeText(text);
  const restore = () =>
    setTimeout(() => {
      try {
        if (clipboard.readText() !== text) return; // you copied something new meanwhile: leave it
        if (!keep.image.isEmpty() && !keep.text) clipboard.writeImage(keep.image);
        else clipboard.write({ text: keep.text, html: keep.html || undefined });
      } catch (e) {}
    }, 900);
  const press = () => {
    if (process.platform === 'darwin')
      execFile('osascript', ['-e', 'tell application "System Events" to keystroke "v" using command down'], { timeout: 4000 }, restore);
    else if (process.platform === 'win32')
      execFile(
        'powershell',
        ['-NoProfile', '-Command', "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^v')"],
        { timeout: 6000, windowsHide: true },
        restore,
      );
  };
  if (refocus && lastSample) {
    openApp(lastSample);
    setTimeout(press, 350);
  } else press();
}
const nextLine = NextLine.create({
  idle: () => powerMonitor.getSystemIdleTime(),
  front: () => (lastSample && !/electron|sparkwire|gloo/i.test(lastSample.app || '') ? lastSample : null),
  capture: () => captureWork({ read: true, noImage: true }),
  rows: (file) => ocrRows(file),
  rm: (file) => fsx.rm(file, () => {}),
  complete: (messages) => ai.complete(messages),
  paste: pasteText,
  overlay: () => win.getBounds(),
  send: (ch, data) => send(ch, data),
  shortcuts: {
    register: (k, fn) => {
      try {
        return globalShortcut.register(k, fn);
      } catch (e) {
        return false;
      }
    },
    unregister: (k) => {
      try {
        globalShortcut.unregister(k);
      } catch (e) {}
    },
  },
});
ipcMain.on('nextline-arm', (_e, on, ctx) => nextLine.arm(!!on && process.platform === 'darwin' && !TEST_SAFE, ctx || {})); // its Tab shortcut is global
ipcMain.on('nextline-accept', () => nextLine.accept(true));
ipcMain.on('nextline-skip', () => nextLine.skip('skip'));
ipcMain.on('open-privacy', (_e, pane) => {
  if (process.platform !== 'darwin') return;
  const id =
    { automation: 'Privacy_Automation', screen: 'Privacy_ScreenCapture', microphone: 'Privacy_Microphone', speech: 'Privacy_SpeechRecognition' }[pane] || 'Privacy_Accessibility';
  shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${id}`).catch(() => {});
});
/* ---------- guided permission setup (macOS) ----------
   Shows what's allowed: Accessibility (which window is in front), and each browser you have (which tab is in front).
   Asking a browser only happens when you tap it, and only if it's open, so macOS never asks about apps you don't use. */
const deniedBrowsers = new Set();
const fsx = require('fs');
function installedBrowsers() {
  const dirs = ['/Applications', path.join(require('os').homedir(), 'Applications')];
  return CHROMIUM.concat(['Safari']).filter((n) => n === 'Safari' || dirs.some((d) => fsx.existsSync(path.join(d, n + '.app'))));
}
const running = (n) => jxa(`JSON.stringify(Application(${JSON.stringify(n)}).running())`, 3000).then((r) => r === true);
ipcMain.handle('perm-status', async () => {
  if (E2E) return { platform: process.platform, ok: true, items: [] }; // a test run asks macOS nothing (and needs nothing)
  if (process.platform !== 'darwin') return { platform: process.platform, ok: true, items: [] };
  const items = [{ id: 'accessibility', label: 'See which window is in front', ok: systemPreferences.isTrustedAccessibilityClient(false) }];
  for (const n of installedBrowsers()) {
    items.push({ id: 'browser:' + n, label: n, ok: allowedBrowsers.has(n), denied: deniedBrowsers.has(n), running: await running(n) });
  }
  // optional: lets the AI read your work when you ask it something
  items.push({
    id: 'screen',
    label: 'Read your work when you ask the AI',
    optional: true,
    ok: systemPreferences.getMediaAccessStatus('screen') === 'granted',
  });
  return { platform: 'darwin', ok: items.every((i) => i.ok || i.optional), items };
});
ipcMain.handle('perm-request', async (_e, id) => {
  if (E2E) return { ok: false }; // never a real macOS permission prompt from a test
  if (process.platform !== 'darwin') return { ok: true };
  if (id === 'accessibility') {
    if (!systemPreferences.isTrustedAccessibilityClient(true))
      shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility').catch(() => {});
    return { ok: systemPreferences.isTrustedAccessibilityClient(false) };
  }
  if (id === 'screen') {
    if (systemPreferences.getMediaAccessStatus('screen') === 'granted') return { ok: true };
    await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).catch(() => {}); // makes macOS list Gloo
    shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture').catch(() => {});
    return { ok: systemPreferences.getMediaAccessStatus('screen') === 'granted' };
  }
  const n = String(id).replace(/^browser:/, '');
  if (!CHROMIUM.includes(n) && n !== 'Safari') return { ok: false };
  if (!(await running(n))) return { ok: false, needOpen: true };
  const r = await browserTab(n); // the first time, macOS shows "Gloo wants to control ..."
  if (r && !r.denied) {
    rememberAllowed(n);
    return { ok: true };
  }
  deniedBrowsers.add(n);
  shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Automation').catch(() => {});
  return { ok: false, denied: true };
});
ipcMain.handle('perm-reset', async (_e, id) => {
  if (E2E) return { ok: false };
  if (process.platform !== 'darwin') return { ok: false };
  const service = id === 'screen' ? 'ScreenCapture' : 'Accessibility';
  await new Promise((r) => execFile('tccutil', ['reset', service, 'com.sparkwire.companions'], { timeout: 5000 }, () => r()));
  if (id === 'screen') await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).catch(() => {});
  else systemPreferences.isTrustedAccessibilityClient(true);
  shell
    .openExternal(`x-apple.systempreferences:com.apple.preference.security?Privacy_${id === 'screen' ? 'ScreenCapture' : 'Accessibility'}`)
    .catch(() => {});
  return { ok: true };
});
ipcMain.on('mark-work', () => {
  if (lastSample) lastWork = lastSample;
});

/* "Back to work": bring back the exact browser tab you were working in (Chrome, Edge, Brave, Arc, Safari on macOS),
   otherwise the last work app. Uses AppleScript, so macOS asks once for permission to control that browser. */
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
function openApp(w) {
  if (process.platform === 'darwin') execFile('open', w.id && !w.id.startsWith('/') ? ['-b', w.id] : ['-a', w.id || w.app], () => {});
  else if (w.id && w.id.toLowerCase().endsWith('.exe')) shell.openPath(w.id).catch(() => {});
}
ipcMain.on('back-to-work', () => backToWork());

/* "Close it": closes the blocked tab (or hides the blocked app) so you don't have to go back to it yourself,
   then brings your work back. Only touches a tab showing the blocked page (same site and path), so music on
   the same site (music.youtube.com) and every other tab stays open. */
function closeTabScript(appName, safari) {
  return `on run argv
  set target to item 1 of argv
  set n to 0
  tell application "${appName}"
    repeat with w in windows
      try
        ${safari ? 'set t to current tab of w' : 'set t to active tab of w'}
        if (URL of t) starts with target then
          close t
          set n to n + 1
        end if
      end try
    end repeat
  end tell
  return n as text
end run`;
}
function backToWork() {
  const w = lastWork;
  if (!w) return;
  if (process.platform === 'darwin' && w.url && (CHROMIUM.includes(w.app) || w.app === 'Safari')) {
    let target = w.url;
    try {
      const u = new URL(w.url);
      target = u.origin + u.pathname;
    } catch (e) {}
    execFile('osascript', ['-e', tabScript(w.app, w.app === 'Safari'), target], { timeout: 3000 }, (err, out) => {
      if (err || String(out).trim() !== 'ok') openApp(w);
    });
  } else openApp(w);
}
// https://www.youtube.com/watch?v=1 -> https://www.youtube.com/watch (only web pages)
function pageOf(url) {
  try {
    const u = new URL(String(url || ''));
    return /^https?:$/.test(u.protocol) ? u.origin + u.pathname : '';
  } catch (e) {
    return '';
  }
}
ipcMain.handle('close-distraction', async (_e, o) => {
  o = o || {};
  if (E2E) {
    e2e.calls.push(['close-distraction', String(o.app || ''), pageOf(o.url), !!o.bg]);
    return { closed: true };
  }
  const appName = String(o.app || ''),
    target = pageOf(o.url);
  let closed = false;
  if (process.platform === 'darwin' && appName) {
    if ((CHROMIUM.includes(appName) || appName === 'Safari') && target) {
      const r = await new Promise((res) =>
        execFile('osascript', ['-e', closeTabScript(appName, appName === 'Safari'), target], { timeout: 3000 }, (err, out) =>
          res(err ? 0 : parseInt(String(out), 10) || 0),
        ),
      );
      closed = r > 0;
    } else if (!CHROMIUM.includes(appName) && appName !== 'Safari' && !/gloo|electron|finder/i.test(appName)) {
      const r = await osa(
        `tell application "System Events" to set visible of (first application process whose name is ${JSON.stringify(appName)}) to false`,
        3000,
      );
      closed = !r.err;
    }
  }
  if (!o.bg) backToWork();
  return { closed };
});

/* Activity for the honesty check: only "seconds since the last key press or mouse move" (no keystrokes, no content),
   sent every 2 s while a focus session is running. */
let actTimer = null;
ipcMain.on('activity', (_e, on) => {
  clearInterval(actTimer);
  actTimer = null;
  if (on)
    actTimer = setInterval(() => {
      try {
        send('activity', { idle: E2E ? e2e.idle : powerMonitor.getSystemIdleTime() });
      } catch (e) {}
    }, 2000);
});

/* ---------- local bridge for the Claude Desktop extension (localhost only, token-protected) ---------- */
ipcMain.on('rpc-result', (_e, msg) => bridge.resolve(msg));
ipcMain.on('bridge-allow', (_e, on) => bridge.setEnabled(!!on));
ipcMain.on('reveal-extension', () => {
  try {
    const fs = require('fs'),
      dest = path.join(app.getPath('userData'), 'gloo-for-claude.mcpb');
    fs.copyFileSync(path.join(__dirname, 'gloo-for-claude.mcpb'), dest);
    shell.showItemInFolder(dest);
  } catch (e) {}
});

app.on('second-instance', () => {
  showGoo();
  openStats();
});
app.on('activate', () => {
  showGoo();
  openStats();
}); // clicking the Dock icon opens the app window
/* Opened straight from the download (the disk image or Downloads) instead of Applications: offer to move it there,
   since from anywhere else macOS keeps asking for permissions again and updates can't replace it. One click; Gloo
   moves itself and reopens. */
function offerMove() {
  if (process.platform !== 'darwin' || !app.isPackaged || app.isInApplicationsFolder()) return false;
  const r = dialog.showMessageBoxSync({
    type: 'info',
    message: 'Move Gloo to your Applications folder?',
    detail:
      'Gloo needs to live in Applications so it can update itself and keep its permissions. Click Move and it moves itself and opens again. (Afterward you can eject the Gloo disk and delete the download.)',
    buttons: ['Move to Applications', 'Not now'],
    defaultId: 0,
    cancelId: 1,
  });
  if (r !== 0) return false;
  try {
    return app.moveToApplicationsFolder({
      conflictHandler: (type) =>
        type === 'exists'
          ? dialog.showMessageBoxSync({
              type: 'question',
              message: 'Replace the Gloo that’s already in Applications?',
              detail: 'Your plans, streak and settings are kept.',
              buttons: ['Replace', 'Cancel'],
              defaultId: 0,
              cancelId: 1,
            }) === 0
          : true,
    });
  } catch (e) {
    dialog.showMessageBoxSync({
      type: 'warning',
      message: 'Gloo couldn’t move itself',
      detail: 'Open Finder, drag Gloo from the Gloo disk (or Downloads) into Applications, then open it from there.',
    });
    return false;
  }
}
// where the menu bar (or taskbar) icon is, so the guide can point at it
ipcMain.handle('tray-pos', () => {
  if (!tray || !win) return null;
  const t = tray.getBounds(),
    b = win.getBounds();
  return t && t.width ? { x: t.x - b.x, y: t.y - b.y, w: t.width, h: t.height } : null;
});
app.whenReady().then(() => {
  if (offerMove()) return; // it relaunches from Applications
  if (process.platform === 'darwin' && app.isPackaged && !TEST_SAFE && finishPendingUpdate()) {
    quitting = true;
    return app.quit(); // the old copy, opened in the middle of a manual update: the disk image is showing again
  }
  if (process.platform === 'win32') noteWindowsInstall();
  powerMonitor.on('shutdown', () => {
    quitting = true;
  });
  createWindow({ panel: panelAtLaunch() }); // first, so the overlay page starts loading while the rest is set up
  if (process.platform === 'darwin' && app.dock) app.dock.setIcon(DOCK_ICON); // when the Dock icon shows
  buildTray();
  if (!E2E) bridge.start((req) => send('rpc', req)); // a test run must not replace the real app's bridge token
  setTimeout(() => checkUpdates(false), 20000);
  updateTimer = setInterval(() => checkUpdates(false), 6 * 3600e3);
  screen.on('display-metrics-changed', fit);
  screen.on('display-added', fit);
  screen.on('display-removed', fit);
  startCursorPoll();
  // asleep or locked: no pointer to watch and no window in front to look at
  const sleepy = (on) => () => {
    sysAsleep = on;
    if (on) {
      stopCursorPoll();
      clearTimeout(guardTimer);
      guardTimer = null;
    } else {
      if (win && win.isVisible()) startCursorPoll();
      if (guardOn && !guardBusy) guardTick();
    }
  };
  powerMonitor.on('suspend', sleepy(true));
  powerMonitor.on('lock-screen', sleepy(true));
  powerMonitor.on('resume', sleepy(false));
  powerMonitor.on('unlock-screen', sleepy(false));
});
let updateTimer = null;
app.on('window-all-closed', (e) => {
  /* keep running in the tray */
});
app.on('will-quit', () => {
  resetOverlayInput(); // the wall and the mouse are let go even if the page never answered
  stopCursorPoll();
  clearInterval(hiddenTick);
  clearInterval(updateTimer);
  clearTimeout(hideTimer);
  clearTimeout(rebuildTimer);
  rz.flushState();
  nextLine.arm(false);
  globalShortcut.unregisterAll();
  bridge.stop();
  aiSetup.stop(); // the copy of Ollama Gloo started runs only while Gloo does
});
