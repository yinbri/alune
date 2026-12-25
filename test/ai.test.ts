// Asks the real AI. Uses your Codex limit, so it only runs with AI=1. PICK is a comma list of question numbers; leave it out for all.
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { CodexProvider } from '../src/main/ai/codex'
import { instructions } from '../src/main/ai/instructions'
import { ArenaData } from '../src/main/data/arena'
import { DataDragon } from '../src/main/data/ddragon'
import { Opgg } from '../src/main/data/opgg'
import { Knowledge, publicPatch } from '../src/main/knowledge'
import { digest, gameText } from '../src/main/league/digest'
import { snapshotSchema } from '../src/main/league/snapshot'
import { Store } from '../src/main/store'
import { Cards } from '../src/main/tools/cards'
import { startToolServer } from '../src/main/tools/server'
import { createTools } from '../src/main/tools/tools'
import { type Data, evaluate, type Node, parseAnswer } from '../src/shared/answer'
import { compile } from '../src/shared/jsx'
import type { Card, GameState } from '../src/shared/types'
import { arenaGame, game, type Scenario } from './mock-game'

/** Every formula in an answer, so each can be checked against what was looked up. */
function formulas(nodes: Node[]): string[] {
  return nodes.flatMap((n) => (typeof n === 'string' ? [...n.matchAll(/\{([^{}\n]+)\}/g)].map((m) => m[1]!) : [...Object.values(n.attrs).flatMap((a) => ('formula' in a ? [a.formula] : [])), ...formulas(n.children)]))
}

interface Question { layout?: boolean;  q: string; has?: string[]; not?: string[]; unsure?: boolean; card?: string[]; tools?: string[]; game?: Scenario | 'arena' }
const file = JSON.parse(fs.readFileSync('test/questions.json', 'utf8')) as Record<string, unknown>
const all = Object.values(file).filter(Array.isArray).flat() as Question[]
const picked = process.env.ASK ? process.env.ASK.split('|').map((q) => ({ q })) : process.env.PICK ? process.env.PICK.split(',').map((n) => all[Number(n)]!) : all
const WORKERS = Math.min(4, picked.length)
const UNSURE = /but not whether|not (sure|confirmed|certain|known|available|exposed|visible)|unconfirmed|can.t (see|find|confirm|tell|know)|cannot|don.t (know|have)|no (way|data)|isn.t|unknown|hidden|doesn.t/i

const closers: (() => void)[] = []
const workers: ((q: Question) => Promise<string>)[] = []

