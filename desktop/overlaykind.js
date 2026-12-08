/* Which kind of macOS window the overlay is, and where it sits among other windows (applyLevel in main.js).
   Plain logic with no Electron in it, so tests/unit/overlaykind.test.js can check every case.

   macOS only lets a normal window join another app's full-screen Space when the app has no Dock icon (a menu bar
   app). A non-activating panel (Electron's `type: 'panel'`, an NSWindow with NSWindowStyleMaskNonactivatingPanel)
   can join it while the app keeps its Dock icon. So the overlay is a panel exactly when both "Show Gloo in the Dock"
   and "Show over full-screen apps" are on; every other case keeps the normal window it always had:
   - Dock icon off: the menu bar app path, unchanged.
   - "Show over full-screen apps" off: a panel can't stay out of full-screen Spaces (Electron's panel adds
     CanJoinAllSpaces and FullScreenAuxiliary to every setCollectionBehavior call), so it must be a normal window.
   - Windows: unchanged; `type: 'panel'` doesn't exist there.
   The window type is fixed when the window is made, so main.js makes the overlay again when the answer changes. */
(function () {
  // should the overlay be a panel? (test runs never use one: they keep the plain, invisible test window)
  function wantPanel(o) {
    return o.platform === 'darwin' && !!o.showDock && o.onFull !== false && !o.test;
  }

  // the two settings that pick the window kind, from the crash-safe state copy (gloo-state.json), so the overlay
  // is made the right kind at launch instead of being made again once the page has loaded
  function savedSettings(text) {
    try {
      const s = JSON.parse(text || 'null');
      const st = s && typeof s === 'object' && s.settings && typeof s.settings === 'object' ? s.settings : {};
      return { showDock: st.showDock === true, onFull: st.onFull !== false };
    } catch (e) {
      return { showDock: false, onFull: true };
    }
  }

  // the overlay's BrowserWindow options, plus `type: 'panel'` when it should be one
  function windowOptions(base, panel) {
    return panel ? Object.assign({}, base, { type: 'panel' }) : base;
  }

  /* What applyLevel does. o: { platform, onTop, onFull, showDock, panel (the overlay is one now) }.
     - level: setAlwaysOnTop(top, level).
     - spaces (macOS): setVisibleOnAllWorkspaces(true, spaces). skipTransformProcessType false is the only thing
       that makes Electron hide the Dock icon (the menu bar app path); a panel never needs that.
     - dock (macOS): show the Dock icon.
     - rebuild: the window is the wrong kind for these settings; main.js makes it again. */
  function levelPlan(o) {
    const mac = o.platform === 'darwin',
      full = o.onFull !== false,
      top = !!o.onTop || full,
      dock = mac && !!o.showDock,
      panel = mac && !!o.panel;
    const plan = {
      key: [top, full, dock, panel].join('|'),
      top,
      level: full ? 'screen-saver' : 'floating',
      spaces: null,
      dock: false,
      rebuild: mac && panel !== wantPanel({ platform: o.platform, showDock: o.showDock, onFull: o.onFull, test: o.test }),
    };
    if (mac) {
      plan.spaces = { visibleOnFullScreen: full, skipTransformProcessType: panel || !full || dock };
      plan.dock = !full || dock;
    }
    return plan;
  }

  const api = { wantPanel, savedSettings, windowOptions, levelPlan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
