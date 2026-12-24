// Drives the real overlay window against a fake game: minimize, move, hide, and the on/off switch. Usage: npx node spike/overlay.mjs
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { serveClient } from '../test/client-server.ts'
import { serveGame } from '../test/mock-game.ts'
const mock = await serveGame(() => 'ahead')
const home = path.resolve('spike/work/home-overlay'); fs.rmSync(home, { recursive: true, force: true })
const client = await serveClient(path.resolve('spike/work/client-overlay'))
const env = { ...process.env, LEAGUE_COMPANION_HOME: home, LEAGUE_LIVE_URL: mock.url, LEAGUE_DIR: path.resolve('spike/work/client-overlay') }
delete env.ELECTRON_RUN_AS_NODE
const app = spawn((await import('electron')).default, ['.', '--remote-debugging-port=9334'], { env, stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const finish = (c) => { app.kill(); mock.close(); client.close(); setTimeout(() => process.exit(c), 500) }
setTimeout(() => { console.log('TIMEOUT'); finish(1) }, 50000).unref()
const pages = () => fetch('http://127.0.0.1:9334/json').then((r) => r.json()).then((l) => l.filter((p) => p.type === 'page'), () => [])
const find = async (overlay) => { for (let i = 0; i < 40; i++) { const p = (await pages()).find((x) => x.url.includes('overlay') === overlay); if (p) return p; await sleep(400) } }
const open = async (p) => { const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r }); let id = 0; const wait = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d.result?.result?.value) }; return (expression) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })) }) }
const has = async () => (await pages()).some((p) => p.url.includes('overlay'))
let hud = await open(await find(true)); const main = await open(await find(false)); await sleep(3000)
const box = "({x:screenX,y:screenY,h:innerHeight,mini:!!document.querySelector('.hud.mini'),press:document.querySelectorAll('[data-press]').length,seen:document.visibilityState})"
const out = { start: await hud(box) }
await hud("document.querySelector('[aria-label=Chat]').click()"); await sleep(300); out.chat = await hud("({open:!!document.querySelector('.hud-chat'),press:document.querySelectorAll('[data-press]').length})")
await hud("document.querySelector('[aria-label=Minimize]').click()"); await sleep(500); out.mini = await hud(box)
await hud("window.companion.overlayAct('grab')"); await sleep(200); await hud("window.companion.overlayAct('drop')")
await main('window.companion.setOverlayOn(false)'); await sleep(700); out.offCloses = !(await has())
await main('window.companion.setOverlayOn(true)'); hud = await open(await find(true)); await sleep(2500); out.backStillMini = await hud(box)
await hud("document.querySelector('[aria-label=Expand]').click()"); await sleep(500); out.expanded = await hud(box)
out.hideWorks = await hud("(()=>{const b=document.querySelector('[aria-label=Hide]');return b.disabled?'disabled: another app has the key':(b.click(),'clicked')})()"); await sleep(500); out.hidden = await hud('document.visibilityState')
console.log(JSON.stringify(out, null, 1)); finish(0)
