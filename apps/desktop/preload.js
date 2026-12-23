'use strict';
const { contextBridge, ipcRenderer } = require('electron');
if (process.isMainFrame && location.protocol === 'boostfrog:') {
  contextBridge.exposeInMainWorld('__bfNative', {
    kind: 'desktop',
    open: (ext) => ipcRenderer.invoke('bf-open', ext),
    save: (name) => ipcRenderer.invoke('bf-save', name),
    read: (token) => ipcRenderer.invoke('bf-read', token),
    write: (token, data) => ipcRenderer.invoke('bf-write', token, data),
    launch: () => ipcRenderer.invoke('bf-launch'),
    onFile: (f) => { ipcRenderer.on('bf-file', (_e, t) => f(t)); }
  });
}
