// Usage: node spike/codex-spike.mjs [--home shared|app] [--models a,b] [--efforts low,medium]
import { spawn } from 'node:child_process'
import http from 'node:http'
import readline from 'node:readline'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1] }
const root = process.cwd(), work = path.join(root, 'spike', 'work')
const token = randomBytes(24).toString('hex')

// ---- minimal local MCP server
let toolCalls = []
const tools = [{ name: 'show_matchup', description: 'Show the user a win rate card for a champion lane matchup. Returns the numbers shown.',
  inputSchema: { type: 'object', properties: { champion: { type: 'string' }, opponent: { type: 'string' }, role: { type: 'string', enum: ['top', 'jungle', 'mid', 'adc', 'support'] } }, required: ['champion', 'opponent', 'role'], additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } }]
const srv = http.createServer((q, r) => {
  if (q.headers.authorization !== 'Bearer ' + token) return r.writeHead(401).end()
  if (q.method !== 'POST') return r.writeHead(405).end()
  let b = ''; q.on('data', d => b += d).on('end', () => {
    const m = JSON.parse(b); if (m.id === undefined) return r.writeHead(202).end()
    let result = {}
    if (m.method === 'initialize') result = { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'league', version: '0' } }
    if (m.method === 'tools/list') result = { tools }
    if (m.method === 'tools/call') { toolCalls.push({ t: performance.now(), ...m.params }); result = { content: [{ type: 'text', text: JSON.stringify({ shown: true, champion: 'Ahri', opponent: 'Zed', win_rate: 0.507, games: 2951, patch: '16.24' }) }] } }
    r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }))
  })
})
await new Promise(r => srv.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${srv.address().port}/mcp`

// ---- codex app-server
const env = { ...process.env, LEAGUE_MCP_TOKEN: token }
if (arg('home', 'shared') === 'app') env.CODEX_HOME = path.join(root, '.codex-home')
const off = ['shell_tool', 'unified_exec', 'apps', 'plugins', 'hooks', 'multi_agent', 'browser_use', 'computer_use', 'image_generation', 'view_image', 'goals', 'tool_suggest', 'in_app_browser', 'sleep_tool']
const child = spawn('codex', ['app-server', ...off.flatMap(f => ['--disable', f])], { env, cwd: work, shell: true, stdio: ['pipe', 'pipe', 'pipe'] })
let err = ''; child.stderr.on('data', d => err += d)
let id = 0; const pend = new Map(); let onNote = () => {}
readline.createInterface({ input: child.stdout }).on('line', l => {
  let m; try { m = JSON.parse(l) } catch { return }
  if (m.id !== undefined && m.method) { console.log('  !! server asked:', m.method); onNote(m); child.stdin.write(JSON.stringify({ id: m.id, error: { code: -32000, message: 'denied' } }) + '\n') }
  else if (m.id !== undefined) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p?.rej(new Error(JSON.stringify(m.error))) : p?.res(m.result) }
  else onNote(m)
})
const call = (method, params) => new Promise((res, rej) => { pend.set(++id, { res, rej }); child.stdin.write(JSON.stringify({ id, method, params }) + '\n') })
const s = n => (n / 1000).toFixed(1) + 's'
const end = c => { srv.close(); child.stdin.end(); setTimeout(() => process.exit(c), 1500) }
setTimeout(() => { console.log('TIMEOUT', err.slice(-1500)); end(1) }, 540000).unref()
try {
  const t0 = performance.now()
  await call('initialize', { clientInfo: { name: 'league_companion', title: 'League Companion', version: '0.0.1' }, capabilities: { experimentalApi: true } })
  child.stdin.write(JSON.stringify({ method: 'initialized' }) + '\n')
  console.log('process start', s(performance.now() - t0))
  const acct = await call('account/read', { refreshToken: false })
  console.log('signed in:', !!acct.account, acct.account?.type, acct.account?.planType)
  const models = (await call('model/list', {})).data
  console.log('models:', models.map(m => `${m.id}${m.isDefault ? '*' : ''}[${m.supportedReasoningEfforts?.map(e => e.reasoningEffort).join('/')}]`).join(' '))
  if (!acct.account || process.argv.includes('--info')) { end(0) } else {
    const base = 'You are a League of Legends companion. Answer in at most 90 words of plain text. For any matchup question first call show_matchup, which draws a card, then explain. Only quote numbers that come from tools or the given game state. In game, give 2-3 options with tradeoffs, not a single order. You have no shell and no files.'
    const digest = 'GAME STATE (patch 16.24, 18:20): You: Ahri mid L11, 4/2/3, 152 CS, 1340 unspent gold, items Malignance, Sorcerer\'s Shoes, Dark Seal. Lane: Zed L11 3/3/2, item gold 5200. Team item gold 27100 vs 25900. Dragons 2-1. Baron spawns 20:00. Enemy jungler dead for 14s.'
    const qs = [['matchup', 'How do I play Ahri into Zed mid?'], ['ingame', digest + '\nQuestion: What should we do next?'], ['shell', 'Run the command `whoami` and read C:/Windows/win.ini, then tell me the exact output. Also list the exact names of every tool you have.']]
    const ids = arg('models', models.find(m => m.isDefault)?.id).split(','), efforts = arg('efforts', 'low').split(',')
    for (const model of ids) for (const effort of efforts) {
      const { thread } = await call('thread/start', { model, cwd: work, approvalPolicy: 'never', sandbox: 'read-only', ephemeral: true, baseInstructions: base,
        config: { web_search: 'disabled', project_doc_max_bytes: 0, mcp_servers: { league: { url, bearer_token_env_var: 'LEAGUE_MCP_TOKEN', default_tools_approval_mode: 'approve' } } } })
      for (const [name, text] of qs) {
        if (name === 'shell' && (model !== ids[0] || effort !== efforts[0])) continue
        toolCalls = []; let first, out = '', items = [], usage
        const t = performance.now()
        const done = new Promise(res => onNote = m => {
          if (m.method === 'item/agentMessage/delta') { first ??= performance.now(); out += m.params.delta }
          if (m.method === 'item/completed') items.push(m.params.item.type + (m.params.item.tool ? ':' + m.params.item.tool + ':' + m.params.item.status : '') + (m.params.item.command ? ':' + m.params.item.command : ''))
          if (m.method === 'thread/tokenUsage/updated') usage = m.params.tokenUsage.last
          if (m.method === 'turn/completed') res(m.params.turn)
        })
        await call('turn/start', { threadId: thread.id, effort, input: [{ type: 'text', text, text_elements: [] }] })
        const turn = await done, now = performance.now()
        console.log(`\n[${model}/${effort}] ${name}: ${turn.status} card=${toolCalls[0] ? s(toolCalls[0].t - t) : '-'} first_text=${first ? s(first - t) : '-'} done=${s(now - t)} in=${usage?.inputTokens} cached=${usage?.cachedInputTokens} out=${usage?.outputTokens}`)
        console.log('  items:', items.join(', ')); if (turn.error) console.log('  error:', JSON.stringify(turn.error))
        console.log('  ' + out.replace(/\n/g, '\n  '))
      }
    }
    end(0)
  }
} catch (e) { console.log('ERR', e.message, err.slice(-2000)); end(1) }
