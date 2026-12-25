import { z } from 'zod'
import { REGIONS, type Region } from '../../shared/types'
import type { GameDetail, GameRow, GameTimeline, Icon, PlayedChampion, PlayerRow, Profile } from '../../shared/types'
import type { Champion, DataDragon, Item } from '../data/ddragon'
import { fetchOpgg } from '../data/opgg'
import type { Store } from '../store'
import { readClient } from './client'
import { getGame, type Link, type Listed, listGames, lookUp } from './opgg-player'

const POLL = 60_000
/** How often a linked account is checked on OP.GG while the app is open. */
const CHECK = 10 * 60_000
const n = z.number().default(0)

const summoner = z.object({ puuid: z.string().min(1), gameName: z.string(), tagLine: z.string(), profileIconId: n, summonerLevel: n })
const entry = z.object({ tier: z.string().default(''), division: z.string().default(''), leaguePoints: n, wins: n, losses: n })
const ranked = z.object({ queueMap: z.object({ RANKED_SOLO_5x5: entry.optional(), RANKED_FLEX_SR: entry.optional() }) })
const masteries = z.array(z.object({ championId: z.number(), championLevel: n, championPoints: n }))
const queues = z.array(z.object({ id: z.number(), name: z.string() }))
const history = z.object({ games: z.object({ games: z.array(z.object({ gameId: z.number(), gameType: z.string() })) }) })

// Other players' names and IDs are in the client's answer, but the app only keeps which player is you.
const rawGame = z.object({
  gameId: z.number(), gameCreation: z.number(), gameDuration: z.number(), gameVersion: z.string(), queueId: z.number(),
  participantIdentities: z.array(z.object({ participantId: z.number(), player: z.object({ puuid: z.string().default('') }) })),
  participants: z.array(z.object({
    participantId: z.number(), teamId: z.number(), championId: z.number(),
    stats: z.object({
      win: z.boolean(), gameEndedInEarlySurrender: z.boolean().default(false), champLevel: n, kills: n, deaths: n, assists: n,
      totalMinionsKilled: n, neutralMinionsKilled: n, goldEarned: n, totalDamageDealtToChampions: n, visionScore: n,
      item0: n, item1: n, item2: n, item3: n, item4: n, item5: n, item6: n,
    }),
  })),
  teams: z.array(z.object({ teamId: z.number(), dragonKills: n, baronKills: n, towerKills: n })),
})

const player = z.object({ you: z.boolean(), team: n, champion: n, win: z.boolean(), level: n, kills: n, deaths: n, assists: n, cs: n, gold: n, damage: n, vision: z.number().nullable().default(null), items: z.array(z.number()) })
const gameSchema = z.object({
  id: z.number(), playedAt: z.number(), duration: z.number(), patch: z.string(), queue: z.string(), queueId: n, remake: z.boolean(),
  players: z.array(player), teams: z.array(z.object({ team: n, dragons: n, barons: n, turrets: n })),
})
export type SavedGame = z.infer<typeof gameSchema>
type Account = Pick<Profile, 'name' | 'tag' | 'level' | 'ranks'> & { puuid: string; icon: number; mastery: { id: number; level: number; points: number }[]; at?: number }
type SavedLink = Link & { region: Region }

