const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pulse', {
  onUpdate: (listener) => ipcRenderer.on('prices:update', (_event, state) => listener(state)),
  onBarState: (listener) => ipcRenderer.on('bar:state', (_event, state) => listener(state)),
  refresh: () => ipcRenderer.send('prices:refresh'),
  togglePin: () => ipcRenderer.send('bar:toggle-pin'),
  toggleGhost: () => ipcRenderer.send('bar:toggle-ghost'),
  hide: () => ipcRenderer.send('bar:hide'),
  openSettings: () => ipcRenderer.send('bar:open-settings'),
  setOverControls: (over) => ipcRenderer.send('ghost:over-controls', over),
});
