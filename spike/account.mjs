// Links a public pro account in the built app, through the real OP.GG. Usage: npx node spike/account.mjs
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const home = path.resolve('spike/work/home-account')
fs.rmSync(home, { recursive: true, force: true })
const env = { ...process.env, LEAGUE_COMPANION_HOME: home, LEAGUE_DIR: path.resolve('spike/work/none'), LEAGUE_LIVE_URL: 'http://127.0.0.1:9' }
delete env.ELECTRON_RUN_AS_NODE
const exe = (await import('electron')).default, sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let app
setTimeout(() => { console.log('TIMEOUT'); app?.kill(); process.exit(1) }, 60000).unref()
const open = async () => {
  app = spawn(exe, ['.', '--remote-debugging-port=9335'], { env, stdio: 'ignore' })
  let page
  for (let i = 0; i < 30 && !page; i++) { await sleep(500); page = await fetch('http://127.0.0.1:9335/json').then((r) => r.json()).then((l) => l.find((x) => x.type === 'page'), () => 0) }
  await sleep(1500)
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r))
  let id = 0; const wait = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d.result) }
  const call = (method, params) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
  return { js: (expression) => call('Runtime.evaluate', { expression, awaitPromise: true }).then((r) => r.result.value ?? r.exceptionDetails?.exception?.description), call }
}
const until = async (js, e, tries = 50) => { for (let i = 0; i < tries; i++) { if (await js(e)) return true; await sleep(400) } return false }
const fill = (id, region) => `(()=>{const set=(e,p,v)=>{Object.getOwnPropertyDescriptor(p.prototype,'value').set.call(e,v);e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}))};set(document.querySelector('.link-form input'),HTMLInputElement,${JSON.stringify(id)});set(document.querySelector('.link-form select'),HTMLSelectElement,'${region}');setTimeout(()=>document.querySelector('.link-form .primary').click(),100)})()`
const button = (t) => `[...document.querySelectorAll('.account-box button')].find(b=>b.textContent==='${t}').click()`
let { js, call } = await open()
console.log('before:', await js("document.querySelector('.account').innerText"))
await js("document.querySelector('.account').click()"); await sleep(300)
await js(fill('zzqqxxnotreal#ZZQ9', 'KR')); console.log('unknown:', (await until(js, "!!document.querySelector('.link-form .error')")) && (await js("document.querySelector('.link-form .error').textContent")))
await js(fill('dk showmaker#kr1', 'KR')); await until(js, "document.querySelector('#account-title')?.textContent==='Your account'")
await until(js, "/saved/.test(document.querySelector('.account-box [role=status]')?.textContent)")
console.log('linked:', await js("[document.querySelector('.account').innerText,document.querySelector('.account-box .who').innerText,document.querySelector('.account-box [role=status]').textContent].join(' | ').replace(/\\n/g,' ')"))
await js(button('See matches')); await sleep(800); await js("document.querySelector('.game-row')?.click()"); await until(js, "document.querySelectorAll('.game-detail tbody tr').length===10", 15)
console.log('matches:', await js("JSON.stringify({closed:!document.querySelector('.account-box').open,rows:document.querySelectorAll('.game').length,scoreboard:document.querySelectorAll('.game-detail tbody tr').length,you:document.querySelectorAll('.game-detail tr.you').length})"))
const shot = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync('spike/work/account-real.png', Buffer.from(shot.data, 'base64'))
app.kill(); await sleep(1500);
({ js } = await open())
console.log('after a restart:', await js("document.querySelector('.account').innerText.replace(/\\n/g,' ')"))
await js("document.querySelector('.account').click()"); await sleep(400); await js(button('Unlink')); await sleep(600)
console.log('unlinked:', await js("document.querySelector('.account').innerText.replace(/\\n/g,' ')+' | '+document.querySelector('#account-title').textContent"))
app.kill(); process.exit(0)
