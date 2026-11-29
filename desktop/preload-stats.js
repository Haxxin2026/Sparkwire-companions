const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('gooApp', { startSession: () => ipcRenderer.send('start-session') });
