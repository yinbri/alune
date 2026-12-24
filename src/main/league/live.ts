import http from 'node:http'
import https from 'node:https'
import type { GameState } from '../../shared/types'
import type { DataDragon } from '../data/ddragon'
import { digest } from './digest'
import type { Rules } from './rules'
import { snapshotSchema } from './snapshot'

const LIVE_URL = 'https://127.0.0.1:2999/liveclientdata/allgamedata'
const IN_GAME = 2_000
const IDLE = 10_000

function getLocal(url: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    // League signs its local server with its own certificate. The address is always this PC.
    const options = { timeout: 3_000, rejectUnauthorized: false }
    const req = (url.startsWith('https:') ? https : http).get(url, options, (res) => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`League returned ${res.statusCode}`)) }
      let body = ''
      res.setEncoding('utf8').on('data', (d) => { body += d }).on('end', () => { try { resolve(JSON.parse(body)) } catch (e) { reject(e as Error) } }).on('error', reject)
    })
    req.on('timeout', () => req.destroy(new Error('League did not answer'))).on('error', reject)
  })
}

/** Watches Riot's official local game data. Checks rarely until a game is running. */
export class LiveGame {
  current: GameState | null = null
  private timer?: NodeJS.Timeout
  private stopped = false
  private misses = 0
  private itemGold?: Map<number, number>

  constructor(private dd: DataDragon, private rules: () => Rules, private onChange: (g: GameState | null) => void, private url = process.env.LEAGUE_LIVE_URL ?? LIVE_URL) {}

  start(): void { void this.poll() }
  stop(): void { this.stopped = true; clearTimeout(this.timer) }

  private async poll() {
    let next: GameState | null = null
    try {
      const snapshot = snapshotSchema.parse(await getLocal(this.url))
      this.itemGold ??= new Map((await this.dd.items().catch(() => [])).map((i) => [i.id, i.gold]))
      next = digest(snapshot, this.itemGold, this.rules())
      this.misses = 0
    } catch {
      // One missed answer during a game is normal, so keep the last state for a moment.
      if (this.current && ++this.misses < 4) next = this.current
      else this.itemGold = undefined
    }
    if (this.stopped) return
    if (next || this.current) { this.current = next; this.onChange(next) }
    this.timer = setTimeout(() => void this.poll(), next ? IN_GAME : IDLE)
  }
}
