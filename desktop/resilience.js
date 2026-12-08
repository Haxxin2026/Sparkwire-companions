/* Crash-proofing for the desktop shell (see desktop/log.js for what the log may hold).
   - Errors anywhere in the app (main process or a window) are written to a local log file. Nothing leaves the computer.
   - If the overlay's page crashes, hangs or keeps throwing errors, Gloo first makes the overlay let every click through
     (so a dead page can never sit over your screen catching the mouse), drops any slime wall, then reloads the page.
     A page that keeps crashing is reloaded at most 3 times a minute; after that the overlay is hidden until you show
     Gloo again from the menu bar.
   - A crash-safe copy of the saved state: the page's localStorage is the main copy, and every save is also written
     here to gloo-state.json (temp file, then rename), so a crash of the whole app can't lose more than a moment. */
const path = require('path'),
  fs = require('fs');
const Log = require('./log');
const { writeAtomic } = require('./safefs');

const STATE_MAX = 8 * 1024 * 1024;

function init(app, ipcMain, opts) {
  opts = opts || {};
  const dir = app.getPath('userData');
  const log = Log.create(path.join(dir, 'logs'));
  // native crashes leave a minidump in the app's own crashDumps folder; nothing is ever uploaded
  try {
    if (opts.crashReporter) opts.crashReporter.start({ uploadToServer: false, compress: true });
  } catch (e) {}
  let quitting = false;

  /* ---------- errors in the main process: log them and keep running ---------- */
  process.on('uncaughtException', (err) => {
    log.error('main', err);
    if (opts.onError) opts.onError(err);
  });
  process.on('unhandledRejection', (reason) => log.error('main-promise', reason instanceof Error ? reason : String(reason)));
  app.on('child-process-gone', (_e, d) => {
    if (d && d.reason !== 'clean-exit') log.warn('child-process-gone', `${d.type} ${d.reason} ${d.exitCode}`);
  });
  app.on('before-quit', () => (quitting = true));
  // Squirrel.Mac's quitAndInstall closes the windows before before-quit: that's not a crash either
  app.on('before-quit-for-update', () => (quitting = true));

  /* ---------- errors in a window: the page reports them through its preload ---------- */
  ipcMain.on('log-error', (_e, o) => {
    if (!o || typeof o !== 'object') return;
    log.error(String(o.where || 'page').slice(0, 20), {
      name: String(o.name || 'Error'),
      message: String(o.message || ''),
      stack: String(o.stack || ''),
    });
  });

  /* ---------- a crash-safe copy of the saved state ---------- */
  const stateFile = path.join(dir, 'gloo-state.json');
  const owners = new Set(); // only the overlay page reads and writes the state copy
  let pendingState = null,
    stateTimer = null;
  function flushState() {
    clearTimeout(stateTimer);
    stateTimer = null;
    if (pendingState == null) return;
    const s = pendingState;
    pendingState = null;
    try {
      writeAtomic(stateFile, s, { mode: 0o600 });
    } catch (e) {
      log.warn('state-save', e);
    }
  }
  ipcMain.on('state-save', (e, json, now) => {
    if (!owners.has(e.sender)) return;
    if (typeof json !== 'string' || json.length > STATE_MAX || json[0] !== '{') return;
    pendingState = json;
    if (now) return flushState();
    // saves come in bursts; one disk write every couple of seconds is plenty
    if (!stateTimer) stateTimer = setTimeout(flushState, 2000);
  });
  ipcMain.on('state-load', (e) => {
    let s = '';
    if (!owners.has(e.sender)) return void (e.returnValue = '');
    try {
      s = fs.readFileSync(stateFile, 'utf8');
      JSON.parse(s);
    } catch (err) {
      s = '';
    }
    e.returnValue = s;
  });

  /* ---------- the overlay window: recover from crashes, hangs and error storms ---------- */
  function watchOverlay(win, hooks) {
    hooks = hooks || {};
    const wc = win.webContents;
    owners.add(wc);
    let reloads = [],
      gaveUp = false,
      reloadTimer = null;
    const letGo = () => {
      try {
        if (!win.isDestroyed()) win.setIgnoreMouseEvents(true, { forward: true });
      } catch (e) {}
    };
    // the page is gone or broken: mouse back to your apps, and main.js drops the wall and stops polling for it
    const release = (why) => {
      letGo();
      if (hooks.reset) hooks.reset(why);
    };
    function recover(why) {
      release(why);
      if (quitting || win.isDestroyed()) return;
      const now = Date.now();
      reloads = reloads.filter((t) => now - t < 60000);
      if (reloads.length >= 3) {
        if (!gaveUp) log.error('overlay', `gave up after ${reloads.length} restarts in a minute (${why})`);
        gaveUp = true;
        try {
          win.hide();
        } catch (e) {}
        if (hooks.hidden) hooks.hidden();
        return;
      }
      reloads.push(now);
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => {
        reloadTimer = null;
        if (win.isDestroyed()) return;
        log.info('overlay', `restarting the page (${why})`);
        wc.reload();
      }, 400);
    }
    wc.on('render-process-gone', (_e, d) => {
      const reason = (d && d.reason) || 'unknown';
      if (reason === 'clean-exit' && quitting) return;
      log.error('render-process-gone', `${reason} (exit ${d && d.exitCode})`);
      recover('crashed: ' + reason);
    });
    // a hung page can't answer the mouse: let clicks through to your apps; still hung 5 s later, restart it
    let hangTimer = null;
    wc.on('unresponsive', () => {
      log.warn('overlay', 'page not responding');
      letGo();
      clearTimeout(hangTimer);
      hangTimer = setTimeout(() => {
        hangTimer = null;
        if (win.isDestroyed()) return;
        log.error('overlay', 'page hung for 5 s: restarting it');
        try {
          wc.forcefullyCrashRenderer(); // render-process-gone follows, which reloads it in a fresh process
        } catch (e) {
          recover('hung');
        }
      }, opts.hangMs || 5000);
    });
    wc.on('responsive', () => {
      clearTimeout(hangTimer);
      hangTimer = null;
      log.info('overlay', 'page responding again');
    });
    wc.on('preload-error', (_e, _p, err) => log.error('preload', err));
    wc.on('did-fail-load', (_e, code, desc, _url, isMain) => {
      if (isMain) log.error('overlay', `failed to load (${code} ${desc})`);
    });
    win.on('closed', () => (clearTimeout(reloadTimer), clearTimeout(hangTimer)));
    const onRecover = (e, why) => {
      if (win.isDestroyed() || e.sender !== wc) return;
      log.warn('overlay', 'page asked to restart (' + String(why || '').slice(0, 30) + ')');
      recover(String(why || 'page'));
    };
    ipcMain.on('overlay-recover', onRecover);
    win.on('closed', () => {
      ipcMain.removeListener('overlay-recover', onRecover);
      owners.delete(wc);
    });
    return {
      recover,
      // showing Gloo again from the menu bar after it gave up gives the page a fresh start
      revive() {
        if (!gaveUp || win.isDestroyed()) return;
        gaveUp = false;
        reloads = [];
        wc.reload();
      },
      get gaveUp() {
        return gaveUp;
      },
    };
  }

  return { log, watchOverlay, flushState, stateFile };
}

module.exports = { init };
