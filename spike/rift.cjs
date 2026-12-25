// Makes the detailed map from the League files on this PC, using the built app. Usage: electron spike/rift.cjs [size]
const { app, BrowserWindow } = require('electron'), fs = require('fs'), path = require('path')
const DIR = process.env.LEAGUE_DIR ?? 'C:/Riot Games/League of Legends'
app.setPath('userData', path.resolve('spike/work/rift-window'))
setTimeout(() => { console.log('TIMEOUT'); app.exit(1) }, 60000)
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { preload: path.resolve('out/preload/painter.cjs'), sandbox: false, backgroundThrottling: false } }), t = Date.now()
  w.webContents.on('console-message', (e) => console.log(e.message))
  w.webContents.ipc.once('drawn', (_e, bytes, error) => {
    if (bytes) fs.writeFileSync('spike/work/rift.webp', Buffer.from(bytes))
    console.log(bytes ? `Made in ${Date.now() - t} ms, ${(bytes.length / 1e6).toFixed(1)} MB` : `FAIL ${error}`)
    app.exit(bytes ? 0 : 1)
  })
  await w.loadURL('about:blank')
  w.webContents.send('draw', path.join(DIR, 'Game/DATA/FINAL/Maps/Shipping/Map11.wad.client'), Number(process.argv[2]) || 4096)
})
