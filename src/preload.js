const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  getPlatform: () => ipcRenderer.invoke('get-platform'),
  setDefaultBrowser: () => ipcRenderer.invoke('set-default-browser'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
});