async function worker(n: number) {
  const dir = path.resolve('spike/work/ai')
  fs.mkdirSync(dir, { recursive: true })
  const store = new Store(path.join(dir, `ai-${n}.sqlite`))
  const dd = new DataDragon(store)
  const knowledge = new Knowledge('knowledge', path.join(dir, 'none'))
  let live: GameState | null = null
  let cards: Card[] = []
  let facts: Data = {}
  // The made-up player from the live-data test.
  const player = fs.existsSync('spike/work/pages.json') ? JSON.parse(fs.readFileSync('spike/work/pages.json', 'utf8')).profile : null
  const tools = createTools(new Cards(dd, new Opgg(store, dd)), dd, new ArenaData(store, dd), (c) => cards.push(c), () => ({ game: live, rulesPatch: publicPatch(knowledge.rules.patch) }), { text: async () => 'No games yet.', current: async () => player }, (f) => { facts[f.name] = f.data })
  let ran: string[] = []
  const server = await startToolServer(tools.map((t) => ({ ...t, run: (args) => { ran.push(t.name); return t.run(args) } })))
  const patch = publicPatch(await dd.patch())
  const ai = new CodexProvider({ workspace: path.join(dir, 'workspace'), tools: server, toolStatus: () => undefined, instructions: () => instructions(knowledge.text(), patch), onStatus: () => {}, choice: { load: () => (process.env.MODEL ? JSON.parse(process.env.MODEL) : null), save: () => {} } })
  await ai.start()
  if (ai.status.state !== 'ready') throw new Error(`Codex: ${ai.status.state} ${ai.status.detail ?? ''}`)
  const gold = new Map((await dd.items()).map((i) => [i.id, i.gold]))
  closers.push(() => { ai.stop(); server.close(); store.close() })
  workers.push(async (q) => {
    live = q.game ? digest(snapshotSchema.parse(q.game === 'arena' ? arenaGame() : game(q.game)), gold, knowledge.rules) : null
    cards = []
    ran = []
    facts = {}
    let text = ''
    let error: string | undefined
    let first = 0
    const start = Date.now()
    await ai.send({ threadId: null, history: '', text: live ? `${gameText(live)}\n\nQUESTION: ${q.q}` : q.q }, () => {}, (e) => {
      if (e.type === 'text') { first ||= Date.now() - start; text += e.delta }
      if (e.type === 'done') error = e.error
    })
    const types = cards.map((c) => c.type)
    // Answers with code are saved, so "npm run test:sandbox -- --real" can draw them.
    const jsx = compile(text)
    if (jsx) fs.writeFileSync(`spike/work/jsx/${q.q.replace(/\W+/g, '-').slice(0, 40)}.json`, JSON.stringify({ q: q.q, text, facts: Object.entries(facts).map(([name, data]) => ({ name, data })) }))
    const nodes = parseAnswer(jsx ? jsx.lead : text)
    const used = formulas(nodes)
    // Picks and sliders name their own values, so formulas that use those are checked by their list instead.
    const own = [...text.matchAll(/\b(?:as|name)="([a-z_]\w*)"/gi)].map((m) => m[1]!)
    const broken = used.filter((f) => !own.some((o) => new RegExp(`\\b${o}\\b`).test(f)) && evaluate(f, facts).value === undefined)
    const laid = !!jsx || nodes.some((n) => typeof n !== 'string')
    const bad = [
      q.layout && !laid && 'wanted its own layout',
      broken.length && `broken formulas: ${broken.join(', ')}`,
      /value="[^"]*%/.test(text) && 'typed a rate itself',
      error && `error: ${error}`,
      ...(q.has ?? []).filter((h) => !new RegExp(h, 'i').test(text)).map((h) => `missing ${h}`),
      ...(q.not ?? []).filter((h) => new RegExp(h, 'i').test(text)).map((h) => `should not say ${h}`),
      q.unsure && !UNSURE.test(text) && 'should admit it is unsure',
      ...(q.tools ?? []).filter((t) => !ran.includes(t)).map((t) => `never used ${t}`),
      q.card?.length && !types.some((t) => q.card!.includes(t)) && `wanted ${q.card.join(' or ')} card, got ${types.join() || 'none'}`,
    ].filter(Boolean)
    return `${bad.length ? `FAIL (${bad.join('; ')})` : 'ok'} | ${q.q} | cards: ${types.join() || '-'} | first ${(first / 1000).toFixed(1)}s, done ${((Date.now() - start) / 1000).toFixed(1)}s | ${text.replace(/\s+/g, ' ').slice(0, 420)}`
  })
}

beforeAll(async () => { if (process.env.AI) await Promise.all(Array.from({ length: WORKERS }, (_, n) => worker(n))) }, 60_000)
afterAll(() => closers.forEach((c) => c()))

test.skipIf(!process.env.AI)('answers', async () => {
  fs.mkdirSync('spike/work/jsx', { recursive: true })
  const queue = [...picked]
  const results: string[] = []
  await Promise.all(workers.map(async (run) => { for (let q = queue.shift(); q; q = queue.shift()) results.push(await run(q)) }))
  fs.writeFileSync('spike/work/ai.txt', results.join('\n'))
  expect(results.filter((r) => r.startsWith('FAIL'))).toEqual([])
}, 600_000)
