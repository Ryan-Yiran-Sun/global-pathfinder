const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('pathfinderDesktop', {
  exportPdf: (name) => ipcRenderer.invoke('export-pdf', name),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  fetchRates: () => ipcRenderer.invoke('fetch-rates'),
  fetchOfficialSource: (url) => ipcRenderer.invoke('fetch-official-source', url),
  readEvidenceAsset: (path) => ipcRenderer.invoke('read-evidence-asset', path),
  platform: process.platform,
})
