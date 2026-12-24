'use strict';
const { contextBridge, ipcRenderer } = require('electron');
if (process.isMainFrame && location.protocol === 'boostfrog:') {
  contextBridge.exposeInMainWorld('__bfNative', {
    kind: 'desktop',
    site: true,   // サイトの画面(共同編集)を中で開ける版
    open: (ext) => ipcRenderer.invoke('bf-open', ext),
    save: (name) => ipcRenderer.invoke('bf-save', name),
    read: (token) => ipcRenderer.invoke('bf-read', token),
    write: (token, data) => ipcRenderer.invoke('bf-write', token, data),
    launch: () => ipcRenderer.invoke('bf-launch'),
    newWindow: () => ipcRenderer.invoke('bf-window'),
    onFile: (f) => { ipcRenderer.on('bf-file', (_e, t) => f(t)); }
  });
}
