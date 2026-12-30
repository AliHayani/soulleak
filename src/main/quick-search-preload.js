// Bridge for the Quick Search window: it asks the main window to search and play, and shows the answers.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('quickSearch', {
  ask: (msg) => ipcRenderer.send('quick-search-ask', msg),
  onOpen: (cb) => ipcRenderer.on('quick-search-open', (e, d) => cb(d)),
  onHidden: (cb) => ipcRenderer.on('quick-search-hidden', () => cb()),
  onAnswer: (cb) => ipcRenderer.on('quick-search-answer', (e, d) => cb(d))
});
