// Shows which of your connected Codex tools a League chat can reach. No model calls.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import readline from 'node:readline'
// The same switches the app uses.
const off = /DISABLED = \[(.*?)\]/.exec(fs.readFileSync('src/main/ai/codex.ts', 'utf8'))[1].match(/\w+/g).flatMap((f) => ['--disable', f])
const c = spawn('codex', ['app-server', ...off], { shell: true, stdio: ['pipe', 'pipe', 'ignore'] })
const wait = new Map(); let id = 0
const call = (method, params) => new Promise((r) => { wait.set(++id, r); c.stdin.write(JSON.stringify({ id, method, params }) + '\n') })
const started = {}
readline.createInterface({ input: c.stdout }).on('line', (l) => { const m = JSON.parse(l); if (m.id && wait.has(m.id)) wait.get(m.id)(m.result ?? { error: m.error.message }); else if (/mcpServer/.test(m.method)) (started[m.params.threadId] ??= new Set()).add(m.params.name) })
setTimeout(() => { console.log('timeout'); process.exit(1) }, 40000)
await call('initialize', { clientInfo: { name: 'league_companion', title: 'x', version: '0' } })
c.stdin.write('{"method":"initialized"}\n')
const yours = Object.keys((await call('config/read', {})).config.mcp_servers ?? {})
const start = (config) => call('thread/start', { ephemeral: true, approvalPolicy: 'never', sandbox: 'read-only', config })
const [plain, league] = await Promise.all([start({}), start({ mcp_servers: Object.fromEntries(yours.map((n) => [n, { enabled: false }])) })])
await new Promise((r) => setTimeout(r, 8000))
for (const [name, t] of [['League app, your tools left on', plain], ['League app as built', league]]) console.log(name, t.error ?? '', '->', [...(started[t.thread?.id] ?? [])].join(', ') || 'none')
c.stdin.end(); setTimeout(() => process.exit(0), 300)
