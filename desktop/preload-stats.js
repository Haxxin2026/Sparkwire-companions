const { contextBridge, ipcRenderer } = require('electron');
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
