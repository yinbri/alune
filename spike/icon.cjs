// Draws the app icon from the mascot and saves src/renderer/public/icon.ico. Usage: electron spike/icon.cjs
const { app, BrowserWindow } = require('electron'), fs = require('node:fs'), path = require('node:path')
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false })
  await win.loadURL('data:text/html,<body>')
  const src = 'data:image/png;base64,' + fs.readFileSync('src/renderer/public/minion.png').toString('base64')
  const out = await win.webContents.executeJavaScript(`(async()=>{
    const img=new Image();img.src=${JSON.stringify(src)};await img.decode()
    const draw=(size)=>{
      const c=document.createElement('canvas');c.width=c.height=size;const k=c.getContext('2d')
      const pad=size>=48?size*.03:0,r=(size-2*pad)*.23
      k.beginPath();k.roundRect(pad,pad,size-2*pad,size-2*pad,r);k.clip()
      const bg=k.createLinearGradient(0,0,0,size);bg.addColorStop(0,'#2b3a78');bg.addColorStop(1,'#11172f');k.fillStyle=bg;k.fillRect(0,0,size,size)
      const glow=k.createRadialGradient(size*.27,size*.22,0,size*.27,size*.22,size*.6);glow.addColorStop(0,'rgba(92,200,255,.38)');glow.addColorStop(1,'rgba(92,200,255,0)');if(size>=48){k.fillStyle=glow;k.fillRect(0,0,size,size)}
      k.imageSmoothingEnabled=size<128;k.imageSmoothingQuality='high'
      // Small sizes only show the hooded face, on whole pixels so it stays sharp. One mascot pixel is 10 wide.
      if(size>=48){const w=size*.86;k.drawImage(img,(size-w)/2+size*.005,(size-w)/2,w,w)}else{const [cells,px]={16:[16,1],20:[14,20/14],24:[12,2],32:[16,2],40:[13,3]}[size],o=Math.floor((size-cells*px)/2);k.imageSmoothingEnabled=size===20;const skip=cells>13?1:0;k.drawImage(img,skip?78:88,skip?43:53,(cells-skip)*10,cells*10,o+skip*px,o,(cells-skip)*px,cells*px)}
      return c.toDataURL('image/png')}
    return {icons:Object.fromEntries([16,20,24,32,40,48,64,128,256].map(z=>[z,draw(z)]))}})()`)
  const pics = Object.entries(out.icons).map(([z, u]) => [Number(z), Buffer.from(u.split(',')[1], 'base64')])
  const head = Buffer.alloc(6 + 16 * pics.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(pics.length, 4)
  let at = head.length
  pics.forEach(([z, b], i) => { const o = 6 + 16 * i; head[o] = head[o + 1] = z % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(at, o + 12); at += b.length })
  fs.writeFileSync('src/renderer/public/icon.ico', Buffer.concat([head, ...pics.map((p) => p[1])]))
  // A sheet to look at: every size on a light and a dark background.
  const row = (bg) => `<div style="background:${bg};padding:16px;display:flex;gap:16px;align-items:end">${Object.entries(out.icons).map(([z, u]) => `<img width=${z} src="${u}">`).join('')}</div><div style="background:${bg};padding:16px;display:flex;gap:16px">${[16, 24, 32].map((z) => `<img width=${z * 5} height=${z * 5} style="image-rendering:pixelated" src="${out.icons[z]}">`).join('')}</div>`
  win.setContentSize(860, 860)
  fs.writeFileSync('spike/work/icon.html', `<body style="margin:0">${row('#f3f3f3')}${row('#1c1c1c')}`)
  await win.loadFile(path.resolve('spike/work/icon.html')); await new Promise((r) => setTimeout(r, 400))
  fs.writeFileSync('spike/work/icon.png', (await win.webContents.capturePage()).toPNG()); app.quit()
})
