// Pont de la fenêtre du storybook (liste des histoires, journal des actions).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sb', {
  stories: () => ipcRenderer.invoke('sb:stories'),
  open: (id, opts) => ipcRenderer.invoke('sb:open', id, opts),
  bounds: r => ipcRenderer.invoke('sb:bounds', r),
  reload: () => ipcRenderer.invoke('sb:reload'),
  devtools: () => ipcRenderer.invoke('sb:devtools'),
  onLog: fn => ipcRenderer.on('sb:log', (_e, v) => fn(v)),
});
