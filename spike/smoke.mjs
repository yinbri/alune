// Runs the built app against a fake live game and captures both windows. Usage: npx node spike/smoke.mjs [scenario]
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { serveClient } from '../test/client-server.ts'
import { serveGame } from '../test/mock-game.ts'
let scenario = process.argv[2] ?? 'ahead'
const mock = await serveGame(() => scenario)
const home = path.resolve('spike/work/home')
const client = await serveClient(path.resolve('spike/work/client'))
const env = { ...process.env, LEAGUE_COMPANION_HOME: home, LEAGUE_LIVE_URL: mock.url, ...(!process.env.REAL && { LEAGUE_DIR: path.resolve('spike/work/client') }) }
delete env.ELECTRON_RUN_AS_NODE
const exe = (await import('electron')).default
const app = spawn(exe, ['.', '--remote-debugging-port=9333'], { env, stdio: ['ignore', 'pipe', 'pipe'] })
let log = ''; app.stdout.on('data', d => log += d); app.stderr.on('data', d => log += d)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const finish = c => { app.kill(); mock.close(); client.close(); setTimeout(() => process.exit(c), 500) }
setTimeout(() => { console.log('TIMEOUT', log.slice(-1500)); finish(1) }, 75000).unref()
let pages = []
for (let i = 0; i < 30 && pages.length < 2; i++) { await sleep(700); pages = await fetch('http://127.0.0.1:9333/json').then(r => r.json()).then(l => l.filter(p => p.type === 'page'), () => []) }
console.log('windows:', pages.map(p => p.url.split('/').pop()))
await sleep(5000)
for (const p of pages) {
  const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
  let id = 0; const wait = new Map(); const problems = []
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)(d.result); else if (d.method === 'Runtime.exceptionThrown' || (d.method === 'Log.entryAdded' && d.params.entry.level === 'error')) problems.push(JSON.stringify(d.params).slice(0, 300)) }
  const call = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
  await call('Runtime.enable'); await call('Log.enable')
  const name = p.url.includes('overlay') ? 'overlay' : 'main'
  if (!process.env.REAL) console.log(`== ${name}:`, (await call('Runtime.evaluate', { expression: 'document.body.innerText' })).result.value.slice(0, 700))
  // Clicks through real pages. Prints counts only, so REAL=1 (your own client) never shows account details.
  if (name === 'main') {
    const seen = (expression) => call('Runtime.evaluate', { expression, awaitPromise: true }).then((r) => r.result.value ?? JSON.stringify(r.exceptionDetails?.exception?.description))
    const has = "alerts:document.querySelectorAll('main [role=alert]').length"
    // Waits for something to show up, instead of a fixed time.
    const until = async (test) => { for (let i = 0; i < 40 && !(await seen(test)); i++) await sleep(200) }
    await seen("document.querySelectorAll('.tab')[2].click()"); await until("document.querySelectorAll('.grid button').length>100")
    await seen("[...document.querySelectorAll('.grid button')].find(b=>b.textContent==='Lux').click()"); await until("document.querySelectorAll('.stack .lines').length===2")
    console.log('champion page:', await seen(`JSON.stringify({name:document.querySelector('.who h1')?.textContent,stats:document.querySelectorAll('.stat').length,roles:document.querySelectorAll('.who .segments label').length,abilities:document.querySelectorAll('.abilities li').length,counters:document.querySelectorAll('.stack .lines li').length,${has}})`))
    await seen("(()=>{const e=document.querySelector('.versus-pick select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'Zed');e.dispatchEvent(new Event('change',{bubbles:true}))})()"); await until("document.querySelectorAll('.versus-pick .card').length===3")
    console.log('matchup:', await seen(`JSON.stringify({cards:[...document.querySelectorAll('.versus-pick .card h3')].map(e=>e.textContent),${has}})`))
    const page = "JSON.stringify([document.querySelectorAll('.stat')[1]?.innerText,document.querySelector('.split .card footer')?.textContent,document.querySelectorAll('.rune-row .on').length,document.querySelectorAll('.lengths > div').length,document.querySelectorAll('.trend').length])"
    await seen("(()=>{const e=document.querySelector('select.rank');if(e.value==='emerald_plus')return;Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'emerald_plus');e.dispatchEvent(new Event('change',{bubbles:true}))})()"); await until("document.querySelector('.split .card footer')?.textContent.includes('Emerald')")
    console.log('emerald:', await seen(page))
    await seen("(()=>{const e=document.querySelector('.rank');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'gold');e.dispatchEvent(new Event('change',{bubbles:true}))})()"); await until("/GOLD/i.test(document.querySelector('.split .card footer')?.textContent)")
    console.log('gold:', await seen(page))
    if (!process.env.REAL) {
      // Imports go to the stand-in client only, never the real one.
      await seen("document.querySelectorAll('.imports')[0].querySelectorAll('button').forEach(b=>b.click())"); await sleep(1500)
      console.log('imports:', await seen("document.querySelector('.imports').innerText"), JSON.stringify(client.pages().map((p) => [p.name, p.selectedPerkIds?.length])), fs.readdirSync(path.resolve('spike/work/client/Config/Champions'), { recursive: true }).filter((f) => f.endsWith('.json')))
    }
    await seen("document.querySelectorAll('.tab')[3].click()"); await until("document.querySelectorAll('.tiers tbody tr').length>30")
    const list = "JSON.stringify({rows:document.querySelectorAll('.tiers tbody tr').length,weak:document.querySelectorAll('.weak img').length})"
    // A covered window doesn't draw, and rows only load once drawn.
    await call('Page.captureScreenshot', {}); await until("document.querySelectorAll('.weak img').length>20")
    console.log('tier list:', await seen(list))
    await seen("document.querySelector('main .segments input').click()"); await until("document.querySelectorAll('.tiers tbody tr').length>200")
    await call('Page.captureScreenshot', {}); await sleep(2000)
    console.log('all roles:', await seen(list))
    await seen("document.querySelectorAll('.tab')[0].click()"); await sleep(800)
    const profile = await seen("!!document.querySelector('.who')")
    await seen("document.querySelectorAll('.tab')[4].click()"); await sleep(800)
    const rows = await seen("document.querySelectorAll('.game').length")
    if (rows) { await seen("document.querySelector('.game-row').click()"); await sleep(3000) }
    console.log("own games:", JSON.stringify({ profile, rows, tab: await seen("document.querySelector(\".tab.on\").textContent"), detail: (await seen("document.querySelector('.game-detail')?.innerText.slice(0,60) ?? 'not open'")), scoreboard: await seen("document.querySelectorAll('.game-detail tbody tr').length"), you: await seen("document.querySelectorAll('.game-detail tr.you').length") }), await seen(`JSON.stringify({${has}})`))
  }
  if (name === 'main' && !process.env.REAL) for (const n of [0, 2, 3, 4, 1]) {
    await call('Runtime.evaluate', { expression: `document.querySelectorAll('.tab')[${n}].click()` }); await sleep(1800)
    console.log('  tab', n, JSON.stringify((await call('Runtime.evaluate', { expression: "document.querySelector('main').innerText.replace(/\\s+/g,' ').slice(0,170)" })).result.value))
  }
  if (name === 'main') {
    // The top bar: back, forward, the sidebar button and room for the window buttons.
    const bar = (expression) => call('Runtime.evaluate', { expression: `(async()=>{const q=(s)=>document.querySelector(s),on=()=>q('.tab.on')?.textContent,nap=()=>new Promise(r=>setTimeout(r,400));${expression}})()`, awaitPromise: true }).then((r) => r.result.value ?? JSON.stringify(r.exceptionDetails?.exception?.description))
    console.log('top bar:', await bar(`const o=[];document.querySelectorAll('.tab')[3].click();await nap();document.querySelectorAll('.tab')[4].click();await nap();q('[aria-label=Back]').click();await nap();o.push(on());dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',altKey:true}));await nap();o.push(on(),q('[aria-label=Forward]').disabled);dispatchEvent(new MouseEvent('mouseup',{button:3}));await nap();o.push(on());
      const c=q('.chats li button');if(c){c.click();await nap();o.push(q('.bar-title').textContent===c.title);q('[aria-label=Back]').click();await nap();q('[aria-label=Forward]').click();await nap();o.push(!!q('main.chat-tab'),document.querySelectorAll('.msg').length>0)}
      q('[aria-label="Hide sidebar"]').click();await nap();o.push(!q('nav'));q('[aria-label="Show sidebar"]').click();await nap();o.push(!!q('nav'));
      const r=navigator.windowControlsOverlay.getTitlebarAreaRect(),b=[...document.querySelectorAll('.bar button')].at(-1).getBoundingClientRect();o.push(navigator.windowControlsOverlay.visible,r.width,r.height,innerWidth,b.right<=r.right);document.querySelectorAll('.tab')[2].click();await nap();o.push([...document.querySelectorAll('.bar button')].at(-1).getBoundingClientRect().right<=r.right);return JSON.stringify(o)`))
    if (process.env.HOLD) await sleep(Number(process.env.HOLD))
  }
  if (name === 'main') {
    // Moves the real slider and switches model, then goes back to the default. Asks nothing.
    const seen = (expression) => call('Runtime.evaluate', { expression, awaitPromise: true }).then((r) => r.result.value)
    const label = "document.querySelector('.model-button')?.getAttribute('aria-label')"
    await seen("document.querySelectorAll('.tab')[0].click()"); await sleep(400)
    const steps = [await seen(label)]
    await seen("document.querySelector('.model-button').click();(()=>{const e=document.querySelector('.effort input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'2');e.dispatchEvent(new Event('input',{bubbles:true}))})()"); await sleep(300); steps.push(await seen(label))
    await seen("document.querySelector('.model-now button').click()"); await sleep(200)
    await seen("document.querySelectorAll('.model-list button')[1].click()"); await sleep(300); steps.push(await seen(label))
    steps.push(await seen("window.companion.aiStatus().then((s)=>JSON.stringify(s.picker.choice))"))
    await seen("document.querySelector('[aria-label=\"Back to default\"]').click()"); await sleep(300); steps.push(await seen(label))
    console.log('model picker:', JSON.stringify(steps))
  }
  if (name === 'main' && process.env.HOME_ASK) {
    // Asks from the box on Home, with another chat already open, and expects the answer full size, listed in the sidebar.
    const seen = (expression) => call('Runtime.evaluate', { expression, awaitPromise: true }).then((r) => r.result.value)
    await seen("document.querySelector('.chats li button')?.click()"); await sleep(500)
    await seen("document.querySelectorAll('.tab')[0].click()"); await sleep(500)
    console.log('home:', await seen("JSON.stringify({ composers: document.querySelectorAll('.composer').length, recents: document.querySelectorAll('.recents button').length, focused: document.activeElement?.tagName })"))
    await seen("[...document.querySelectorAll('.home-ask .chips button')].at(-1).click()"); await sleep(15000)
    console.log('home answer:', await seen("JSON.stringify({ tabs: document.querySelectorAll('.tab').length, full: !!document.querySelector('main.chat-tab'), asked: [...document.querySelectorAll('.msg.user')].map(e => e.innerText), letters: document.querySelector('.msg.assistant')?.innerText.length, listed: document.querySelector('.chats li.on')?.innerText })"))
  }
  if (name === 'main' && process.env.ASK) {
    // A real question about the page that's open, through the real AI.
    const [text, view] = JSON.parse(process.env.ASK)
    await call('Runtime.evaluate', { awaitPromise: true, expression: `window.companion.ask(crypto.randomUUID(), ${JSON.stringify(text)}, ${JSON.stringify(view)})` })
    await sleep(22000)
    if (process.env.REAL) console.log('answer:', (await call('Runtime.evaluate', { expression: "window.companion.conversations().then(async (l) => { const m = (await window.companion.messages(l[0].id)).at(-1); return JSON.stringify({ role: m.role, parts: m.parts.map((p) => (p.kind === 'card' ? p.card.type : p.kind === 'data' ? 'facts ' + p.name : p.text.length + ' letters')), error: !!m.error }) })", awaitPromise: true })).result.value)
    else console.log('answer:', (await call('Runtime.evaluate', { expression: "window.companion.conversations().then(async (l) => JSON.stringify((await window.companion.messages(l[0].id)).at(-1)).slice(0, 1500))", awaitPromise: true })).result.value)
  }
  console.log('problems:', problems)
  const shot = await Promise.race([call('Page.captureScreenshot', { format: 'png' }), sleep(6000)])
  if (shot?.data) fs.writeFileSync(`spike/work/smoke-${name}.png`, Buffer.from(shot.data, 'base64')); else console.log('no screenshot')
  ws.close()
}
mock.close()
let left = 2
for (let i = 0; i < 25 && left > 1; i++) { await sleep(600); left = await fetch('http://127.0.0.1:9333/json').then(r => r.json()).then(l => l.filter(p => p.type === 'page').length) }
console.log('windows after the game ends:', left)
if (!process.env.REAL) {
  // Champ select should bring up its own page.
  client.pick(); await sleep(13000)
  const p = (await fetch('http://127.0.0.1:9333/json').then(r => r.json())).find(p => p.type === 'page' && !p.url.includes('overlay'))
  const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
  console.log('champ select:', await new Promise(r => { ws.onmessage = m => r(JSON.parse(m.data).result.result.value); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: "JSON.stringify([document.querySelector('main h1')?.textContent, ...[...document.querySelectorAll('main .card h3')].map(e => e.textContent)])" } })) }))
}
console.log('app log:', log.slice(-800)); finish(0)
