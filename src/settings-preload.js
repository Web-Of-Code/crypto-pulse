const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pulseSettings', {
  get: () => ipcRenderer.invoke('settings:get'),
  update: (changes) => ipcRenderer.send('settings:update', changes),
  addAlert: (alert) => ipcRenderer.send('alerts:add', alert),
  removeAlert: (id) => ipcRenderer.send('alerts:remove', id),
  testAlert: () => ipcRenderer.send('alerts:test'),
  onAlertsBlocked: (listener) => ipcRenderer.on('alerts:blocked', () => listener()),
  search: (query) => ipcRenderer.invoke('coins:search', query),
  onChanged: (listener) => ipcRenderer.on('settings:changed', (_event, view) => listener(view)),
});
