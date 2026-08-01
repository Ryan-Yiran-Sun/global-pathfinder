const { app, BrowserWindow, dialog, ipcMain, shell, net, session } = require('electron')
const path = require('path')
const fs = require('fs')
const { readEvidenceAsset } = require('./evidence.cjs')

const allowedOfficialHosts = new Set(require('./official-source-hosts.json').hosts)
const assertOfficialUrl = (raw) => {
  const url = new URL(raw)
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !allowedOfficialHosts.has(url.hostname.toLowerCase())) throw new Error('Source host is not allowlisted')
  return url.toString()
}

const createWindow = () => {
  const win = new BrowserWindow({
    width: 1500,
    height: 960,
    minWidth: 980,
    minHeight: 680,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#f4f5f1',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  })
  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) win.loadURL(devUrl)
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', (event, url) => { if (!url.startsWith(devUrl || 'file://')) { event.preventDefault(); shell.openExternal(url) } })
}

app.whenReady().then(() => {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const isDev = Boolean(process.env.VITE_DEV_SERVER_URL)
    const policy = isDev ? "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' ws://127.0.0.1:5173;" : "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self';"
    callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [policy] } })
  })
  ipcMain.handle('export-pdf', async (event, suggestedName) => {
    const result = await dialog.showSaveDialog({ defaultPath: suggestedName || 'pathfinder-report.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }] })
    if (result.canceled || !result.filePath) return { canceled: true }
    const pdf = await event.sender.printToPDF({ printBackground: true, pageSize: 'A4', margins: { top: 0.45, bottom: 0.45, left: 0.5, right: 0.5 } })
    fs.writeFileSync(result.filePath, pdf)
    return { canceled: false, filePath: result.filePath }
  })
  ipcMain.handle('open-external', (_event, url) => shell.openExternal(url))
  ipcMain.handle('fetch-rates', async () => {
    const response = await net.fetch('https://api.frankfurter.dev/v1/latest?from=EUR&to=USD,GBP,CAD,AUD,CNY,HKD,SGD,CHF,SEK,NOK,DKK,BRL')
    if (!response.ok) throw new Error(`Rate source unavailable: ${response.status}`)
    return response.json()
  })
  ipcMain.handle('fetch-official-source', async (_event, rawUrl) => {
    const url = assertOfficialUrl(rawUrl)
    const response = await net.fetch(url, { headers: { 'user-agent': 'GlobalPathFinder/0.1 (+education-planning; respects source terms)' } })
    const finalUrl = assertOfficialUrl(response.url)
    const text = (await response.text()).slice(0, 1_500_000)
    return { url: finalUrl, status: response.status, fetchedAt: new Date().toISOString(), text, lastModified: response.headers.get('last-modified') || undefined, etag: response.headers.get('etag') || undefined }
  })
  ipcMain.handle('read-evidence-asset', (_event, assetPath) => readEvidenceAsset(assetPath))
  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
