// Runs inside the renderer before the Vue app loads.
// contextIsolation is on, so the page can't touch Electron directly -
// this file exposes a tiny, safe API on window.desktop instead.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('desktop', {
  showOverlay: () => ipcRenderer.invoke('overlay:show'),
  hideOverlay: () => ipcRenderer.invoke('overlay:hide'),
  toggleOverlay: () => ipcRenderer.invoke('overlay:toggle'),
  getIdentity: () => ipcRenderer.invoke('identity:get'),
  setIgnoreMouseEvents: (ignore) =>
    ipcRenderer.send('overlay:set-ignore-mouse', ignore),
})
