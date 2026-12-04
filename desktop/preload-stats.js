const { contextBridge, ipcRenderer, webFrame } = require('electron');
if (process.env.GLOO_TEST === '1') webFrame.executeJavaScript(ipcRenderer.sendSync('e2e-clock')); // end-to-end tests only (see main.js)
contextBridge.exposeInMainWorld('gooApp', { startSession: () => ipcRenderer.send('start-session') });
