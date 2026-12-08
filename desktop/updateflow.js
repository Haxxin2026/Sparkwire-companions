/* What happens after "Update now" once the new version is downloaded and checked (see updater.js): Gloo closes
   itself at the right moment so the new version can take its place, and never leaves the person to quit it by hand.
     squirrel  Squirrel.Mac has the new app ready: save, then quitAndInstall() closes Gloo, swaps it and reopens it
     relaunch  the new app was copied over this one: save, then quit and open the new copy
     win       Windows: save, start a hidden helper that waits until Gloo has fully exited before it runs the
               installer (which reopens Gloo), then quit
     manual    Mac, when the app can't be replaced in place: the disk image is open; the card says Gloo will close so
               the new version can be dragged into Applications, then Gloo saves and quits a few seconds later. Until
               the new version first opens, the old copy won't quietly start again in the middle of it (pendingAtStart).
   Always: the page saves first (localStorage, the crash-safe gloo-state.json copy, a session record), then the quit.
   Never in the middle of a focus session (strict or not): it waits for the session to end and the card says so.
   Only ever runs after the person tapped "Update now"; nothing here starts on its own.
   Everything it touches comes in through `d`, so tools/test-updater.js can drive it with fakes. */
const SAVE_WAIT = 1500; // how long to wait for the page to say it saved (a hung page must not stop the update)
const MANUAL_CLOSE = 10000; // time to read the "Almost done" card before Gloo closes
const WATCHDOG = 10000; // if Gloo is somehow still running this long after asking it to quit, exit anyway
const PENDING_FOR = 15 * 60e3; // how long the old copy refuses to start quietly while a manual update is under way

function create(d) {
  const st = d.setTimeout || setTimeout,
    ct = d.clearTimeout || clearTimeout;
  let pending = null, // the install result waiting to be finished
    closing = false,
    manualTimer = null;

  function finish(r) {
    if (!r || closing) return 'busy';
    pending = r;
    if (d.isFocusing()) {
      d.send('update-status', { waiting: true, locked: !!(d.isLocked && d.isLocked()) });
      return 'waiting';
    }
    if (r.opened) {
      if (d.markPending) d.markPending(r);
      d.send('update-status', { opened: true, closeIn: MANUAL_CLOSE });
      ct(manualTimer);
      manualTimer = st(() => {
        manualTimer = null;
        // a session started while the card was up: wait for it
        if (d.isFocusing()) return void d.send('update-status', { waiting: true, locked: !!(d.isLocked && d.isLocked()) });
        go(r);
      }, MANUAL_CLOSE);
      return 'manual';
    }
    d.send('update-status', { closing: true });
    go(r);
    return 'closing';
  }

  // the focus session ended: an update that was waiting for it goes ahead now
  function sessionChanged() {
    if (pending && !closing && !manualTimer && !d.isFocusing()) finish(pending);
  }

  let acked = null;
  function saved() {
    if (acked) acked();
  }

  function go(r) {
    if (closing) return;
    closing = true;
    d.setQuitting(); // the before-quit "you're in a session" question must not stop it
    let done = false;
    const t = st(() => after(), SAVE_WAIT);
    acked = () => after();
    d.send('cmd', { a: 'update-quit' }); // the page saves everything now and answers 'update-saved'
    function after() {
      if (done) return;
      done = true;
      acked = null;
      ct(t);
      try {
        d.flushState(); // the crash-safe gloo-state.json copy, written now
      } catch (e) {}
      if (r.squirrel) d.quitAndInstall();
      else if (r.relaunch) {
        d.relaunch(r.execPath);
        d.quit();
      } else if (r.quit) {
        d.launchInstaller(r.installer); // detached; it waits until Gloo has exited
        d.quit();
      } else d.quit(); // manual: the disk image is open, the old copy closes so it can be replaced
      st(() => d.exit(), WATCHDOG);
    }
  }

  return {
    finish,
    sessionChanged,
    saved,
    retry: () => (pending && !closing ? finish(pending) : 'busy'),
    busy: () => !!pending,
    closing: () => closing,
  };
}

/* At start-up, a manual Mac update that was under way (marker written by markPending):
   'clean'  this is the new version (or newer): the marker and the old download can go
   'finish' this is the old copy, opened again while the new one was being dragged in: show the disk image again and
            don't start (unless the person says to use this version for now)
   'stale'  too old to matter: forget it and start normally */
function pendingAtStart(marker, version, now, newer) {
  if (!marker || typeof marker !== 'object' || !marker.version) return 'stale';
  if (!newer(String(marker.version), String(version))) return 'clean';
  const at = Number(marker.at) || 0;
  if (now - at < 0 || now - at > PENDING_FOR) return 'stale';
  return 'finish';
}

module.exports = { create, pendingAtStart, SAVE_WAIT, MANUAL_CLOSE, WATCHDOG, PENDING_FOR };
