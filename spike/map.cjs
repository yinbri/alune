// Draws sample maps in the built app and drags an icon. Build and run "npm run shots" first. Usage: electron spike/map.cjs [--real]
const { app, BrowserWindow } = require('electron'), fs = require('fs'), path = require('path')
app.setPath('userData', path.resolve('spike/work/map'))
setTimeout(() => { console.log('TIMEOUT'); app.exit(1) }, 60000)
process.on('unhandledRejection', (e) => { console.log(e); app.exit(1) })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, more) }
const PROXY = `Kill their wave between the turrets.
<Card title="Proxy top">
<MiniMap area="top" ranges="their">
<Zone at="their top gap" label="Safe gap" />
<Pin of="Volibear" at="their top gap" label="You" />
<Pin of="minions" at="front of their top outer turret" />
<Pin of="Darius" at="their top outer turret" side="their" />
<Pin of="unknown" at="their raptors" side="their" label="Jungler?" />
<Path via="top lane > You" label="1" />
<Path via="unknown > You" side="their" />
</MiniMap>
</Card>`
const DRAGON = `Set up early.
<MiniMap area="dragon"><Pin of="infernal dragon" at="dragon" /><Pin of="Ahri" at="mid lane" /><Pin of="Jinx" at="bot river" /><Pin of="Vi" at="your red buff" /><Pin of="ward" at="bot scuttle" /><Pin of="Zed" at="their wolves" side="enemy" /><Path via="Ahri > dragon" label="1" /><Path via="Vi > dragon" label="2" /><Pin of="Nobody" at="nowhere" /></MiniMap>`
const CLOSE = `The camp by their mid lane.
<MiniMap area="their raptors" zoom="close" />`
const BUSH = `<MiniMap area="top" zoom="close"><Pin of="Volibear" at="top lane" label="You" /></MiniMap>`
// Made by "electron spike/rift.cjs". Without it, maps use the simple picture.
const ART = fs.existsSync('spike/work/rift.webp') ? `data:image/webp;base64,${fs.readFileSync('spike/work/rift.webp', 'base64')}` : null
const WHOLE = `<MiniMap ranges="all"><Pin of="Ahri" at="your base" /><Path via="your base > their base" /></MiniMap>`
app.whenReady().then(async () => {
  const { facts } = JSON.parse(fs.readFileSync('spike/work/facts.json'))
  const real = process.argv.includes('--real')
  const jobs = real ? fs.readdirSync('spike/work/jsx').map((f) => [f.slice(0, 24), JSON.parse(fs.readFileSync(`spike/work/jsx/${f}`))]).filter(([, a]) => a.text.includes('<MiniMap')).map(([n, a]) => [n, a.text, a.facts, {}]) : [['proxy', PROXY], ['dragon', DRAGON, facts, { dark: true }], ['whole', WHOLE, facts, { painted: true }], ['close', CLOSE, facts, { painted: true }], ['bush', BUSH, facts, { painted: true }], ['base', '<MiniMap area="their base" zoom="close"><Pin of="ward" at="their top inhib turret" /></MiniMap>', facts, { painted: true }], ['painted', PROXY, facts, { painted: true }],  ['phone', PROXY, facts, { width: 400 }]]
  await Promise.all(jobs.map(async ([name, text, known = facts, { width = 1000, dark, painted = real } = {}]) => {
    const w = new BrowserWindow({ width, height: 1000, show: false, webPreferences: { preload: path.resolve('spike/work/stub.cjs'), contextIsolation: false, sandbox: false, offscreen: true, backgroundThrottling: false } })
    w.webContents.on('console-message', (e) => { if (e.level === 'error' || /layout/i.test(e.message)) console.log(name, e.message) })
    await w.loadFile(path.resolve('out/renderer/index.html'))
    const js = (code) => w.webContents.executeJavaScript(code)
    await js(`document.documentElement.dataset.theme='${dark ? 'dark' : 'light'}';0`)
    await sleep(600)
    if (painted && ART) await js(`window.companion.riftMap=async()=>${JSON.stringify(ART)};0`)
    await js(`window.__m=${JSON.stringify([{ role: 'user', parts: [{ kind: 'text', text: name }] }, { role: 'assistant', parts: [...known.map((f) => ({ kind: 'data', ...f })), { kind: 'text', text }] }])};document.querySelector('.chats li button').click()`)
    await sleep(2200)
    await js(`document.querySelector('.a-map').scrollIntoView({block:'center'})`)
    await sleep(400)
    fs.writeFileSync(`spike/work/map-${name}.png`, (await w.webContents.capturePage()).toPNG())
    if (painted && ART) check(`${name}: the detailed picture shows`, await js(`document.querySelector('.painted')?.naturalWidth === 4096`))
    check(`${name}: drawn`, await js(`document.querySelectorAll('.a-map .pin').length > 0`) || !text.includes('<Pin'), await js(`document.querySelectorAll('.a-map .pin').length + ' icons, ' + document.querySelectorAll('.a-map .path').length + ' routes'`))
    if (name === 'proxy') {
      const pin = () => js(`(()=>{const r=document.querySelector('.pin').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`), d = () => js(`document.querySelector('.path path').getAttribute('d')`)
      const [x, y] = (await pin()).map(Math.round), before = await d()
      w.webContents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 })
      w.webContents.sendInputEvent({ type: 'mouseMove', x: x + 60, y: y + 90, button: 'left', modifiers: ['leftButtonDown'] })
      w.webContents.sendInputEvent({ type: 'mouseUp', x: x + 60, y: y + 90, button: 'left', clickCount: 1 })
      await sleep(500)
      const now = await pin()
      check('an icon follows the mouse', Math.abs(now[0] - x - 60) < 3 && Math.abs(now[1] - y - 90) < 3, now.join())
      await js(`[...document.querySelectorAll('.map-foot button')][0].click()`)
      await sleep(500)
      check('reset puts it back', Math.abs((await pin())[0] - x) < 3 && (await d()) === before)
      await js(`document.querySelector('.pin').focus()`)
      w.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Right' })
      await sleep(500)
      check('arrow keys move it', (await pin())[0] > x + 5)
      await js(`document.querySelectorAll('.a-map .segments input')[0].click()`)
      await sleep(700)
      check('zooms out to the whole map', await js(`(()=>{const a=document.querySelector('.map-world').getBoundingClientRect(),b=document.querySelector('.map-view').getBoundingClientRect();return Math.abs(a.width-b.width)<2})()`))
    }
    w.destroy()
  }))
  console.log(failed ? `${failed} failed` : 'All good')
  app.exit(failed ? 1 : 0)
})
