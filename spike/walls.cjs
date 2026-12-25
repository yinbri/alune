// Reads where you can walk from the see-through parts of the minimap art. Run again if Riot changes the map. Usage: electron spike/walls.cjs
const { app, nativeImage } = require('electron'), fs = require('fs')
const N = 128
app.whenReady().then(async () => {
  const r = await fetch('https://raw.communitydragon.org/latest/game/assets/maps/info/map11/2dlevelminimap_base_baron1.png')
  if (!r.ok) throw new Error(`Map art: ${r.status}`)
  const im = nativeImage.createFromBuffer(Buffer.from(await r.arrayBuffer())), size = im.getSize().width, px = im.toBitmap(), step = size / N
  let bits = ''
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let open = 0
    for (let j = 0; j < step; j++) for (let i = 0; i < step; i++) if (px[((y * step + j) * size + x * step + i) * 4 + 3] > 128) open++
    bits += open * 2 > step * step ? 1 : 0
  }
  const rows = bits.match(/.{128}/g).map((b) => b.match(/.{4}/g).map((h) => parseInt(h, 2).toString(16)).join(''))
  fs.writeFileSync('src/renderer/src/map/walls.ts', `/** Where you can walk on Summoner's Rift, one bit per square. Made by spike/walls.cjs. */\nexport const WALLS_SIZE = ${N}\nexport const OPEN = \`\n${rows.join('\n')}\n\`\n`)
  app.quit()
}).catch((e) => { console.error(e); app.exit(1) })
