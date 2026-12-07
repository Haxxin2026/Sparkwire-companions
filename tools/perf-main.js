/* Headless host for `npm run test:perf`: renders the overlay page offscreen (no window on screen, no tray, no
   access to other apps). Without the desktop bridge the page runs in its browser-preview mode, so the strict-mode
   slime wall only draws: it can't close or block anything. Data goes to a throwaway folder. */
const { app, BrowserWindow, screen } = require('electron');
const path = require('path');
app.setPath('userData', process.env.GLOO_USER_DATA || path.join(app.getPath('temp'), 'gloo-perf'));
if (process.platform === 'darwin' && app.dock) app.dock.hide();
// PERF_GL=software: no GPU, like CI's runners (see tools/test-perf.js), to check that path locally
if (process.env.PERF_GL === 'software') app.disableHardwareAcceleration();
app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: +(process.env.PERF_W || 1440),
    height: +(process.env.PERF_H || 900),
    show: false,
    transparent: true,
    frame: false,
    backgroundColor: '#00000000',
    // Electron 42+ renders offscreen at 1x unless told otherwise; use the screen's scale like the real overlay does
    webPreferences: {
      offscreen: { deviceScaleFactor: screen.getPrimaryDisplay().scaleFactor },
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  win.webContents.setFrameRate(60);
  win.loadFile(path.join(__dirname, '..', 'desktop', 'overlay.html'));
});
app.on('window-all-closed', () => app.quit());
