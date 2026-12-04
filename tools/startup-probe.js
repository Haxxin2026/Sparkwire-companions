// Loaded into Gloo's main process by tools/measure-startup.js (NODE_OPTIONS=--require). Not part of the app.
// It keeps the run away from your real Gloo: a throwaway data folder (which also means its own single-instance lock),
// then reports when the overlay window is shown and when its page has painted two frames, and quits.
const { app } = require('electron');
const dir = process.env.GLOO_PROBE_DATA;
const setPath = app.setPath.bind(app);
app.setPath = (name, p) => setPath(name, name === 'userData' && dir ? dir : p);
if (dir) setPath('userData', dir);
const t0 = Number(process.env.GLOO_PROBE_T0) || Date.now();
const mark = (k) => process.stdout.write(`GLOO_PROBE ${k} ${Date.now() - t0}\n`);
app.on('ready', () => mark('ready'));
app.on('browser-window-created', (_e, win) => {
  win.once('show', () => {
    mark('show');
    win.webContents
      .executeJavaScript('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))')
      .then(() => {
        mark('painted');
        setTimeout(() => app.exit(0), 300);
      });
  });
});
setTimeout(() => app.exit(3), 30000);
