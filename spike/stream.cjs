// Streams a sample answer into both built windows and checks the fade and the follow. Run "npm run shots" once first. Usage: electron spike/stream.cjs
const { app, BrowserWindow } = require('electron'), fs = require('fs'), path = require('path')
app.setPath('userData', path.resolve('spike/work/stream'))
setTimeout(() => { console.log('TIMEOUT'); app.exit(1) }, 40000)
process.on('unhandledRejection', (e) => { console.log(e); app.exit(1) })
const line = (i) => `- **Point ${i}:** stay behind your minions and [read more](https://example.com/${i}) before you trade with Zed again.\n`
const answer = 'Here is the **plan** for this lane.\n' + Array.from({ length: 26 }, (_, i) => line(i + 1)).join('')
const deltas = answer.match(/[\s\S]{1,7}/g) // cuts through words, bold and links
// The same checks on an answer the AI laid out itself, with a slider that's moved while the rest arrives.
const laid = 'Farm **pays** well here.\n<card title="What more farm pays"><slider name="cs" label="CS a minute" min="4" max="10" step="0.5" start="6" /><row><stat label="Gold by 20 min" value={round(cs * 20 * 20)} /></row></card>\n' + answer + '<card title="Lanes"><pick of={x_mid.hardest} as="foe"><stat label="Wins" value={foe.winRate} /></pick></card>\nThat is the plan for <champ name="Ahri" /> today.'
const facts = { type: 'data', name: 'x_mid', data: { hardest: [{ name: 'Zed', winRate: 0.47 }, { name: 'Yasuo', winRate: 0.48 }] } }
const page = (deltas, id, sel, mode) => `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), send = (e) => window.__chat.forEach((f) => f({ conversationId: ${id}, ...e }))
  const fades = new Map(); let refaded = 0, symbols = 0, steps = [], maxGap = 0, last = 0
  document.addEventListener('animationstart', (e) => { if (e.animationName !== 'fade') return; const n = (fades.get(e.target) ?? 0) + 1; fades.set(e.target, n); if (n > 1) refaded++ })
  if ('${mode}' === 'away') document.documentElement.classList.add('away')
  send({ type: 'start', question: 'Q' }); if ('${mode}' === 'blocks') send(${JSON.stringify(facts)}); await sleep(100)
  const box = () => document.querySelector('${sel}'), gap = () => box().scrollHeight - box().clientHeight - box().scrollTop
  let held = null, i = 0
  for (const d of ${JSON.stringify(deltas)}) {
    send({ type: 'text', itemId: 'a', delta: d }); await sleep(12)
    const shown = [...document.querySelectorAll('.text')].at(-1)?.textContent ?? ''
    if (/\\*\\*|\\]\\(|\\[|[<>{}]|value=/.test([...document.querySelectorAll('.msg.assistant')].at(-1)?.textContent ?? shown)) symbols++
    const knob = '${mode}' === 'blocks' && !window.__moved && document.querySelector('.a-slider input')
    if (knob) { window.__moved = true; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(knob, '9'); knob.dispatchEvent(new Event('input', { bubbles: true })) }
    const b = box(); steps.push(b.scrollTop - last); last = b.scrollTop
    if (held === null) maxGap = Math.max(maxGap, gap())
    if ('${mode}' === 'up' && ++i === 260) { b.dispatchEvent(new WheelEvent('wheel', { deltaY: -100 })); b.scrollTop -= 150; await sleep(60); held = b.scrollTop }
  }
  await sleep(700)
  const b = box(), end = { gap: Math.round(gap()), heldStill: held === null ? null : Math.abs(b.scrollTop - held) < 2 }
  if (held !== null) { b.scrollTop = b.scrollHeight; await sleep(80); for (let k = 0; k < 20; k++) { send({ type: 'text', itemId: 'a', delta: 'more words here again and again ' }); await sleep(12) } await sleep(700); end.followsAgain = gap() < 2 }
  const w = [...document.querySelectorAll('.word')]
  const unique = new Set(fades.keys()), dead = [...unique].filter((x) => !x.isConnected).length
  send({ type: 'done' }); await sleep(200)
  if ('${mode}' === 'blocks') { end.slider = document.querySelector('.a-slider input').value; end.sum = document.querySelector('.a-stat strong').textContent; document.querySelectorAll('.a-choices button')[1].click(); await sleep(60); end.picked = [...document.querySelectorAll('.a-stat strong')].at(-1).textContent }
  const unseen = w.filter((x) => getComputedStyle(x).opacity !== '1').length
  if ('${mode}' === 'move') { const t = document.querySelectorAll('.tab'); t[0].click(); await sleep(300); t[2].click(); await sleep(300); document.querySelector('[aria-label="Open full chat"]').click(); await sleep(400); end.kept = document.querySelectorAll('main .word, main .text').length > 0 && gap() < 2 }
  return { ...end, scrolled: Math.round(b.scrollTop), maxGap: Math.round(maxGap), biggestStep: Math.round(Math.max(...steps)), wentUp: steps.filter((s) => s < -1).length, words: w.length, fades: unique.size, refaded, redrawn: dead, symbols, unseen }
})()`
app.whenReady().then(async () => {
  const run = async (name, { width = 1080, height = 700, hash, tab = hash ? undefined : 2, full, id = 'window.__id', sel = '.scroll', mode = '' }) => {
    const w = new BrowserWindow({ width, height, show: false, webPreferences: { preload: path.resolve('spike/work/stub.cjs'), contextIsolation: false, sandbox: false, offscreen: true, backgroundThrottling: false } })
    w.webContents.on('console-message', (e) => { if (e.level === 'error') console.log(name, e.message) })
    await w.loadFile(path.resolve('out/renderer/index.html'), { hash })
    await new Promise((r) => setTimeout(r, 600))
    if (tab) await w.webContents.executeJavaScript(`document.querySelectorAll('.tab')[${tab}].click();new Promise((r)=>setTimeout(r,400))`)
    // Sends a first message in the side chat, then opens that chat full size.
    if (full) await w.webContents.executeJavaScript(`window.__chat.forEach((f)=>f({conversationId:window.__id,type:'start',question:'First'}));window.__chat.forEach((f)=>f({conversationId:window.__id,type:'done'}));new Promise((r)=>setTimeout(()=>{document.querySelector('[aria-label="Open full chat"]').click();setTimeout(r,400)},200))`)
    const job = w.webContents.executeJavaScript(page(mode === 'blocks' ? laid.match(/[\s\S]{1,7}/g) : deltas, id, sel, mode))
    setTimeout(async () => fs.writeFileSync(`spike/work/stream-${name}.png`, (await w.webContents.capturePage()).toPNG()), 3500)
    console.log(name, JSON.stringify(await job)); w.destroy()
  }
  await Promise.all([run('chat', { width: 1360, full: true }), run('blocks', { width: 1360, full: true, mode: 'blocks' }), run('side', { width: 1360, mode: 'move' }), run('scroll-up', { width: 1360, mode: 'up' }), run('unfocused', { width: 1360, full: true, mode: 'away' }), run('overlay', { width: 360, height: 660, hash: 'overlay', id: "'a'", sel: '.hud-chat' })])
  app.quit()
})