const same = (a: { name: string; tag: string }, b: { name: string; tag: string }) => `${a.name}#${a.tag}`.toLowerCase() === `${b.name}#${b.tag}`.toLowerCase()
/** The same game can come from both the League client and OP.GG, under different IDs. */
const sameGame = (g: SavedGame, o: { at: number; champion: number; kills: number; deaths: number; assists: number }) => {
  const p = g.players.find((x) => x.you)
  return !!p && Math.abs(g.playedAt - o.at) < 2 * 3_600_000 && p.champion === o.champion && p.kills === o.kills && p.deaths === o.deaths && p.assists === o.assists
}
/** The client's server names, in OP.GG's spelling. */
export function regionOf(name: unknown): Region | null {
  const s = String(name).toUpperCase()
  const plain = ({ LA1: 'LAN', LA2: 'LAS', OC1: 'OCE' } as Record<string, string>)[s] ?? s.replace(/\d+$/, '')
  return REGIONS.find((r) => r === plain) ?? null
}
export function parseRiotId(text: string): { name: string; tag: string } | null {
  const m = /^\s*([^#]{3,16}?)\s*#\s*([^#\s][^#]{1,4}?)\s*$/u.exec(text)
  return m ? { name: m[1]!, tag: m[2]! } : null
}

/** Keeps only what the app shows from one finished game. */
export function trimGame(raw: unknown, puuid: string, queue: string): SavedGame {
  const g = rawGame.parse(raw)
  const me = g.participantIdentities.find((i) => i.player.puuid === puuid)?.participantId
  return {
    id: g.gameId, playedAt: g.gameCreation, duration: g.gameDuration, patch: g.gameVersion.split('.').slice(0, 2).join('.'), queue, queueId: g.queueId,
    remake: g.participants.some((p) => p.stats.gameEndedInEarlySurrender),
    players: g.participants.map(({ stats: s, ...p }) => ({
      you: p.participantId === me, team: p.teamId, champion: p.championId, win: s.win, level: s.champLevel, kills: s.kills, deaths: s.deaths, assists: s.assists,
      cs: s.totalMinionsKilled + s.neutralMinionsKilled, gold: s.goldEarned, damage: s.totalDamageDealtToChampions, vision: s.visionScore,
      items: [s.item0, s.item1, s.item2, s.item3, s.item4, s.item5, s.item6].filter((i) => i > 0),
    })),
    teams: g.teams.map((t) => ({ team: t.teamId, dragons: t.dragonKills, barons: t.baronKills, turrets: t.towerKills })),
  }
}

// Minutes come from the client only. Damage, items and skills aren't in there.
const rawTimeline = z.object({ frames: z.array(z.object({
  timestamp: z.number(),
  participantFrames: z.record(z.string(), z.object({ participantId: z.number(), totalGold: n, minionsKilled: n, jungleMinionsKilled: n, level: n, position: z.object({ x: n, y: n }).nullish() })),
  events: z.array(z.object({ type: z.string(), killerId: n, victimId: n, assistingParticipantIds: z.array(z.number()).nullish() })).default([]),
})).min(2) })

/** Turns a client timeline into running totals. The client numbers players from 1, in the order games are saved. */
export function trimTimeline(raw: unknown, players: SavedGame['players']): GameTimeline {
  const { frames } = rawTimeline.parse(raw)
  const mine = players.find((p) => p.you)?.team
  const order = players.map((_, i) => i).sort((a, b) => Number(players[b]!.team === mine) - Number(players[a]!.team === mine) || players[a]!.team - players[b]!.team || a - b)
  const at = (f: (typeof frames)[number], i: number) => Object.values(f.participantFrames).find((p) => p.participantId === i + 1)
  const runs = players.map(() => ({ gold: [] as number[], cs: [] as number[], level: [] as number[], takedowns: [] as number[], deaths: [] as number[], share: [] as number[] }))
  const took = players.map(() => 0), died = players.map(() => 0)
  const kills = new Map<number, number>()
  for (const f of frames) {
    for (const e of f.events) {
      if (e.type !== 'CHAMPION_KILL') continue
      if (players[e.victimId - 1]) died[e.victimId - 1]!++
      const killer = players[e.killerId - 1]
      // Deaths to turrets and monsters have no killer, and count as nobody's kill.
      if (!killer) continue
      kills.set(killer.team, (kills.get(killer.team) ?? 0) + 1)
      for (const id of new Set([e.killerId, ...(e.assistingParticipantIds ?? [])])) if (players[id - 1]) took[id - 1]!++
    }
    players.forEach((p, i) => {
      const x = at(f, i), r = runs[i]!, all = kills.get(p.team) ?? 0
      r.gold.push(x?.totalGold ?? r.gold.at(-1) ?? 0)
      r.cs.push(x ? x.minionsKilled + x.jungleMinionsKilled : (r.cs.at(-1) ?? 0))
      r.level.push(x?.level ?? r.level.at(-1) ?? 1)
      r.takedowns.push(took[i]!)
      r.deaths.push(died[i]!)
      r.share.push(all ? took[i]! / all : 0)
    })
  }
  // Laners stand near each other early on, and junglers are the ones killing camps.
  const early = frames.slice(2, 11)
  const last = early.at(-1) ?? frames.at(-1)!
  const jungles = (i: number) => { const x = at(last, i); return !!x && x.jungleMinionsKilled > x.minionsKilled }
  const me = players.findIndex((p) => p.you)
  const gap = (i: number) => {
    const far = early.reduce((s, f) => { const a = at(f, me)?.position, b = at(f, i)?.position; return s + (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0) }, 0) / Math.max(1, early.length)
    return far + Math.abs((at(last, me)?.minionsKilled ?? 0) - (at(last, i)?.minionsKilled ?? 0)) * 50 + (jungles(me) === jungles(i) ? 0 : 1e6)
  }
  const foes = order.filter((i) => players[i]!.team !== mine)
  const rival = me < 0 ? foes[0] : [...foes].sort((a, b) => gap(a) - gap(b))[0]
  return { minutes: frames.map((f) => Math.round(f.timestamp / 6000) / 10), players: order.map((i) => runs[i]!), rival: Math.max(0, order.indexOf(rival ?? -1)) }
}

/** Totals per champion. Remakes don't count. */
export function perChampion(games: GameRow[]): PlayedChampion[] {
  const by = new Map<string, GameRow[]>()
  for (const g of games) if (g.result !== 'remake') by.set(g.champion.name, [...(by.get(g.champion.name) ?? []), g])
  return [...by.values()].map((list) => {
    const mean = (f: (g: GameRow) => number) => list.reduce((a, g) => a + f(g), 0) / list.length
    return { ...list[0]!.champion, games: list.length, wins: list.filter((g) => g.result === 'win').length, kills: mean((g) => g.kills), deaths: mean((g) => g.deaths), assists: mean((g) => g.assists), csPerMinute: mean((g) => g.cs / (g.duration / 60)) }
  }).sort((a, b) => b.games - a.games || b.wins - a.wins)
}

/**
 * Your own rank, mastery and finished games. They come from the League client on
 * this PC and, once you link a Riot ID, from OP.GG. Both only list recent games,
 * so each game is saved when seen.
 */
export class PlayerProfile {
  private timer?: NodeJS.Timeout
  private stopped = false
  private last = ''
  private check: { at: number | null; running?: Promise<void>; error?: string } = { at: null }
  /** Games OP.GG can't place you in. No point asking again. */
  private skip = new Set<number>()

  constructor(private store: Store, private dd: DataDragon, private onChange: (p: Profile | null) => void, private read: (url: string) => Promise<unknown> = readClient, private opgg: typeof fetchOpgg = fetchOpgg) {}
  start(): void { void this.poll() }
  stop(): void { this.stopped = true; clearTimeout(this.timer) }
  /** The client needs a moment to file a finished game. */
  gameEnded(): void { this.check.at = null; clearTimeout(this.timer); if (!this.stopped) this.timer = setTimeout(() => void this.poll(), 15_000) }

  private async poll() {
    await this.sync().catch(() => { /* The client is closed or busy. Saved games still show. */ })
    if (this.stopped) return
    if (this.linked() && Date.now() - (this.check.at ?? 0) > CHECK) void this.checkOpgg()
    await this.tell()
    if (this.stopped) return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.poll(), POLL)
  }
  private async tell() {
    const p = await this.current().catch(() => null)
    const key = JSON.stringify(p)
    if (this.stopped || key === this.last) return
    this.last = key
    this.onChange(p)
  }

  private linked(): SavedLink | null {
    const link = this.store.saved<SavedLink | 'off'>('link')
    return link === 'off' ? null : link
  }

  /** Starts tracking a public Riot ID. Rejects when OP.GG doesn't know it. */
  async link(riotId: string, region: Region): Promise<void> {
    const id = parseRiotId(riotId)
    if (!id) throw new Error('Type your full Riot ID, like Name#NA1.')
    const found = await lookUp(this.opgg, { ...id, region }).catch((e: Error) => {
      throw new Error(/not found/i.test(e.message) ? `OP.GG has no ${id.name}#${id.tag} on ${region}. Check the spelling and region.` : 'Couldn’t reach OP.GG. Try again in a moment.')
    })
    // An import for another account may still be running.
    const link = { name: found.name, tag: found.tag, region }
    this.store.save('link', link)
    this.check = { at: null }
    this.adopt(found)
    void this.checkOpgg()
    await this.tell()
  }
  /** Stops tracking. Saved games stay on this PC and come back if the account is linked again. */
  async unlink(): Promise<void> {
    const me = this.store.saved<Account>('account')
    if (me) this.remember(me)
    this.store.save('link', 'off')
    this.store.forget('account')
    this.check = { at: null }
    await this.tell()
  }
  async refresh(): Promise<void> {
    await this.sync().catch(() => { /* The client is closed. */ })
    if (this.linked()) await this.checkOpgg()
    await this.tell()
  }

  private adopt(found: Awaited<ReturnType<typeof lookUp>>) {
    const old = this.store.saved<Account>('account')
    const mine = old && same(old, found) ? old : null
    // The League client's own numbers win when they're newer.
    if (mine && (mine.at ?? 0) >= found.at) return
    this.store.save('account', { puuid: mine?.puuid ?? this.keyFor(found), name: found.name, tag: found.tag, icon: found.icon || (mine?.icon ?? 0), level: found.level, ranks: found.ranks, mastery: mine?.mastery ?? [], at: found.at } satisfies Account)
  }
  /** Finds the games saved earlier for this account, whichever source they came from. */
  private keyFor(a: { name: string; tag: string; puuid?: string }): string { return this.store.saved<string>(`key:${a.name}#${a.tag}`.toLowerCase()) ?? `opgg:${a.puuid}` }
  private remember(a: Account) { this.store.save(`key:${a.name}#${a.tag}`.toLowerCase(), a.puuid) }

  private checkOpgg(): Promise<void> {
    const mine = this.check
    mine.running ??= this.readOpgg(mine).finally(() => { mine.running = undefined; mine.at = Date.now(); if (this.check === mine) void this.tell() })
    return mine.running
  }
  private async readOpgg(mine: typeof this.check): Promise<void> {
    const link = this.linked()
    const current = () => !this.stopped && this.check === mine
    if (!link) return
    mine.error = undefined
    try {
      const found = await lookUp(this.opgg, link)
      if (!current()) return
      this.adopt(found)
      const list = await listGames(this.opgg, link)
      if (!current()) return
      const have = this.saved()
      const fresh = list.filter((g) => !this.skip.has(g.id) && !have.some((h) => h.id === g.id || sameGame(h, { ...g, at: Date.parse(g.createdAt) })))
      let missed = 0
      const one = async (g: Listed) => {
        const game = await getGame(this.opgg, link, g).catch(() => { missed++; return undefined })
        if (game === null) this.skip.add(g.id)
        const me = this.store.saved<Account>('account')
        if (game && me && current()) { this.store.addGame(me.puuid, game.id, game.playedAt, game); await this.tell() }
      }
      // Two at a time, to go easy on OP.GG.
      while (fresh.length && current()) await Promise.all(fresh.splice(0, 2).map(one))
      if (missed) mine.error = `${missed} ${missed === 1 ? 'game' : 'games'} couldn’t be loaded. The app will try again.`
    } catch { mine.error = 'Couldn’t reach OP.GG. The app will try again.' }
  }

  /** Reads the League client. */
  async sync(): Promise<void> {
    if (this.store.saved('link') === 'off') return
    const me = summoner.parse(await this.read('/lol-summoner/v1/current-summoner'))
    const [r, m, h] = await Promise.all([
      this.read('/lol-ranked/v1/current-ranked-stats'), this.read('/lol-champion-mastery/v1/local-player/champion-mastery'),
      this.read('/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=19'),
    ])
    const q = ranked.safeParse(r).data?.queueMap
    const rank = (queue: string, e?: z.infer<typeof entry>) => (e && e.tier && e.tier !== 'NONE' ? [{ queue, tier: e.tier, division: e.division === 'NA' ? '' : e.division, lp: e.leaguePoints, wins: e.wins, losses: e.losses }] : [])
    const account: Account = {
      puuid: me.puuid, name: me.gameName, tag: me.tagLine, icon: me.profileIconId, level: me.summonerLevel,
      ranks: [...rank('Solo/Duo', q?.RANKED_SOLO_5x5), ...rank('Flex', q?.RANKED_FLEX_SR)],
      mastery: (masteries.safeParse(m).data ?? []).sort((a, b) => b.championPoints - a.championPoints).slice(0, 5).map((x) => ({ id: x.championId, level: x.championLevel, points: x.championPoints })), at: Date.now(),
    }
    const link = this.linked()
    const old = this.store.saved<Account>('account')
    if (this.store.saved('link') === 'off') return
    // A linked account stays up even while you're logged in to another one.
    if (!link || same(link, account) || old?.puuid === account.puuid) {
      const before = old && same(old, account) ? old.puuid : this.keyFor(account)
      if (before !== account.puuid) this.store.moveGames(before, account.puuid)
      this.remember(account)
      if (link && !same(link, account)) this.store.save('link', { ...link, name: account.name, tag: account.tag })
      this.store.save('account', account)
      const region = regionOf((await this.read('/riotclient/region-locale').catch(() => null) as { region?: string } | null)?.region)
      if (region) this.store.save('region', region)
    }
    // Custom games and the Practice Tool don't say anything about how you play.
    const fresh = history.parse(h).games.games.filter((g) => g.gameType === 'MATCHED_GAME' && !this.store.hasGame(me.puuid, g.gameId))
    if (!fresh.length) return
    const names = new Map((queues.safeParse(await this.read('/lol-game-queues/v1/queues')).data ?? []).map((x) => [x.id, x.name]))
    for (const g of fresh) {
      try {
        const raw = await this.read(`/lol-match-history/v1/games/${g.gameId}`)
        const saved = trimGame(raw, me.puuid, names.get((raw as { queueId?: number })?.queueId ?? 0) ?? 'Other mode')
        if (saved.players.some((p) => p.you)) this.store.addGame(me.puuid, saved.id, saved.playedAt, saved)
      } catch { /* One unreadable game shouldn't hide the rest. */ }
    }
  }

  private saved(): SavedGame[] {
    const me = this.store.saved<Account>('account')
    if (!me) return []
    const all = this.store.games(me.puuid).flatMap((g) => { const p = gameSchema.safeParse(g); return p.success ? [p.data] : [] })
    // The client's copy has more in it, so OP.GG's copy of the same game steps aside.
    const own = all.filter((g) => g.id > 0)
    return all.filter((g) => {
      const p = g.players.find((x) => x.you)
      return g.id > 0 || (p && !own.some((o) => sameGame(o, { ...p, at: g.playedAt })))
    })
  }
  private async lookup() {
    const [champions, items] = await Promise.all([this.dd.champions(), this.dd.items()])
    const c = new Map(champions.map((x) => [x.key, x]))
    const i = new Map(items.map((x) => [x.id, x]))
    return { champion: (id: number) => this.icon(c.get(id)), items: (ids: number[]) => Promise.all(ids.map((id) => this.dd.itemIcon(id, (i.get(id) as Item | undefined)?.name ?? 'Item'))) }
  }
  private async icon(c?: Champion): Promise<Icon> { return c ? this.dd.championIcon(c) : { name: 'Unknown', icon: '' } }

  async current(): Promise<Profile | null> {
    const me = this.store.saved<Account>('account')
    if (!me) return null
    const look = await this.lookup()
    const games = await Promise.all(this.saved().map(async (g): Promise<GameRow> => {
      const p = g.players.find((x) => x.you)!
      const teamKills = g.players.filter((x) => x.team === p.team).reduce((a, x) => a + x.kills, 0)
      return {
        id: g.id, playedAt: g.playedAt, queue: g.queue, ranked: g.queueId === 420 || g.queueId === 440, duration: g.duration, patch: g.patch, result: g.remake ? 'remake' : p.win ? 'win' : 'loss',
        champion: await look.champion(p.champion), level: p.level, kills: p.kills, deaths: p.deaths, assists: p.assists, cs: p.cs, gold: p.gold, damage: p.damage, vision: p.vision,
        killShare: teamKills ? Math.min(1, (p.kills + p.assists) / teamKills) : 0, items: await look.items(p.items),
        lineup: await Promise.all([true, false].map((ours) => Promise.all(g.players.filter((x) => (x.team === p.team) === ours).map((x) => look.champion(x.champion))))),
      }
    }))
    return {
      name: me.name, tag: me.tag, icon: await this.dd.profileIcon(me.icon), level: me.level, ranks: me.ranks,
      region: this.linked()?.region ?? this.store.saved<Region>('region'), link: this.linked() && { checkedAt: this.check.at, checking: !!this.check.running, ...(this.check.error && { error: this.check.error }) },
      mastery: await Promise.all(me.mastery.map(async (m) => ({ ...(await look.champion(m.id)), level: m.level, points: m.points }))),
      games, champions: perChampion(games),
    }
  }

  async detail(id: number): Promise<GameDetail | null> {
    const g = this.saved().find((x) => x.id === id)
    if (!g) return null
    const look = await this.lookup()
    const mine = g.players.find((p) => p.you)?.team
    const teams = [...new Set(g.players.map((p) => p.team))].sort((a, b) => Number(b === mine) - Number(a === mine))
    return {
      id, teams: await Promise.all(teams.map(async (team) => {
        const players = g.players.filter((p) => p.team === team)
        const t = g.teams.find((x) => x.team === team)
        const sum = (f: (p: (typeof players)[number]) => number) => players.reduce((a, p) => a + f(p), 0)
        return {
          yours: team === mine, won: !g.remake && players.some((p) => p.win), kills: sum((p) => p.kills), gold: sum((p) => p.gold), dragons: t?.dragons ?? 0, barons: t?.barons ?? 0, turrets: t?.turrets ?? 0,
          players: await Promise.all(players.map(async (p): Promise<PlayerRow> => ({ ...p, champion: await look.champion(p.champion), items: await look.items(p.items) }))),
        }
      })),
    }
  }

  /** Read from the League client the first time someone asks, then kept. */
  async timeline(id: number): Promise<GameTimeline | null> {
    const g = this.saved().find((x) => x.id === id)
    // Games from OP.GG have negative IDs, which the client doesn't know.
    if (!g || id <= 0) return null
    const key = `timeline:${id}`
    const kept = this.store.saved<GameTimeline>(key)
    if (kept) return kept
    const raw = await this.read(`/lol-match-history/v1/game-timelines/${id}`).catch(() => null)
    if (!raw) return null
    const line = trimTimeline(raw, g.players)
    this.store.save(key, line)
    return line
  }

  /** One game in words for the AI. No names, only champions. */
  async gameText(id: number): Promise<string> {
    const d = await this.detail(id)
    const row = (await this.current())?.games.find((g) => g.id === id)
    if (!d || !row) return ''
    const line = (p: PlayerRow) => `${p.champion.name}${p.you ? ' (the player)' : ''} level ${p.level}, ${p.kills}/${p.deaths}/${p.assists}, ${p.cs} CS, ${p.gold} gold, ${p.damage} champion damage, ${p.vision === null ? '' : `vision ${p.vision}, `}items: ${p.items.map((i) => i.name).join(', ') || 'none'}`
    return `${row.queue}, ${Math.round(row.duration / 60)} minutes, ${row.result}.\n${d.teams.map((t) => `${t.yours ? "The player's team" : 'Other team'}: ${t.kills} kills, ${t.dragons} dragons, ${t.barons} Barons, ${t.turrets} turrets.\n${t.players.map(line).join('\n')}`).join('\n')}`
  }
  /** Rank, champions and recent games for the AI. No name or account details. */
  async text(): Promise<string> {
    const p = await this.current()
    if (!p) return 'No games yet. The player can link their Riot ID from the profile at the bottom of the sidebar, or open the League client once.'
    const one = (x: number) => Math.round(x * 10) / 10
    return JSON.stringify({
      ranks: p.ranks, mostMastery: p.mastery.map((m) => `${m.name} level ${m.level}, ${m.points} points`), gamesTheAppHasSeen: p.games.length,
      champions: p.champions.slice(0, 10).map((c) => ({ name: c.name, games: c.games, wins: c.wins, averageKda: `${one(c.kills)}/${one(c.deaths)}/${one(c.assists)}`, csPerMinute: one(c.csPerMinute) })),
      recent: p.games.slice(0, 15).map((g) => ({ date: new Date(g.playedAt).toISOString().slice(0, 10), queue: g.queue, champion: g.champion.name, result: g.result, minutes: Math.round(g.duration / 60), kda: `${g.kills}/${g.deaths}/${g.assists}`, csPerMinute: one(g.cs / (g.duration / 60)), damage: g.damage, gold: g.gold, vision: g.vision, killShare: `${Math.round(g.killShare * 100)}%` })),
    })
  }
}
