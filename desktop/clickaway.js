/* Click away to close: Gloo's right-click menu and its panel close when you click anywhere else, like a real menu.
   The overlay lets clicks through everywhere except over Gloo's own things, so a click on another app (or on the
   desktop, or another Space) never reaches the page. The only sign of it is that Gloo's window loses the keyboard.
   So: opening the menu or the panel takes the keyboard (makeKey below, in main.js), and losing it closes them
   (watch below, in the page, fed by the page's own `blur` and by main's window `blur`).
   Loaded by overlay.html (sets SW.clickAway) and required by main.js and the unit tests. */
(function (root) {
  /* The page side. hasFocus: is Gloo's window still the one with the keyboard; close: shut the menu and the panel.
     lost() is called on every sign the window lost the keyboard; the check runs a moment later, so a focus that
     bounces straight back (a re-render, a sheet that just closed) closes nothing, and two signals close once. */
  function watch(o) {
    const st = o.setTimeout || setTimeout,
      ct = o.clearTimeout || clearTimeout,
      delay = o.delay == null ? 120 : o.delay;
    let t = null;
    return {
      lost() {
        ct(t);
        t = st(() => {
          t = null;
          if (!o.hasFocus()) o.close();
        }, delay);
      },
      back() {
        ct(t);
        t = null;
      },
      pending: () => t !== null,
    };
  }

  /* The main side: give the overlay the keyboard when the page opens its menu or panel.
     - The mouse stays as the page last asked (wantMouse()): taking the keyboard used to leave the whole full-screen
       overlay catching clicks, until the pointer happened to cross Gloo again.
     - macOS can refuse a plain focus() when another app is in front (opened from the menu bar or a shortcut). Then
       the window never had the keyboard, so it never loses it and nothing would close. The person just asked for
       the panel, so Gloo asks to come forward. Never in a test run: those must not touch the person's apps. */
  function makeKey(win, o) {
    if (!win || win.isDestroyed()) return;
    win.setIgnoreMouseEvents(false);
    win.focus();
    win.setIgnoreMouseEvents(!o.wantMouse(), { forward: true });
    if (o.test || o.platform !== 'darwin' || !o.app) return;
    (o.setTimeout || setTimeout)(
      () => {
        if (win.isDestroyed() || !win.isVisible() || win.isFocused()) return;
        try {
          o.app.focus({ steal: true });
          win.focus();
        } catch (e) {}
      },
      o.retry == null ? 150 : o.retry,
    );
  }

  const api = { watch, makeKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.SW = root.SW || {}).clickAway = api;
})(globalThis);
