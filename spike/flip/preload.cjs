const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('spike', { done: (r) => ipcRenderer.send('result', r) });
