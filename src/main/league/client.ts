import fs from 'node:fs/promises'
import https from 'node:https'
import path from 'node:path'
import { z } from 'zod'
import type { Role } from '../../shared/types'

export const DIR = process.env.LEAGUE_DIR ?? 'C:\\Riot Games\\League of Legends'
const ACTIVE = 2_000
const IDLE = 8_000

const ROLE: Record<string, Role> = { top: 'top', jungle: 'jungle', middle: 'mid', bottom: 'adc', utility: 'support' }
// Only champions and roles are read. Names and IDs of players are never touched, because Riot hides them here.
const cell = z.object({ cellId: z.number(), championId: z.number().default(0), championPickIntent: z.number().default(0), assignedPosition: z.string().default('') })
const action = z.object({ actorCellId: z.number().default(-1), championId: z.number().default(0), type: z.string().default(''), completed: z.boolean().default(false) })
// Bans and turns are extras: queues without them still read fine.
export const sessionSchema = z.object({
  localPlayerCellId: z.number(), myTeam: z.array(cell), theirTeam: z.array(cell),
  bans: z.object({ myTeamBans: z.array(z.number()).default([]), theirTeamBans: z.array(z.number()).default([]) }).optional().catch(undefined),
  actions: z.array(z.array(action)).optional().catch(undefined),
})

/** Reads one page of the League client's local API. Null when the client has nothing there. */
export const readClient = (url: string): Promise<unknown> => callClient('GET', url)

/** Only the rune import uses anything but GET, and only when you press its button. */
export async function callClient(method: 'GET' | 'POST' | 'DELETE', url: string, data?: unknown): Promise<unknown> {
  // The client writes a fresh port and password to this file each time it starts.
  const [, , port, password] = (await fs.readFile(path.join(DIR, 'lockfile'), 'utf8')).split(':')
  return new Promise((resolve, reject) => {
    const req = https.request({
      method, host: '127.0.0.1', port, path: url, timeout: 8_000, rejectUnauthorized: false,
      headers: { accept: 'application/json', ...(data !== undefined && { 'content-type': 'application/json' }), authorization: `Basic ${Buffer.from(`riot:${password}`).toString('base64')}` },
    }, (res) => {
      const ok = res.statusCode! >= 200 && res.statusCode! < 300
      if (method === 'GET' && res.statusCode === 404) { res.resume(); return resolve(null) }
      let body = ''
      res.setEncoding('utf8').on('data', (d) => { body += d }).on('end', () => {
        try {
          const said = body ? JSON.parse(body) as { message?: unknown } : null
          if (ok) resolve(said); else reject(new Error(typeof said?.message === 'string' ? said.message : `The League client returned ${res.statusCode}`))
        } catch (e) { reject(ok ? e as Error : new Error(`The League client returned ${res.statusCode}`)) }
      }).on('error', reject)
    })
    req.on('timeout', () => req.destroy(new Error('The League client did not answer'))).on('error', reject)
    req.end(data === undefined ? undefined : JSON.stringify(data))
  })
}

export interface Picks { role: Role | null; you: number | null; /** Everyone on your team, you included. */ team: { role: Role | null; champion: number | null; you: boolean }[]; enemies: number[]; /** How many enemies there are, picked or not. */ foes: number; /** Champions nobody can pick. */ banned: number[]; /** True once your own pick is locked in. */ locked: boolean }

export function readSession(raw: unknown): Picks {
  const s = sessionSchema.parse(raw)
  const me = s.myTeam.find((c) => c.cellId === s.localPlayerCellId)
  const champ = (c: z.infer<typeof cell>) => c.championId || c.championPickIntent
  const role = (c?: z.infer<typeof cell>) => ROLE[c?.assignedPosition.toLowerCase() ?? ''] ?? null
  const turns = (s.actions ?? []).flat().filter((a) => a.completed && a.championId > 0)
  return {
    banned: [...new Set([...(s.bans?.myTeamBans ?? []), ...(s.bans?.theirTeamBans ?? []), ...turns.filter((a) => a.type === 'ban').map((a) => a.championId)].filter((id) => id > 0))],
    locked: !!me && turns.some((a) => a.type === 'pick' && a.actorCellId === me.cellId),
    role: role(me),
    you: (me && champ(me)) || null,
    team: s.myTeam.map((c) => ({ role: role(c), champion: champ(c) || null, you: c === me })),
    enemies: s.theirTeam.map((c) => c.championId).filter((id) => id > 0), foes: s.theirTeam.length,
  }
}

/**
 * Watches champ select through the League client's local, unofficial API.
 * It only ever reads. It never picks, bans or accepts anything.
 */
export class LeagueClient {
  private timer?: NodeJS.Timeout
  private stopped = false
  private last = ''

  constructor(private onChange: (p: Picks | null) => void) {}
  start(): void { void this.poll() }
  stop(): void { this.stopped = true; clearTimeout(this.timer) }

  private async session(): Promise<Picks | null> {
    const raw = await readClient('/lol-champ-select/v1/session')
    return raw ? readSession(raw) : null
  }

  private async poll() {
    const picks = await this.session().catch(() => null)
    if (this.stopped) return
    const key = JSON.stringify(picks)
    if (key !== this.last) { this.last = key; this.onChange(picks) }
    this.timer = setTimeout(() => void this.poll(), picks ? ACTIVE : IDLE)
  }
}
