const { contextBridge, ipcRenderer, webFrame } = require('electron');
// end-to-end tests only: the test clock, in place before the page's own scripts run. main.js passes --gloo-e2e-clock
// only when it runs from source with GLOO_TEST=1 (never in the installed app); no IPC, so nothing waits on main.
const e2eClock = (process.argv || []).find((a) => a.startsWith('--gloo-e2e-clock='));
if (e2eClock)
  webFrame.executeJavaScript(
    `(window.__glooClock || (() => { const R = Date, c = (window.__glooClock = { offset: 0 }); class D extends R { constructor(...a) { a.length ? super(...a) : super(R.now() + c.offset); } static now() { return R.now() + c.offset; } } window.Date = D; })(), window.__glooClock.offset = ${Number(e2eClock.split('=')[1]) || 0})`,
  );
contextBridge.exposeInMainWorld('gooApp', {
  startSession: () => ipcRenderer.send('start-session'),
  // errors go to the local log (desktop/crashguard.js, desktop/log.js)
  logError: (o) =>
    ipcRenderer.send('log-error', {
      where: 'stats',
      name: String((o && o.name) || 'Error').slice(0, 60),
      message: String((o && o.message) || '').slice(0, 1000),
      stack: String((o && o.stack) || '').slice(0, 4000),
    }),
});
